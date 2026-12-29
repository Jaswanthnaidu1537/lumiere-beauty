const request = require('supertest');
const app = require('../src/server');
const Product = require('../src/models/Product');
const Category = require('../src/models/Category');
const Order = require('../src/models/Order');
const { connectDB, disconnectDB } = require('../src/config/db');
const { releaseExpiredReservations } = require('../src/services/stockService');

jest.setTimeout(120000);

describe('Phase 6: Atomic Stock Reservation & Transactions', () => {
  let buyerAToken = '';
  let buyerBToken = '';
  let categoryId = '';
  let originalPaymentMode;

  const addr = {
    name: 'Race Buyer',
    phone: '9876543210',
    street: '1 Last Item Street',
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400001'
  };

  beforeAll(async () => {
    originalPaymentMode = process.env.PAYMENT_MODE;
    process.env.PAYMENT_MODE = 'mock';

    await connectDB();

    const category = await Category.findOne({ slug: 'skincare' });
    categoryId = category._id;

    const [aRes, bRes] = await Promise.all([
      request(app).post('/api/auth/register').send({
        name: 'Buyer One',
        email: `p6_a_${Date.now()}@beauty.com`,
        password: 'Password123!'
      }),
      request(app).post('/api/auth/register').send({
        name: 'Buyer Two',
        email: `p6_b_${Date.now()}@beauty.com`,
        password: 'Password123!'
      })
    ]);

    buyerAToken = aRes.body.accessToken;
    buyerBToken = bRes.body.accessToken;
  });

  afterAll(async () => {
    process.env.PAYMENT_MODE = originalPaymentMode;
    await disconnectDB();
  });

  test('Two buyers competing for the last 1 item: EXACTLY ONE succeeds, stock is 0', async () => {
    const lastItem = await Product.create({
      name: 'Limited Edition Last Serum',
      brand: 'Lumière Privé',
      description: 'Only 1 unit in stock',
      category: categoryId,
      variants: [{ name: '30ml', sku: 'P6-LAST-1', price: 1500, salePrice: 0, stock: 1 }],
      isActive: true
    });

    // Both buyers add the last 1 item to their carts
    const [cartA, cartB] = await Promise.all([
      request(app)
        .post('/api/cart')
        .set('Authorization', `Bearer ${buyerAToken}`)
        .send({ productId: lastItem._id.toString(), variantSku: 'P6-LAST-1', quantity: 1 }),
      request(app)
        .post('/api/cart')
        .set('Authorization', `Bearer ${buyerBToken}`)
        .send({ productId: lastItem._id.toString(), variantSku: 'P6-LAST-1', quantity: 1 })
    ]);
    expect(cartA.statusCode).toBe(200);
    expect(cartB.statusCode).toBe(200);

    // Fire BOTH orders simultaneously!
    const [orderA, orderB] = await Promise.all([
      request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${buyerAToken}`)
        .send({ shippingAddress: addr, paymentMethod: 'mock' }),
      request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${buyerBToken}`)
        .send({ shippingAddress: addr, paymentMethod: 'mock' })
    ]);

    expect([orderA.statusCode, orderB.statusCode].sort()).toEqual([201, 400]);

    const afterProd = await Product.findById(lastItem._id);
    expect(afterProd.variants[0].stock).toBe(0);

    const savedOrders = await Order.find({ 'items.product': lastItem._id });
    expect(savedOrders).toHaveLength(1);
    expect(savedOrders[0].stockReserved).toBe(true);
    expect(savedOrders[0].stockReleased).toBe(false);
    expect(savedOrders[0].reservationExpiresAt).not.toBeNull();

    // Clear loser's cart for next test
    const loserToken = orderA.statusCode === 201 ? buyerBToken : buyerAToken;
    await request(app).delete('/api/cart').set('Authorization', `Bearer ${loserToken}`);
  });

  test('All-or-nothing transaction: if 2nd item fails stock check, 1st item stock is untouched', async () => {
    const item1 = await Product.create({
      name: 'Tx Item One',
      brand: 'Lumière Lab',
      description: 'Has 5 units',
      category: categoryId,
      variants: [{ name: '30ml', sku: 'P6-TX-1', price: 800, salePrice: 0, stock: 5 }],
      isActive: true
    });
    const item2 = await Product.create({
      name: 'Tx Item Two',
      brand: 'Lumière Lab',
      description: 'Has 2 units',
      category: categoryId,
      variants: [{ name: '30ml', sku: 'P6-TX-2', price: 900, salePrice: 0, stock: 2 }],
      isActive: true
    });

    await request(app)
      .post('/api/cart')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ productId: item1._id.toString(), variantSku: 'P6-TX-1', quantity: 2 });
    await request(app)
      .post('/api/cart')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ productId: item2._id.toString(), variantSku: 'P6-TX-2', quantity: 2 });

    // Reduce item2 stock behind the scenes so checkout fails on item2
    await Product.updateOne({ _id: item2._id }, { $set: { 'variants.0.stock': 1 } });

    const failOrder = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ shippingAddress: addr, paymentMethod: 'mock' });
    expect(failOrder.statusCode).toBe(400);

    // Item 1 stock MUST still be 5 (rolled back / never committed)
    const after1 = await Product.findById(item1._id);
    const after2 = await Product.findById(item2._id);
    expect(after1.variants[0].stock).toBe(5);
    expect(after2.variants[0].stock).toBe(1);

    await request(app).delete('/api/cart').set('Authorization', `Bearer ${buyerAToken}`);
  });

  test('Payment success keeps reduced stock and clears expiry', async () => {
    const prod = await Product.create({
      name: 'Keep Stock Serum',
      brand: 'Lumière Lab',
      description: 'Stock stays deducted after payment success',
      category: categoryId,
      variants: [{ name: '30ml', sku: 'P6-KEEP-1', price: 1200, salePrice: 0, stock: 3 }],
      isActive: true
    });

    await request(app)
      .post('/api/cart')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ productId: prod._id.toString(), variantSku: 'P6-KEEP-1', quantity: 2 });

    const orderRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ shippingAddress: addr, paymentMethod: 'mock' });
    expect(orderRes.statusCode).toBe(201);
    const orderId = orderRes.body.order._id;

    expect((await Product.findById(prod._id)).variants[0].stock).toBe(1);

    const payRes = await request(app)
      .post('/api/payments/mock/complete')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ orderId, outcome: 'success' });
    expect(payRes.statusCode).toBe(200);
    expect(payRes.body.order.reservationExpiresAt).toBeNull();

    // Running timeout job later must NOT touch paid orders
    await releaseExpiredReservations(new Date(Date.now() + 60 * 60 * 1000));
    expect((await Product.findById(prod._id)).variants[0].stock).toBe(1);
    expect((await Order.findById(orderId)).status).toBe('confirmed');
  });

  test('15-minute timeout restores stock once; late payment on expired order is blocked', async () => {
    const prod = await Product.create({
      name: 'Timeout Serum',
      brand: 'Lumière Lab',
      description: 'Releases after 15 minutes',
      category: categoryId,
      variants: [{ name: '30ml', sku: 'P6-EXP-1', price: 1000, salePrice: 0, stock: 4 }],
      isActive: true
    });

    // Case A: Expiry job runs twice concurrently -> stock restored EXACTLY ONCE
    await request(app)
      .post('/api/cart')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ productId: prod._id.toString(), variantSku: 'P6-EXP-1', quantity: 2 });
    const o1 = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ shippingAddress: addr, paymentMethod: 'mock' });
    expect((await Product.findById(prod._id)).variants[0].stock).toBe(2);

    // Move reservation expiry into the past (16 minutes ago)
    await Order.updateOne(
      { _id: o1.body.order._id },
      { $set: { reservationExpiresAt: new Date(Date.now() - 16 * 60 * 1000) } }
    );

    await Promise.all([releaseExpiredReservations(), releaseExpiredReservations()]);
    expect((await Product.findById(prod._id)).variants[0].stock).toBe(4);
    const expiredDb = await Order.findById(o1.body.order._id);
    expect(expiredDb.status).toBe('cancelled');
    expect(expiredDb.payment.status).toBe('failed');
    expect(expiredDb.stockReleased).toBe(true);

    // Case B: Late payment arrives AFTER expiry (before cron runs) -> MUST NOT mark paid
    await request(app)
      .post('/api/cart')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ productId: prod._id.toString(), variantSku: 'P6-EXP-1', quantity: 1 });
    const o2 = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ shippingAddress: addr, paymentMethod: 'mock' });
    expect((await Product.findById(prod._id)).variants[0].stock).toBe(3);

    await Order.updateOne(
      { _id: o2.body.order._id },
      { $set: { reservationExpiresAt: new Date(Date.now() - 60 * 1000) } }
    );

    const latePay = await request(app)
      .post('/api/payments/mock/complete')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ orderId: o2.body.order._id, outcome: 'success' });
    expect(latePay.statusCode).toBe(409);

    const afterLate = await Order.findById(o2.body.order._id);
    expect(afterLate.status).toBe('cancelled');
    expect(afterLate.payment.status).toBe('failed');
    expect(afterLate.stockReleased).toBe(true);
    expect((await Product.findById(prod._id)).variants[0].stock).toBe(4);
  });

  test('Simultaneous cancels before shipping restore stock ONLY ONCE', async () => {
    const prod = await Product.create({
      name: 'Cancel Once Serum',
      brand: 'Lumière Lab',
      description: 'Double cancel guard',
      category: categoryId,
      variants: [{ name: '30ml', sku: 'P6-CAN-1', price: 1100, salePrice: 0, stock: 5 }],
      isActive: true
    });

    await request(app)
      .post('/api/cart')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ productId: prod._id.toString(), variantSku: 'P6-CAN-1', quantity: 2 });
    const ord = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ shippingAddress: addr, paymentMethod: 'cod' });
    expect((await Product.findById(prod._id)).variants[0].stock).toBe(3);

    const [c1, c2] = await Promise.all([
      request(app)
        .post(`/api/orders/${ord.body.order._id}/cancel`)
        .set('Authorization', `Bearer ${buyerAToken}`)
        .send({ reason: 'Cancel attempt 1' }),
      request(app)
        .post(`/api/orders/${ord.body.order._id}/cancel`)
        .set('Authorization', `Bearer ${buyerAToken}`)
        .send({ reason: 'Cancel attempt 2' })
    ]);

    expect([c1.statusCode, c2.statusCode].sort()).toEqual([200, 409]);
    expect((await Product.findById(prod._id)).variants[0].stock).toBe(5);
  });
});
