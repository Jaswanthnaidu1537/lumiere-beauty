const request = require('supertest');
const app = require('../src/server');
const Product = require('../src/models/Product');
const Category = require('../src/models/Category');
const { connectDB, disconnectDB } = require('../src/config/db');

jest.setTimeout(120000);

describe('Phase 3: Cart & Orders (Server-Side Pricing & Persistence)', () => {
  let buyerAToken = '';
  let buyerBToken = '';
  let activeProduct = null;
  let inactiveProduct = null;

  const shippingAddress = {
    name: 'Buyer One',
    phone: '9876543210',
    street: '10 Rose Lane',
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400001'
  };

  beforeAll(async () => {
    await connectDB();

    const category = await Category.findOne({ slug: 'skincare' });

    activeProduct = await Product.create({
      name: 'Original Glow Serum',
      brand: 'Lumière Lab',
      description: 'Test product for cart & order snapshot',
      category: category._id,
      variants: [{ name: '30ml', sku: 'P3-GLOW-30', price: 1000, salePrice: 800, stock: 5 }],
      isActive: true
    });

    inactiveProduct = await Product.create({
      name: 'Discontinued Cream',
      brand: 'Lumière Lab',
      description: 'Inactive product',
      category: category._id,
      variants: [{ name: '50g', sku: 'P3-DISC-50', price: 500, stock: 10 }],
      isActive: false
    });

    const buyerARes = await request(app).post('/api/auth/register').send({
      name: 'Buyer A',
      email: `buyerA_${Date.now()}@beauty.com`,
      password: 'Password123!'
    });
    buyerAToken = buyerARes.body.accessToken;

    const buyerBRes = await request(app).post('/api/auth/register').send({
      name: 'Buyer B',
      email: `buyerB_${Date.now()}@beauty.com`,
      password: 'Password123!'
    });
    buyerBToken = buyerBRes.body.accessToken;
  });

  afterAll(async () => {
    await disconnectDB();
  });

  test('Rejects invalid quantities, inactive products, bad variant SKU, and over-stock', async () => {
    const sku = activeProduct.variants[0].sku;

    for (const badQty of [0, -2, 1.5, 'abc']) {
      const res = await request(app)
        .post('/api/cart')
        .set('Authorization', `Bearer ${buyerAToken}`)
        .send({ productId: activeProduct._id.toString(), variantSku: sku, quantity: badQty });
      expect(res.statusCode).toBe(400);
    }

    // Inactive product rejected
    const inactiveRes = await request(app)
      .post('/api/cart')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ productId: inactiveProduct._id.toString(), variantSku: 'P3-DISC-50', quantity: 1 });
    expect(inactiveRes.statusCode).toBe(404);

    // Unknown SKU rejected
    const badSkuRes = await request(app)
      .post('/api/cart')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ productId: activeProduct._id.toString(), variantSku: 'NO-SUCH-SKU', quantity: 1 });
    expect(badSkuRes.statusCode).toBe(400);

    // Exceeds available stock (5)
    const overStockRes = await request(app)
      .post('/api/cart')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ productId: activeProduct._id.toString(), variantSku: sku, quantity: 6 });
    expect(overStockRes.statusCode).toBe(400);
  });

  test('Cart add, update, remove, and persistence after logout + re-login', async () => {
    const email = `persist_${Date.now()}@beauty.com`;
    const pwd = 'Password123!';
    const reg = await request(app).post('/api/auth/register').send({ name: 'Persist User', email, password: pwd });
    const token1 = reg.body.accessToken;
    const sku = activeProduct.variants[0].sku;

    // Add 2 units
    const addRes = await request(app)
      .post('/api/cart')
      .set('Authorization', `Bearer ${token1}`)
      .send({ productId: activeProduct._id.toString(), variantSku: sku, quantity: 2, unitPrice: 1, total: 1 });
    expect(addRes.statusCode).toBe(200);
    expect(addRes.body.items).toHaveLength(1);
    expect(addRes.body.pricing.subtotal).toBe(1600); // 2 * 800 (ignores fake unitPrice: 1)
    expect(addRes.body.pricing.shippingFee).toBe(0); // >= 999
    expect(addRes.body.pricing.taxAmount).toBe(288); // 18% of 1600
    expect(addRes.body.pricing.total).toBe(1888);

    const cartItemId = addRes.body.items[0]._id;

    // Update qty to 1 (reject invalid qty first)
    const badUpd = await request(app)
      .put(`/api/cart/${cartItemId}`)
      .set('Authorization', `Bearer ${token1}`)
      .send({ quantity: 0 });
    expect(badUpd.statusCode).toBe(400);

    const overUpd = await request(app)
      .put(`/api/cart/${cartItemId}`)
      .set('Authorization', `Bearer ${token1}`)
      .send({ quantity: 99 });
    expect(overUpd.statusCode).toBe(400);

    const updRes = await request(app)
      .put(`/api/cart/${cartItemId}`)
      .set('Authorization', `Bearer ${token1}`)
      .send({ quantity: 1 });
    expect(updRes.statusCode).toBe(200);
    expect(updRes.body.pricing.subtotal).toBe(800);
    expect(updRes.body.pricing.shippingFee).toBe(99); // < 999
    expect(updRes.body.pricing.taxAmount).toBe(144); // 18% of 800
    expect(updRes.body.pricing.total).toBe(1043);

    // Logout and re-login -> cart must still be there
    await request(app).post('/api/auth/logout');
    const relogin = await request(app).post('/api/auth/login').send({ email, password: pwd });
    const token2 = relogin.body.accessToken;

    const afterRelogin = await request(app)
      .get('/api/cart')
      .set('Authorization', `Bearer ${token2}`);
    expect(afterRelogin.statusCode).toBe(200);
    expect(afterRelogin.body.items).toHaveLength(1);
    expect(afterRelogin.body.items[0].quantity).toBe(1);
    expect(afterRelogin.body.pricing.total).toBe(1043);

    // Remove item
    const remRes = await request(app)
      .delete(`/api/cart/${cartItemId}`)
      .set('Authorization', `Bearer ${token2}`);
    expect(remRes.statusCode).toBe(200);
    expect(remRes.body.items).toHaveLength(0);
    expect(remRes.body.pricing.total).toBe(0);
  });

  test('Order computes totals on server, saves purchase-time snapshot, stays pending payment, and is private to owner', async () => {
    const sku = activeProduct.variants[0].sku;

    // Add 2 units to Buyer A's cart
    await request(app)
      .post('/api/cart')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ productId: activeProduct._id.toString(), variantSku: sku, quantity: 2 });

    // Reject negative loyalty points
    const badPts = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ shippingAddress, paymentMethod: 'cod', pointsToRedeem: -500 });
    expect(badPts.statusCode).toBe(400);

    // Reject missing shipping address field
    const badAddr = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ shippingAddress: { name: 'Only Name' }, paymentMethod: 'cod' });
    expect(badAddr.statusCode).toBe(400);

    // Place order with spoofed client price/total (server must ignore them)
    const orderRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({
        shippingAddress,
        paymentMethod: 'razorpay',
        items: [{ productName: 'Hacked', unitPrice: 1, quantity: 1 }],
        pricing: { subtotal: 1, total: 1 }
      });

    expect(orderRes.statusCode).toBe(201);
    const order = orderRes.body.order;
    expect(order.status).toBe('pending');
    expect(order.payment.status).toBe('pending');
    expect(order.pricing.subtotal).toBe(1600);
    expect(order.pricing.shippingFee).toBe(0);
    expect(order.pricing.taxAmount).toBe(288);
    expect(order.pricing.total).toBe(1888);
    expect(order.items[0].productName).toBe('Original Glow Serum');
    expect(order.items[0].unitPrice).toBe(800);
    expect(order.items[0].quantity).toBe(2);
    expect(order.items[0].subtotal).toBe(1600);

    // Cart is cleared after order placement
    const emptyCart = await request(app)
      .get('/api/cart')
      .set('Authorization', `Bearer ${buyerAToken}`);
    expect(emptyCart.body.items).toHaveLength(0);

    // Mutate product name & price later -> saved order snapshot must NOT change
    await Product.updateOne(
      { _id: activeProduct._id },
      { $set: { name: 'Renamed Luxury Serum', 'variants.0.price': 9999, 'variants.0.salePrice': 0 } }
    );

    const ownerOrder = await request(app)
      .get(`/api/orders/${order._id}`)
      .set('Authorization', `Bearer ${buyerAToken}`);
    expect(ownerOrder.statusCode).toBe(200);
    expect(ownerOrder.body.order.items[0].productName).toBe('Original Glow Serum');
    expect(ownerOrder.body.order.items[0].unitPrice).toBe(800);
    expect(ownerOrder.body.order.pricing.total).toBe(1888);

    // Another customer (Buyer B) CANNOT see or cancel Buyer A's order
    const otherList = await request(app)
      .get('/api/orders')
      .set('Authorization', `Bearer ${buyerBToken}`);
    expect(otherList.statusCode).toBe(200);
    expect(otherList.body.orders.some((o) => o._id === order._id)).toBe(false);

    const otherDetail = await request(app)
      .get(`/api/orders/${order._id}`)
      .set('Authorization', `Bearer ${buyerBToken}`);
    expect(otherDetail.statusCode).toBe(403);

    const otherCancel = await request(app)
      .post(`/api/orders/${order._id}/cancel`)
      .set('Authorization', `Bearer ${buyerBToken}`)
      .send({ reason: 'Malicious cancel' });
    expect(otherCancel.statusCode).toBe(403);
  });
});
