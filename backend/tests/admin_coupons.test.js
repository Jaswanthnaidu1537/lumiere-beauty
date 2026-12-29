const request = require('supertest');
const app = require('../src/server');
const Product = require('../src/models/Product');
const Category = require('../src/models/Category');
const Coupon = require('../src/models/Coupon');
const User = require('../src/models/User');
const { connectDB, disconnectDB } = require('../src/config/db');

jest.setTimeout(120000);

describe('Phase 4: Admin Panel, X-Admin-Key & Atomic Coupon Limits', () => {
  let adminToken = '';
  let adminId = '';
  let buyerAToken = '';
  let buyerBToken = '';
  let buyerBId = '';
  let product = null;
  let categoryId = '';

  const adminKey = process.env.ADMIN_SECRET;
  const addr = {
    name: 'Test Buyer',
    phone: '9876543210',
    street: '12 Rose Avenue',
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400001'
  };

  beforeAll(async () => {
    await connectDB();

    const adminRes = await request(app).post('/api/auth/login').send({
      email: 'admin@beauty.com',
      password: 'Admin@2025!'
    });
    adminToken = adminRes.body.accessToken;
    adminId = adminRes.body.user._id;

    const category = await Category.findOne({ slug: 'skincare' });
    categoryId = category._id.toString();

    product = await Product.create({
      name: 'Phase 4 Luxury Serum',
      brand: 'Lumière Lab',
      description: 'Product for coupon & admin tests',
      category: category._id,
      variants: [{ name: '30ml', sku: 'P4-SERUM-30', price: 2000, salePrice: 0, stock: 50 }],
      isActive: true
    });

    const buyerARes = await request(app).post('/api/auth/register').send({
      name: 'Coupon Buyer A',
      email: `p4_buyerA_${Date.now()}@beauty.com`,
      password: 'Password123!'
    });
    buyerAToken = buyerARes.body.accessToken;

    const buyerBRes = await request(app).post('/api/auth/register').send({
      name: 'Coupon Buyer B',
      email: `p4_buyerB_${Date.now()}@beauty.com`,
      password: 'Password123!'
    });
    buyerBToken = buyerBRes.body.accessToken;
    buyerBId = buyerBRes.body.user._id;
  });

  afterAll(async () => {
    await disconnectDB();
  });

  test('Protects admin, coupon, and category write routes with JWT role + X-Admin-Key', async () => {
    // Guest -> 401
    expect((await request(app).get('/api/admin/dashboard')).statusCode).toBe(401);
    expect((await request(app).get('/api/coupons')).statusCode).toBe(401);

    // Customer -> 403
    expect(
      (await request(app).get('/api/admin/dashboard').set('Authorization', `Bearer ${buyerAToken}`)).statusCode
    ).toBe(403);
    expect(
      (await request(app).get('/api/coupons').set('Authorization', `Bearer ${buyerAToken}`)).statusCode
    ).toBe(403);

    // Admin without X-Admin-Key -> 403
    expect(
      (await request(app).get('/api/admin/dashboard').set('Authorization', `Bearer ${adminToken}`)).statusCode
    ).toBe(403);
    expect(
      (await request(app).get('/api/coupons').set('Authorization', `Bearer ${adminToken}`)).statusCode
    ).toBe(403);
    expect(
      (await request(app).post('/api/categories').set('Authorization', `Bearer ${adminToken}`).send({ name: 'Blocked' })).statusCode
    ).toBe(403);

    // Admin with wrong X-Admin-Key -> 403
    expect(
      (
        await request(app)
          .get('/api/admin/dashboard')
          .set('Authorization', `Bearer ${adminToken}`)
          .set('X-Admin-Key', 'wrong-key')
      ).statusCode
    ).toBe(403);

    // Admin with valid JWT + X-Admin-Key -> 200
    const dash = await request(app)
      .get('/api/admin/dashboard')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Admin-Key', adminKey);
    expect(dash.statusCode).toBe(200);
    expect(dash.body.success).toBe(true);
  });

  test('Admin can deactivate/reactivate users (and cannot self-deactivate there)', async () => {
    // Self-deactivate via admin endpoint blocked
    const selfRes = await request(app)
      .put(`/api/admin/users/${adminId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Admin-Key', adminKey);
    expect(selfRes.statusCode).toBe(400);

    // Deactivate Buyer B
    const deactRes = await request(app)
      .put(`/api/admin/users/${buyerBId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Admin-Key', adminKey);
    expect(deactRes.statusCode).toBe(200);
    expect(deactRes.body.user.isActive).toBe(false);
    expect(deactRes.body.user.password).toBeUndefined();

    // Buyer B refresh tokens wiped
    const dbUser = await User.findById(buyerBId).select('+refreshTokens');
    expect(dbUser.refreshTokens).toHaveLength(0);

    // Reactivate Buyer B
    const reactRes = await request(app)
      .put(`/api/admin/users/${buyerBId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Admin-Key', adminKey);
    expect(reactRes.statusCode).toBe(200);
    expect(reactRes.body.user.isActive).toBe(true);
  });

  test('Admin coupon CRUD, validation, public list, and server-side disable', async () => {
    const nextMonth = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const lastWeek = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

    // Invalid percentage > 100
    const badPct = await request(app)
      .post('/api/coupons')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Admin-Key', adminKey)
      .send({ code: 'TOOHIGH', type: 'percentage', value: 150, expiresAt: nextMonth });
    expect(badPct.statusCode).toBe(400);

    // Past expiry date
    const badDate = await request(app)
      .post('/api/coupons')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Admin-Key', adminKey)
      .send({ code: 'EXPIRED1', type: 'fixed', value: 100, expiresAt: lastWeek });
    expect(badDate.statusCode).toBe(400);

    // Create public percentage coupon (20% off, min ₹1000, max ₹300, total 50, perUser 1)
    const pubRes = await request(app)
      .post('/api/coupons')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Admin-Key', adminKey)
      .send({
        code: 'PCT20',
        description: '20% off up to ₹300',
        type: 'percentage',
        value: 20,
        minOrderValue: 1000,
        maxDiscount: 300,
        usageLimit: 50,
        perUserLimit: 1,
        isPublic: true,
        expiresAt: nextMonth
      });
    expect(pubRes.statusCode).toBe(201);

    // Create private flat coupon
    const privRes = await request(app)
      .post('/api/coupons')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Admin-Key', adminKey)
      .send({
        code: 'SECRET100',
        type: 'fixed',
        value: 100,
        minOrderValue: 500,
        usageLimit: 10,
        perUserLimit: 1,
        isPublic: false,
        expiresAt: nextMonth
      });
    expect(privRes.statusCode).toBe(201);

    // Public list includes PCT20 but NOT SECRET100 and never leaks usedBy
    const pubList = await request(app).get('/api/coupons/public');
    expect(pubList.statusCode).toBe(200);
    expect(pubList.body.coupons.some((c) => c.code === 'PCT20')).toBe(true);
    expect(pubList.body.coupons.some((c) => c.code === 'SECRET100')).toBe(false);
    expect(pubList.body.coupons[0].usedBy).toBeUndefined();

    // Server caps percentage discount at maxDiscount (20% of ₹2000 = ₹400 -> capped at ₹300)
    const valRes = await request(app)
      .post('/api/coupons/validate')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ code: 'PCT20', cartAmount: 2000 });
    expect(valRes.statusCode).toBe(200);
    expect(valRes.body.coupon.discountAmount).toBe(300);

    // Disable PCT20 -> disappears from public list and rejected on validate
    const disableRes = await request(app)
      .put(`/api/coupons/${pubRes.body.coupon._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Admin-Key', adminKey)
      .send({ isActive: false });
    expect(disableRes.statusCode).toBe(200);
    expect(disableRes.body.coupon.isActive).toBe(false);

    const pubListAfter = await request(app).get('/api/coupons/public');
    expect(pubListAfter.body.coupons.some((c) => c.code === 'PCT20')).toBe(false);

    const valDisabled = await request(app)
      .post('/api/coupons/validate')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ code: 'PCT20', cartAmount: 2000 });
    expect(valDisabled.statusCode).toBe(404);
  });

  test('Simultaneous orders cannot exceed coupon usageLimit OR perUserLimit', async () => {
    const nextMonth = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

    // Create a coupon with total usageLimit: 1
    await request(app)
      .post('/api/coupons')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Admin-Key', adminKey)
      .send({
        code: 'ONLYONE',
        type: 'fixed',
        value: 250,
        minOrderValue: 1000,
        usageLimit: 1,
        perUserLimit: 1,
        isPublic: true,
        expiresAt: nextMonth
      });

    const sku = product.variants[0].sku;

    // Both Buyer A and Buyer B put item in cart & apply ONLYONE
    await Promise.all([
      request(app)
        .post('/api/cart')
        .set('Authorization', `Bearer ${buyerAToken}`)
        .send({ productId: product._id.toString(), variantSku: sku, quantity: 1 }),
      request(app)
        .post('/api/cart')
        .set('Authorization', `Bearer ${buyerBToken}`)
        .send({ productId: product._id.toString(), variantSku: sku, quantity: 1 })
    ]);

    const [applyA, applyB] = await Promise.all([
      request(app).post('/api/cart/apply-coupon').set('Authorization', `Bearer ${buyerAToken}`).send({ code: 'ONLYONE' }),
      request(app).post('/api/cart/apply-coupon').set('Authorization', `Bearer ${buyerBToken}`).send({ code: 'ONLYONE' })
    ]);
    expect(applyA.statusCode).toBe(200);
    expect(applyB.statusCode).toBe(200);

    // Fire BOTH orders simultaneously!
    const [orderA, orderB] = await Promise.all([
      request(app).post('/api/orders').set('Authorization', `Bearer ${buyerAToken}`).send({ shippingAddress: addr, paymentMethod: 'cod' }),
      request(app).post('/api/orders').set('Authorization', `Bearer ${buyerBToken}`).send({ shippingAddress: addr, paymentMethod: 'cod' })
    ]);

    const statuses = [orderA.statusCode, orderB.statusCode].sort();
    expect(statuses).toEqual([201, 400]);

    const couponAfter = await Coupon.findOne({ code: 'ONLYONE' });
    expect(couponAfter.usedCount).toBe(1);
    expect(couponAfter.usedBy).toHaveLength(1);

    // Winner's order got the exact ₹250 flat discount calculated on server
    const winner = orderA.statusCode === 201 ? orderA.body.order : orderB.body.order;
    const loserToken = orderA.statusCode === 201 ? buyerBToken : buyerAToken;
    await request(app).delete('/api/cart').set('Authorization', `Bearer ${loserToken}`);
    expect(winner.pricing.couponCode).toBe('ONLYONE');
    expect(winner.pricing.couponDiscount).toBe(250);
    // subtotal 2000 + shipping 0 + GST 360 - coupon 250 = 2110
    expect(winner.pricing.total).toBe(2110);

    // Admin can update the winning order's status
    const updOrder = await request(app)
      .put(`/api/orders/${winner._id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Admin-Key', adminKey)
      .send({ status: 'confirmed' });
    expect(updOrder.statusCode).toBe(200);
    expect(updOrder.body.order.status).toBe('confirmed');

    // Now test perUserLimit: 1 (even though usageLimit is 5)
    await request(app)
      .post('/api/coupons')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Admin-Key', adminKey)
      .send({
        code: 'ONCEPERUSER',
        type: 'fixed',
        value: 100,
        minOrderValue: 500,
        usageLimit: 5,
        perUserLimit: 1,
        isPublic: true,
        expiresAt: nextMonth
      });

    await request(app)
      .post('/api/cart')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ productId: product._id.toString(), variantSku: sku, quantity: 1 });
    await request(app)
      .post('/api/cart/apply-coupon')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ code: 'ONCEPERUSER' });
    const firstUse = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ shippingAddress: addr, paymentMethod: 'cod' });
    expect(firstUse.statusCode).toBe(201);

    // Buyer A tries to use ONCEPERUSER a second time -> blocked!
    await request(app)
      .post('/api/cart')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ productId: product._id.toString(), variantSku: sku, quantity: 1 });
    const secondApply = await request(app)
      .post('/api/cart/apply-coupon')
      .set('Authorization', `Bearer ${buyerAToken}`)
      .send({ code: 'ONCEPERUSER' });
    expect(secondApply.statusCode).toBe(400);
    expect(secondApply.body.message).toMatch(/usage limit/i);

    const onceAfter = await Coupon.findOne({ code: 'ONCEPERUSER' });
    expect(onceAfter.usedCount).toBe(1);
  });

  test('Admin "My Orders" shows ONLY their own orders; all customers orders come only from /api/admin/orders', async () => {
    const sku = product.variants[0].sku;

    // Customer (Buyer B) places an order
    await request(app)
      .post('/api/cart')
      .set('Authorization', `Bearer ${buyerBToken}`)
      .send({ productId: product._id.toString(), variantSku: sku, quantity: 1 });
    const custOrderRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${buyerBToken}`)
      .send({ shippingAddress: addr, paymentMethod: 'cod' });
    expect(custOrderRes.statusCode).toBe(201);
    const custOrderId = custOrderRes.body.order._id;

    // Admin places their OWN order
    await request(app)
      .post('/api/cart')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ productId: product._id.toString(), variantSku: sku, quantity: 1 });
    const adminOrderRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ shippingAddress: { ...addr, name: 'Admin Self Order' }, paymentMethod: 'cod' });
    expect(adminOrderRes.statusCode).toBe(201);
    const adminOrderId = adminOrderRes.body.order._id;

    // Admin's "My Orders" (GET /api/orders) returns ONLY the admin's own order
    const adminMyOrders = await request(app)
      .get('/api/orders')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminMyOrders.statusCode).toBe(200);
    expect(adminMyOrders.body.orders.every((o) => o.user._id === adminId)).toBe(true);
    expect(adminMyOrders.body.orders.some((o) => o._id === adminOrderId)).toBe(true);
    expect(adminMyOrders.body.orders.some((o) => o._id === custOrderId)).toBe(false);

    // Admin cannot fetch customer's order through personal GET /api/orders/:id
    const personalDetail = await request(app)
      .get(`/api/orders/${custOrderId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(personalDetail.statusCode).toBe(403);

    // Customer cannot access /api/admin/orders
    const custAdminOrders = await request(app)
      .get('/api/admin/orders')
      .set('Authorization', `Bearer ${buyerBToken}`);
    expect(custAdminOrders.statusCode).toBe(403);

    // Admin without X-Admin-Key cannot access /api/admin/orders
    const noKeyAdminOrders = await request(app)
      .get('/api/admin/orders')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(noKeyAdminOrders.statusCode).toBe(403);

    // Admin WITH JWT + X-Admin-Key sees ALL customers' orders on /api/admin/orders
    const allOrders = await request(app)
      .get('/api/admin/orders?limit=50')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Admin-Key', adminKey);
    expect(allOrders.statusCode).toBe(200);
    expect(allOrders.body.orders.some((o) => o._id === custOrderId)).toBe(true);
    expect(allOrders.body.orders.some((o) => o._id === adminOrderId)).toBe(true);

    // Admin can fetch customer's order detail via /api/admin/orders/:id
    const adminOrderDetail = await request(app)
      .get(`/api/admin/orders/${custOrderId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Admin-Key', adminKey);
    expect(adminOrderDetail.statusCode).toBe(200);
    expect(adminOrderDetail.body.order._id).toBe(custOrderId);
  });
});
