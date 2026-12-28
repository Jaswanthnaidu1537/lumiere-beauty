const fs = require('fs');
const path = require('path');
const request = require('supertest');
const app = require('../src/server');
const Category = require('../src/models/Category');
const { connectDB, disconnectDB } = require('../src/config/db');
const { LOCAL_UPLOAD_DIR, MAX_IMAGE_SIZE_BYTES } = require('../src/config/cloudinary');

jest.setTimeout(120000);

// Minimal valid binary headers for test uploads
const TINY_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);
const TINY_JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);
const TINY_WEBP = Buffer.from('RIFF\x1a\x00\x00\x00WEBPVP8 \x0e\x00\x00\x000\x01\x00\x9d\x01*\x01\x00\x01\x00\x02\x004%\xa4\x00\x03p\x00\xfe\xfb\xfdP\x00', 'binary');

describe('Phase 2: Products, Search, Filters & Image Upload', () => {
  let adminToken = '';
  let customerToken = '';
  let categoryId = '';
  let createdProductId = '';
  let createdProductSlug = '';
  let uploadedFilenames = [];

  const adminKey = process.env.ADMIN_SECRET;

  const trackLocalImage = (img) => {
    if (img?.public_id?.startsWith('local:')) {
      uploadedFilenames.push(path.basename(img.public_id.slice('local:'.length)));
    }
  };

  beforeAll(async () => {
    await connectDB();

    const [adminRes, customerRes, cat] = await Promise.all([
      request(app).post('/api/auth/login').send({
        email: 'admin@beauty.com',
        password: 'Admin@2025!'
      }),
      request(app).post('/api/auth/login').send({
        email: 'customer@beauty.com',
        password: 'Customer@2025!'
      }),
      Category.findOne({ slug: 'skincare' })
    ]);

    adminToken = adminRes.body.accessToken;
    customerToken = customerRes.body.accessToken;
    categoryId = cat._id.toString();
  });

  afterAll(async () => {
    // Clean up any local image files created during tests
    for (const filename of uploadedFilenames) {
      const target = path.join(LOCAL_UPLOAD_DIR, filename);
      if (fs.existsSync(target)) {
        fs.unlinkSync(target);
      }
    }
    await disconnectDB();
  });

  test('Customers can browse, partially search, filter, and view product details', async () => {
    // Browse
    const listRes = await request(app).get('/api/products?page=1&limit=10');
    expect(listRes.statusCode).toBe(200);
    expect(listRes.body.products.length).toBeGreaterThan(0);

    // Partial case-insensitive search ("vit" matches "Vitamin C")
    const searchRes = await request(app).get('/api/products?search=vit');
    expect(searchRes.statusCode).toBe(200);
    expect(searchRes.body.products.some((p) => p.name.includes('Vitamin C'))).toBe(true);

    // Unknown category slug returns empty list instead of all products
    const unknownCatRes = await request(app).get('/api/products?category=does-not-exist');
    expect(unknownCatRes.statusCode).toBe(200);
    expect(unknownCatRes.body.products).toHaveLength(0);

    // Rating filter works
    const ratingRes = await request(app).get('/api/products?minRating=4.9');
    expect(ratingRes.statusCode).toBe(200);
    expect(ratingRes.body.products.every((p) => p.averageRating >= 4.9)).toBe(true);

    // Negative price filter rejected
    const badPriceRes = await request(app).get('/api/products?minPrice=-10');
    expect(badPriceRes.statusCode).toBe(400);

    // Product detail by slug
    const slug = listRes.body.products[0].slug;
    const detailRes = await request(app).get(`/api/products/${slug}`);
    expect(detailRes.statusCode).toBe(200);
    expect(detailRes.body.product.slug).toBe(slug);

    // Unknown slug returns 404
    const notFoundRes = await request(app).get('/api/products/no-such-product-xyz');
    expect(notFoundRes.statusCode).toBe(404);
  });

  test('Only admins with X-Admin-Key can add, edit, upload images, or delete products', async () => {
    const payload = {
      name: 'Blocked Serum',
      brand: 'Test',
      description: 'Should not be created',
      category: categoryId,
      variants: [{ name: '30ml', sku: 'BLK-30', price: 999, stock: 5 }]
    };

    // Unauthenticated -> 401
    const noAuth = await request(app).post('/api/products').send(payload);
    expect(noAuth.statusCode).toBe(401);

    // Customer -> 403
    const custCreate = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${customerToken}`)
      .send(payload);
    expect(custCreate.statusCode).toBe(403);

    // Admin without X-Admin-Key -> 403
    const noKey = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(payload);
    expect(noKey.statusCode).toBe(403);

    // Customer trying to upload image -> 403
    const custImg = await request(app)
      .post('/api/products/507f1f77bcf86cd799439011/images')
      .set('Authorization', `Bearer ${customerToken}`)
      .attach('images', TINY_PNG, { filename: 'test.png', contentType: 'image/png' });
    expect(custImg.statusCode).toBe(403);

    // Admin without X-Admin-Key trying to upload image -> 403
    const noKeyImg = await request(app)
      .post('/api/products/507f1f77bcf86cd799439011/images')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('images', TINY_PNG, { filename: 'test.png', contentType: 'image/png' });
    expect(noKeyImg.statusCode).toBe(403);
  });

  test('Validates price and stock (no negative values, integer stock, salePrice <= price)', async () => {
    const base = {
      name: 'Validation Test Cream',
      brand: 'Lumière Lab',
      description: 'Testing strict validation',
      category: categoryId
    };

    // Negative price
    const negPrice = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Admin-Key', adminKey)
      .send({ ...base, variants: [{ name: '50g', sku: 'VAL-1', price: -100, stock: 5 }] });
    expect(negPrice.statusCode).toBe(400);

    // Negative stock
    const negStock = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Admin-Key', adminKey)
      .send({ ...base, variants: [{ name: '50g', sku: 'VAL-2', price: 500, stock: -1 }] });
    expect(negStock.statusCode).toBe(400);

    // Decimal stock
    const decStock = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Admin-Key', adminKey)
      .send({ ...base, variants: [{ name: '50g', sku: 'VAL-3', price: 500, stock: 2.5 }] });
    expect(decStock.statusCode).toBe(400);

    // salePrice higher than price
    const badSale = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Admin-Key', adminKey)
      .send({ ...base, variants: [{ name: '50g', sku: 'VAL-4', price: 500, salePrice: 700, stock: 5 }] });
    expect(badSale.statusCode).toBe(400);

    // Malformed variants JSON
    const badJson = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Admin-Key', adminKey)
      .field('name', base.name)
      .field('brand', base.brand)
      .field('description', base.description)
      .field('category', base.category)
      .field('variants', '{not-valid-json');
    expect(badJson.statusCode).toBe(400);
  });

  test('Rejects disallowed file types and oversized images', async () => {
    const baseVariants = JSON.stringify([{ name: '30ml', sku: 'UPL-BAD', price: 999, stock: 10 }]);

    // Reject .txt file
    const txtRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Admin-Key', adminKey)
      .field('name', 'Bad File Product')
      .field('brand', 'Lumière')
      .field('description', 'Should fail')
      .field('category', categoryId)
      .field('variants', baseVariants)
      .attach('images', Buffer.from('hello world'), { filename: 'notes.txt', contentType: 'text/plain' });
    expect(txtRes.statusCode).toBe(400);
    expect(txtRes.body.message).toMatch(/JPG, PNG, and WebP/i);

    // Reject SVG even if someone tries XML markup
    const svgRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Admin-Key', adminKey)
      .field('name', 'SVG Product')
      .field('brand', 'Lumière')
      .field('description', 'Should fail')
      .field('category', categoryId)
      .field('variants', baseVariants)
      .attach('images', Buffer.from('<svg></svg>'), { filename: 'evil.svg', contentType: 'image/svg+xml' });
    expect(svgRes.statusCode).toBe(400);

    // Reject oversized (> 5 MB) PNG
    const bigBuffer = Buffer.alloc(MAX_IMAGE_SIZE_BYTES + 1024, 0x41);
    const bigRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Admin-Key', adminKey)
      .field('name', 'Oversized Image Product')
      .field('brand', 'Lumière')
      .field('description', 'Should fail')
      .field('category', categoryId)
      .field('variants', baseVariants)
      .attach('images', bigBuffer, { filename: 'huge.png', contentType: 'image/png' });
    expect(bigRes.statusCode).toBe(400);
    expect(bigRes.body.message).toMatch(/5 MB/i);
  });

  test('Admin can create with PNG, upload JPG/WebP, serve image, edit, delete image, and soft-delete product', async () => {
    const createRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Admin-Key', adminKey)
      .field('name', 'Phase Two Rose Elixir')
      .field('brand', 'Lumière Atelier')
      .field('description', 'Silky rose oil serum for testing uploads')
      .field('category', categoryId)
      .field('variants', JSON.stringify([{ name: '30ml', sku: 'P2-ROSE-30', price: 1599, salePrice: 1299, stock: 10 }]))
      .field('tags', JSON.stringify(['Rose', 'Glow']))
      .attach('images', TINY_PNG, { filename: 'main.png', contentType: 'image/png' });

    expect(createRes.statusCode).toBe(201);
    expect(createRes.body.product.images).toHaveLength(1);
    createdProductId = createRes.body.product._id;
    createdProductSlug = createRes.body.product.slug;
    const firstImg = createRes.body.product.images[0];
    trackLocalImage(firstImg);

    // Local image is actually saved and served by Express /uploads
    if (firstImg.public_id.startsWith('local:')) {
      const localPath = new URL(firstImg.url).pathname;
      const staticRes = await request(app).get(localPath);
      expect(staticRes.statusCode).toBe(200);
    }

    // Upload additional JPG and WebP images
    const addImgRes = await request(app)
      .post(`/api/products/${createdProductId}/images`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Admin-Key', adminKey)
      .attach('images', TINY_JPG, { filename: 'angle1.jpg', contentType: 'image/jpeg' })
      .attach('images', TINY_WEBP, { filename: 'angle2.webp', contentType: 'image/webp' });
    expect(addImgRes.statusCode).toBe(200);
    expect(addImgRes.body.images).toHaveLength(3);
    addImgRes.body.images.forEach(trackLocalImage);

    // Reject negative stock on update
    const badUpdate = await request(app)
      .put(`/api/products/${createdProductId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Admin-Key', adminKey)
      .send({ variants: [{ name: '30ml', sku: 'P2-ROSE-30', price: 1599, salePrice: 1299, stock: -5 }] });
    expect(badUpdate.statusCode).toBe(400);

    // Valid update
    const goodUpdate = await request(app)
      .put(`/api/products/${createdProductId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Admin-Key', adminKey)
      .send({ name: 'Phase Two Rose Elixir Updated' });
    expect(goodUpdate.statusCode).toBe(200);
    expect(goodUpdate.body.product.name).toBe('Phase Two Rose Elixir Updated');

    // Delete one image
    const delImgRes = await request(app)
      .delete(`/api/products/${createdProductId}/images/${firstImg._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Admin-Key', adminKey);
    expect(delImgRes.statusCode).toBe(200);
    expect(delImgRes.body.images).toHaveLength(2);

    // Soft-delete product
    const delRes = await request(app)
      .delete(`/api/products/${createdProductId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Admin-Key', adminKey);
    expect(delRes.statusCode).toBe(200);

    // Deleted product is no longer visible to customers
    const afterDel = await request(app).get(`/api/products/${createdProductSlug}`);
    expect(afterDel.statusCode).toBe(404);
  });
});
