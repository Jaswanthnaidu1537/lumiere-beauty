const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../src/server');
const Product = require('../src/models/Product');
const { connectDB, disconnectDB } = require('../src/config/db');

jest.setTimeout(120000);

describe('✨ Lumière Beauty API Integration Tests', () => {
  let userToken = '';
  let productId = '';
  let variantSku = '';

  beforeAll(async () => {
    await connectDB();
  });

  afterAll(async () => {
    await disconnectDB();
  });

  test('GET /api/health — System health check', async () => {
    const res = await request(app).get('/api/health');
    expect(res.statusCode).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.message).toContain('Lumière Beauty API');
  });

  test('GET /api/categories — Retrieve categories list', async () => {
    const res = await request(app).get('/api/categories');
    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.categories)).toBe(true);
  });

  test('GET /api/products — Retrieve product catalog & pagination', async () => {
    const res = await request(app).get('/api/products?page=1&limit=5');
    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.products)).toBe(true);
    expect(res.body.products.length).toBeGreaterThan(0);

    productId = res.body.products[0]._id;
    variantSku = res.body.products[0].variants[0].sku;
  });

  test('POST /api/quiz/results — Submit skin quiz diagnostic', async () => {
    const res = await request(app)
      .post('/api/quiz/results')
      .send({
        skinType: 'Oily',
        concerns: ['Glow'],
        ageGroup: '25-34'
      });
    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.recommendedProducts)).toBe(true);
  });

  test('POST /api/auth/register — Register new customer user', async () => {
    const testEmail = `testuser_${Date.now()}@beauty.com`;
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Test Customer',
        email: testEmail,
        password: 'Password@123'
      });
    expect(res.statusCode).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.accessToken).toBeDefined();
  });

  test('POST /api/auth/login — Login with seeded customer credentials', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'customer@beauty.com',
        password: 'Customer@2025!'
      });
    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.accessToken).toBeDefined();
    userToken = res.body.accessToken;
  });

  test('GET /api/auth/me — Retrieve current authenticated profile', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${userToken}`);
    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.user.email).toBe('customer@beauty.com');
  });

  test('POST /api/coupons/validate — Validate discount coupon', async () => {
    const res = await request(app)
      .post('/api/coupons/validate')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        code: 'WELCOME10',
        cartAmount: 1500
      });
    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.coupon.discountAmount).toBeGreaterThan(0);
  });

  test('POST /api/cart — Add product variant to cart', async () => {
    const res = await request(app)
      .post('/api/cart')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        productId,
        variantSku,
        quantity: 2
      });
    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.items.length).toBeGreaterThan(0);
  });

  test('GET /api/cart — Fetch authenticated user shopping cart', async () => {
    const res = await request(app)
      .get('/api/cart')
      .set('Authorization', `Bearer ${userToken}`);
    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.items)).toBe(true);
  });

  test('POST /api/orders — Place COD order', async () => {
    const res = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        shippingAddress: {
          name: 'Sophia Loren',
          phone: '9876543210',
          street: '42 Rose Blossom Boulevard',
          city: 'Mumbai',
          state: 'Maharashtra',
          pincode: '400001',
          country: 'India'
        },
        paymentMethod: 'cod',
        pointsToRedeem: 0
      });
    expect(res.statusCode).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.order.orderNumber).toBeDefined();
  });

  test('POST /api/orders — Place Razorpay Order & Verify Signature', async () => {
    // Add item to cart first
    await request(app)
      .post('/api/cart')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ productId, variantSku, quantity: 1 });

    // Create Razorpay Order
    const orderRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        shippingAddress: {
          name: 'Sophia Loren',
          phone: '9876543210',
          street: '42 Rose Blossom Boulevard',
          city: 'Mumbai',
          state: 'Maharashtra',
          pincode: '400001',
          country: 'India'
        },
        paymentMethod: 'razorpay',
        pointsToRedeem: 0
      });

    expect(orderRes.statusCode).toBe(201);
    expect(orderRes.body.success).toBe(true);
    expect(orderRes.body.razorpayOrderId).toBeDefined();

    // Verify Razorpay Payment Signature
    const verifyRes = await request(app)
      .post('/api/orders/verify-razorpay')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        orderId: orderRes.body.order._id,
        razorpayOrderId: orderRes.body.razorpayOrderId,
        razorpayPaymentId: `pay_test_${Date.now()}`,
        razorpaySignature: `mock_sig_${Date.now()}`
      });

    expect(verifyRes.statusCode).toBe(200);
    expect(verifyRes.body.success).toBe(true);
    expect(verifyRes.body.order.payment.status).toBe('paid');
    expect(verifyRes.body.order.status).toBe('confirmed');
  });
});
