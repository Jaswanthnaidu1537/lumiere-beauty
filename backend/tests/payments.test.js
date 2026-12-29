const request = require('supertest');
const app = require('../src/server');
const Product = require('../src/models/Product');
const Category = require('../src/models/Category');
const Order = require('../src/models/Order');
const { connectDB, disconnectDB } = require('../src/config/db');

jest.setTimeout(120000);

describe('Phase 5: Demo / Mock Payment (Isolated Service & Double-Process Protection)', () => {
  let buyerAToken = '';
  let buyerBToken = '';
  let product = null;
  let originalNodeEnv;
  let originalPaymentMode;

  const addr = {
    name: 'Demo Buyer',
    phone: '9876543210',
    street: '5 Rose Boulevard',
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400001'
  };

  const createPendingOrder = async (token, qty = 1) => {
    const sku = product.variants[0].sku;
    const addRes = await request(app)
      .post('/api/cart')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId: product._id.toString(), variantSku: sku, quantity: qty });
    expect(addRes.statusCode).toBe(200);

    const orderRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ shippingAddress: addr, paymentMethod: 'mock' });
    expect(orderRes.statusCode).toBe(201);
    return orderRes.body.order;
  };

  beforeAll(async () => {
    originalNodeEnv = process.env.NODE_ENV;
    originalPaymentMode = process.env.PAYMENT_MODE;
    process.env.PAYMENT_MODE = 'mock';

    await connectDB();

    const category = await Category.findOne({ slug: 'skincare' });
    product = await Product.create({
      name: 'Demo Payment Test Serum',
      brand: 'Lumière Lab',
      description: 'Serum for mock payment tests',
      category: category._id,
      variants: [{ name: '30ml', sku: 'P5-DEMO-30', price: 1000, salePrice: 0, stock: 20 }],
      isActive: true
    });

    const buyerARes = await request(app).post('/api/auth/register').send({
      name: 'Pay Buyer A',
      email: `p5_buyerA_${Date.now()}@beauty.com`,
      password: 'Password123!'
    });
    buyerAToken = buyerARes.body.accessToken;

    const buyerBRes = await request(app).post('/api/auth/register').send({
      name: 'Pay Buyer B',
      email: `p5_buyerB_${Date.now()}@beauty.com`,
      password: 'Password123!'
    });
    buyerBToken = buyerBRes.body.accessToken;
  });

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
    process.env.PAYMENT_MODE = 'mock';
    delete process.env.ENABLE_DEMO_PAYMENTS;
  });

  afterAll(async () => {
    process.env.NODE_ENV = originalNodeEnv;
    process.env.PAYMENT_MODE = originalPaymentMode;
    await disconnectDB();
  });

  test('Config reports Demo payment label in dev/test and NEVER enables mock in production', async () => {
    const devRes = await request(app).get('/api/payments/config');
    expect(devRes.statusCode).toBe(200);
    expect(devRes.body.mode).toBe('mock');
    expect(devRes.body.isDemo).toBe(true);
    expect(devRes.body.label).toBe('Demo payment, no real money');

    // Simulate production with PAYMENT_MODE still accidentally set to 'mock' (WITHOUT explicit opt-in)
    process.env.NODE_ENV = 'production';
    process.env.PAYMENT_MODE = 'mock';
    delete process.env.ENABLE_DEMO_PAYMENTS;
    const prodRes = await request(app).get('/api/payments/config');
    expect(prodRes.statusCode).toBe(200);
    expect(prodRes.body.mode).not.toBe('mock');
    expect(prodRes.body.isDemo).toBe(false);

    // Mock endpoints must return 403 in production without ENABLE_DEMO_PAYMENTS=true
    const blockedRes = await request(app)
      .post('/api/payments/mock/complete')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ orderId: '507f1f77bcf86cd799439011', outcome: 'success' });
    expect(blockedRes.statusCode).toBe(403);

    // With explicit demo opt-in (ENABLE_DEMO_PAYMENTS=true), demo mode is enabled intentionally
    process.env.ENABLE_DEMO_PAYMENTS = 'true';
    const optInRes = await request(app).get('/api/payments/config');
    expect(optInRes.statusCode).toBe(200);
    expect(optInRes.body.mode).toBe('mock');
    expect(optInRes.body.isDemo).toBe(true);
    expect(optInRes.body.label).toBe('Demo payment, no real money');
  });

  test('Simulate success uses server total, blocks other users, and prevents double-processing', async () => {
    const order = await createPendingOrder(buyerAToken, 1);
    const serverTotal = order.pricing.total; // 1000 + 0 + 180 = 1180
    expect(serverTotal).toBe(1180);

    // Unauthenticated -> 401
    const noAuth = await request(app)
      .post('/api/payments/mock/complete')
      .send({ orderId: order._id, outcome: 'success' });
    expect(noAuth.statusCode).toBe(401);

    // Another user (Buyer B) -> 403
    const otherUser = await request(app)
      .post('/api/payments/mock/complete')
      .set('Authorization', `Bearer ${buyerBToken}`)
      .send({ orderId: order._id, outcome: 'success' });
    expect(otherUser.statusCode).toBe(403);

    // Invalid outcome -> 400
    const badOutcome = await request(app)
      .post('/api/payments/mock/complete')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ orderId: order._id, outcome: 'hack' });
    expect(badOutcome.statusCode).toBe(400);

    // Simultaneous double-click on "Simulate success" with spoofed client amount: 1
    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/payments/mock/complete')
        .set('Authorization', `Bearer ${buyerAToken}`)
        .send({ orderId: order._id, outcome: 'success', amount: 1, total: 1 }),
      request(app)
        .post('/api/payments/mock/complete')
        .set('Authorization', `Bearer ${buyerAToken}`)
        .send({ orderId: order._id, outcome: 'success', amount: 1, total: 1 })
    ]);

    expect([r1.statusCode, r2.statusCode].sort()).toEqual([200, 409]);
    const winner = r1.statusCode === 200 ? r1.body : r2.body;
    expect(winner.isDemo).toBe(true);
    expect(winner.amount).toBe(1180);
    expect(winner.order.status).toBe('confirmed');
    expect(winner.order.payment.status).toBe('paid');
    expect(winner.order.payment.isDemo).toBe(true);
    expect(winner.order.payment.mockPaymentId).toMatch(/^demo_pay_/);

    // Trying failure or cancel AFTER success -> 409
    const afterSuccess = await request(app)
      .post('/api/payments/mock/complete')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ orderId: order._id, outcome: 'failure' });
    expect(afterSuccess.statusCode).toBe(409);
  });

  test('Simulate failure and Cancel mark payment failed, restore stock, and block repeated calls', async () => {
    const beforeStock = (await Product.findById(product._id)).variants[0].stock;

    // 1. Failure flow
    const failOrder = await createPendingOrder(buyerAToken, 2);
    const stockAfterOrder = (await Product.findById(product._id)).variants[0].stock;
    expect(stockAfterOrder).toBe(beforeStock - 2);

    const failRes = await request(app)
      .post('/api/payments/mock/complete')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ orderId: failOrder._id, outcome: 'failure' });
    expect(failRes.statusCode).toBe(200);
    expect(failRes.body.order.status).toBe('cancelled');
    expect(failRes.body.order.payment.status).toBe('failed');

    const stockAfterFail = (await Product.findById(product._id)).variants[0].stock;
    expect(stockAfterFail).toBe(beforeStock);

    // Repeated call on failed order -> 409
    const repeatFail = await request(app)
      .post('/api/payments/mock/complete')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ orderId: failOrder._id, outcome: 'success' });
    expect(repeatFail.statusCode).toBe(409);

    // 2. Cancel flow
    const cancelOrder = await createPendingOrder(buyerAToken, 1);
    const cancelRes = await request(app)
      .post('/api/payments/mock/complete')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ orderId: cancelOrder._id, outcome: 'cancel' });
    expect(cancelRes.statusCode).toBe(200);
    expect(cancelRes.body.order.status).toBe('cancelled');
    expect(cancelRes.body.order.payment.status).toBe('failed');

    const finalStock = (await Product.findById(product._id)).variants[0].stock;
    expect(finalStock).toBe(beforeStock);

    const dbCancel = await Order.findById(cancelOrder._id);
    expect(dbCancel.cancelReason).toMatch(/Demo payment, no real money/i);
  });
});
