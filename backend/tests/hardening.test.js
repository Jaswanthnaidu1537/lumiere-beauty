const request = require('supertest');
const app = require('../src/server');
const Product = require('../src/models/Product');
const Category = require('../src/models/Category');
const Notification = require('../src/models/Notification');
const { connectDB, disconnectDB } = require('../src/config/db');

jest.setTimeout(120000);

describe('Phase 7: Security Hardening, Validation & Review Bug Fixes', () => {
  let userAToken = '';
  let userAId = '';
  let userBToken = '';
  let adminToken = '';
  let product = null;

  beforeAll(async () => {
    await connectDB();

    const category = await Category.findOne({ slug: 'skincare' });
    product = await Product.create({
      name: 'Hardening Test Cream',
      brand: 'Lumière Lab',
      description: 'Cream for Phase 7 validation and review tests',
      category: category._id,
      variants: [{ name: '50g', sku: 'P7-CRM-50', price: 900, salePrice: 0, stock: 5 }],
      averageRating: 0,
      reviewCount: 0,
      isActive: true
    });

    const [aRes, bRes, adminRes] = await Promise.all([
      request(app).post('/api/auth/register').send({
        name: 'Hardening User A',
        email: `p7_a_${Date.now()}@beauty.com`,
        password: 'Password123!'
      }),
      request(app).post('/api/auth/register').send({
        name: 'Hardening User B',
        email: `p7_b_${Date.now()}@beauty.com`,
        password: 'Password123!'
      }),
      request(app).post('/api/auth/login').send({
        email: 'admin@beauty.com',
        password: 'Admin@2025!'
      })
    ]);

    userAToken = aRes.body.accessToken;
    userAId = aRes.body.user._id;
    userBToken = bRes.body.accessToken;
    adminToken = adminRes.body.accessToken;
  });

  afterAll(async () => {
    await disconnectDB();
  });

  test('Helmet headers, rate-limit headers, CORS header, and clean JSON 404 (no stack trace)', async () => {
    const res = await request(app)
      .get('/api/health')
      .set('Origin', process.env.CLIENT_URL || 'http://localhost:3000');

    expect(res.statusCode).toBe(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
    expect(res.headers['ratelimit-limit']).toBeDefined();

    // Unknown API route returns clean JSON 404 with no stack
    const notFound = await request(app).get('/api/does-not-exist-anywhere');
    expect(notFound.statusCode).toBe(404);
    expect(notFound.body.success).toBe(false);
    expect(notFound.body.stack).toBeUndefined();
  });

  test('Invalid JSON and invalid ObjectIds return 400 with no stack traces', async () => {
    const badJson = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{broken-json');
    expect(badJson.statusCode).toBe(400);
    expect(badJson.body.stack).toBeUndefined();

    const badIds = [
      request(app).get('/api/orders/not-an-id').set('Authorization', `Bearer ${userAToken}`),
      request(app).get('/api/reviews/product/not-an-id'),
      request(app).put('/api/notifications/not-an-id/read').set('Authorization', `Bearer ${userAToken}`),
      request(app).delete('/api/auth/me/addresses/not-an-id').set('Authorization', `Bearer ${userAToken}`),
      request(app).post('/api/auth/me/wishlist/not-an-id').set('Authorization', `Bearer ${userAToken}`),
      request(app)
        .put('/api/categories/not-an-id')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('X-Admin-Key', process.env.ADMIN_SECRET)
        .send({ name: 'X' })
    ];

    const results = await Promise.all(badIds);
    for (const r of results) {
      expect(r.statusCode).toBe(400);
      expect(r.body.success).toBe(false);
      expect(r.body.stack).toBeUndefined();
    }
  });

  test('Review create, duplicate block, rating recalculation, privacy, and deleteOne fix', async () => {
    // Invalid ratings blocked
    for (const badRating of [0, 6, 2.5, 'abc']) {
      const r = await request(app)
        .post(`/api/reviews/product/${product._id}`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ rating: badRating, title: 'Test', body: 'Test body' });
      expect(r.statusCode).toBe(400);
    }

    // Valid review succeeds & recalculates product rating (previously crashed with ReferenceError!)
    const createRes = await request(app)
      .post(`/api/reviews/product/${product._id}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ rating: 5, title: 'Silky!', body: 'Felt amazing on my skin.' });
    expect(createRes.statusCode).toBe(201);
    const reviewId = createRes.body.review._id;

    let prodCheck = await Product.findById(product._id);
    expect(prodCheck.averageRating).toBe(5);
    expect(prodCheck.reviewCount).toBe(1);

    // Duplicate review blocked
    const dupRes = await request(app)
      .post(`/api/reviews/product/${product._id}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ rating: 4, title: 'Again', body: 'Trying twice.' });
    expect(dupRes.statusCode).toBe(400);

    // Another customer cannot approve or delete User A's review
    const custApprove = await request(app)
      .put(`/api/reviews/${reviewId}/approve`)
      .set('Authorization', `Bearer ${userBToken}`);
    expect(custApprove.statusCode).toBe(403);

    const noKeyApprove = await request(app)
      .put(`/api/reviews/${reviewId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(noKeyApprove.statusCode).toBe(403);

    const otherDel = await request(app)
      .delete(`/api/reviews/${reviewId}`)
      .set('Authorization', `Bearer ${userBToken}`);
    expect(otherDel.statusCode).toBe(403);

    // Owner deletes review (uses deleteOne() — previously crashed with review.remove()!)
    const ownDel = await request(app)
      .delete(`/api/reviews/${reviewId}`)
      .set('Authorization', `Bearer ${userAToken}`);
    expect(ownDel.statusCode).toBe(200);

    prodCheck = await Product.findById(product._id);
    expect(prodCheck.averageRating).toBe(0);
    expect(prodCheck.reviewCount).toBe(0);
  });

  test('Cross-user privacy, address validation, quiz regex safety, and admin role validation', async () => {
    // Notification privacy: User B cannot mark User A's notification as read
    const notif = await Notification.create({
      user: userAId,
      type: 'order',
      title: 'Private Notice',
      message: 'Only for User A'
    });
    const otherNotif = await request(app)
      .put(`/api/notifications/${notif._id}/read`)
      .set('Authorization', `Bearer ${userBToken}`);
    expect(otherNotif.statusCode).toBe(404);

    // Address validation
    const badAddr = await request(app)
      .post('/api/auth/me/addresses')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ label: 'Home' });
    expect(badAddr.statusCode).toBe(400);

    // Quiz regex safety
    const quizRes = await request(app)
      .post('/api/quiz/results')
      .send({ skinType: 'Dry', concerns: ['Glow(.*)+?['] });
    expect(quizRes.statusCode).toBe(200);
    expect(quizRes.body.success).toBe(true);

    // Customer cannot change roles
    const custRole = await request(app)
      .put(`/api/admin/users/${userAId}/role`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ role: 'admin' });
    expect(custRole.statusCode).toBe(403);
  });
});
