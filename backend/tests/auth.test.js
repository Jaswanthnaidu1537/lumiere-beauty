const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const app = require('../src/server');
const User = require('../src/models/User');
const Order = require('../src/models/Order');
const { connectDB, disconnectDB } = require('../src/config/db');

jest.setTimeout(120000);

const extractRefreshCookie = (res) => {
  const cookies = res.headers['set-cookie'] || [];
  return cookies.find((c) => c.startsWith('refreshToken='));
};

describe('Phase 1: Auth (Signup, Login, Logout, Refresh)', () => {
  const uniqueEmail = `phase1_${Date.now()}@beauty.com`;
  const password = 'Password123!';
  let accessToken = '';
  let refreshCookie = '';
  let rotatedCookie = '';

  beforeAll(async () => {
    await connectDB();
  });

  afterAll(async () => {
    await disconnectDB();
  });

  test('POST /api/auth/register — rejects invalid input', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'A',
      email: 'not-an-email',
      password: 'short'
    });
    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
    expect(Array.isArray(res.body.errors)).toBe(true);
  });

  test('POST /api/auth/register — creates customer, forces role, sets 15m JWT & HttpOnly cookie', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Phase One User',
      email: uniqueEmail,
      password,
      role: 'admin' // attacker attempt must be ignored
    });

    expect(res.statusCode).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.user.role).toBe('customer');
    expect(res.body.user.password).toBeUndefined();
    expect(res.body.user.refreshTokens).toBeUndefined();
    expect(res.body.accessToken).toBeDefined();

    const decoded = jwt.decode(res.body.accessToken);
    expect(decoded.type).toBe('access');
    expect(decoded.exp - decoded.iat).toBe(15 * 60); // 15 minutes exactly

    const cookie = extractRefreshCookie(res);
    expect(cookie).toBeDefined();
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Path=\/api\/auth/i);
  });

  test('POST /api/auth/register — rejects duplicate email', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Duplicate User',
      email: uniqueEmail,
      password
    });
    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
  });

  test('POST /api/auth/login — rejects wrong password', async () => {
    const res = await request(app).post('/api/auth/login').send({
      email: uniqueEmail,
      password: 'WrongPassword123'
    });
    expect(res.statusCode).toBe(401);
    expect(res.body.success).toBe(false);
  });

  test('POST /api/auth/login — logs in and issues 15m access token + HttpOnly refresh cookie', async () => {
    const res = await request(app).post('/api/auth/login').send({
      email: uniqueEmail,
      password
    });
    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.accessToken).toBeDefined();
    expect(res.body.user.password).toBeUndefined();
    expect(res.body.user.refreshTokens).toBeUndefined();

    accessToken = res.body.accessToken;
    refreshCookie = extractRefreshCookie(res);
    expect(refreshCookie).toBeDefined();
    expect(refreshCookie).toMatch(/HttpOnly/i);
  });

  test('GET /api/auth/me — rejects missing token and accepts valid access token', async () => {
    const unauth = await request(app).get('/api/auth/me');
    expect(unauth.statusCode).toBe(401);

    const authRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(authRes.statusCode).toBe(200);
    expect(authRes.body.user.email).toBe(uniqueEmail);
    expect(authRes.body.user.password).toBeUndefined();
    expect(authRes.body.user.refreshTokens).toBeUndefined();
  });

  test('POST /api/auth/refresh — rejects missing cookie', async () => {
    const res = await request(app).post('/api/auth/refresh');
    expect(res.statusCode).toBe(401);
  });

  test('POST /api/auth/refresh — rotates refresh cookie and rejects reusing old cookie', async () => {
    const refreshRes = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', refreshCookie);
    expect(refreshRes.statusCode).toBe(200);
    expect(refreshRes.body.success).toBe(true);
    expect(refreshRes.body.accessToken).toBeDefined();

    const decoded = jwt.decode(refreshRes.body.accessToken);
    expect(decoded.exp - decoded.iat).toBe(15 * 60);

    rotatedCookie = extractRefreshCookie(refreshRes);
    expect(rotatedCookie).toBeDefined();
    expect(rotatedCookie.split(';')[0]).not.toBe(refreshCookie.split(';')[0]);

    // Reusing the old cookie must fail (revoked after rotation)
    const reuseRes = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', refreshCookie);
    expect(reuseRes.statusCode).toBe(401);
  });

  test('POST /api/auth/logout — clears cookie and revokes refresh token in DB', async () => {
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', rotatedCookie);
    expect(logoutRes.statusCode).toBe(200);
    expect(logoutRes.body.success).toBe(true);

    const clearedCookie = extractRefreshCookie(logoutRes);
    expect(clearedCookie).toBeDefined();
    expect(clearedCookie).toMatch(/refreshToken=;/);

    // Calling /refresh with the logged-out cookie must fail
    const afterLogout = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', rotatedCookie);
    expect(afterLogout.statusCode).toBe(401);
  });

  test('POST /api/auth/login — blocks deactivated accounts', async () => {
    await User.updateOne({ email: uniqueEmail }, { $set: { isActive: false } });
    const res = await request(app).post('/api/auth/login').send({
      email: uniqueEmail,
      password
    });
    expect(res.statusCode).toBe(403);
    expect(res.body.success).toBe(false);
  });

  test('Self-deactivate flow: wrong password, deactivation keeps orders, blocks login/old tokens/reactivation, admin can reactivate', async () => {
    const email = `deactivate_${Date.now()}@beauty.com`;
    const pwd = 'Password123!';

    // 1. Register a fresh customer
    const regRes = await request(app).post('/api/auth/register').send({
      name: 'Deactivate Test User',
      email,
      password: pwd
    });
    expect(regRes.statusCode).toBe(201);
    const userId = regRes.body.user._id;
    const oldAccessToken = regRes.body.accessToken;
    const oldRefreshCookie = extractRefreshCookie(regRes);

    // Give the user an order so we confirm orders are kept
    const savedOrder = await Order.create({
      user: userId,
      items: [],
      shippingAddress: {
        name: 'Deactivate Test User',
        phone: '9876543210',
        street: '1 Test Street',
        city: 'Mumbai',
        state: 'MH',
        pincode: '400001'
      },
      pricing: { subtotal: 500, total: 500 }
    });

    // 2. Wrong password -> 400, account stays active
    const wrongRes = await request(app)
      .post('/api/auth/me/deactivate')
      .set('Authorization', `Bearer ${oldAccessToken}`)
      .set('Cookie', oldRefreshCookie)
      .send({ password: 'WrongPassword1!' });
    expect(wrongRes.statusCode).toBe(400);
    expect(wrongRes.body.success).toBe(false);

    const stillActive = await User.findById(userId);
    expect(stillActive.isActive).toBe(true);

    // 3. Successful deactivation (even if attacker sends another user's id in body, token ID is used)
    const adminDoc = await User.findOne({ email: 'admin@beauty.com' });
    const deactRes = await request(app)
      .post('/api/auth/me/deactivate')
      .set('Authorization', `Bearer ${oldAccessToken}`)
      .set('Cookie', oldRefreshCookie)
      .send({ password: pwd, userId: adminDoc._id.toString() });
    expect(deactRes.statusCode).toBe(200);
    expect(deactRes.body.success).toBe(true);

    const clearedCookie = extractRefreshCookie(deactRes);
    expect(clearedCookie).toBeDefined();
    expect(clearedCookie).toMatch(/refreshToken=;/);

    // Confirm user and orders are preserved, refresh tokens wiped, and admin untouched
    const afterUser = await User.findById(userId).select('+refreshTokens');
    expect(afterUser).not.toBeNull();
    expect(afterUser.isActive).toBe(false);
    expect(afterUser.refreshTokens).toHaveLength(0);

    const stillAdmin = await User.findById(adminDoc._id);
    expect(stillAdmin.isActive).toBe(true);

    const keptOrder = await Order.findById(savedOrder._id);
    expect(keptOrder).not.toBeNull();

    // 4. Login is blocked
    const loginRes = await request(app).post('/api/auth/login').send({ email, password: pwd });
    expect(loginRes.statusCode).toBe(403);

    // 5. Old access token is rejected immediately
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${oldAccessToken}`);
    expect(meRes.statusCode).toBe(401);

    // 6. Old refresh cookie is rejected
    const refreshRes = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', oldRefreshCookie);
    expect(refreshRes.statusCode).toBe(401);

    // 7. Cannot reactivate via signup or profile update
    const reRegRes = await request(app).post('/api/auth/register').send({
      name: 'Try Reactivate',
      email,
      password: pwd,
      isActive: true
    });
    expect(reRegRes.statusCode).toBe(400);

    const profileReactivate = await request(app)
      .put('/api/auth/me')
      .set('Authorization', `Bearer ${oldAccessToken}`)
      .send({ isActive: true });
    expect(profileReactivate.statusCode).toBe(401);

    const stillDeactivated = await User.findById(userId);
    expect(stillDeactivated.isActive).toBe(false);

    // 8. Admin CAN reactivate the account
    const adminLogin = await request(app).post('/api/auth/login').send({
      email: 'admin@beauty.com',
      password: 'Admin@2025!'
    });
    expect(adminLogin.statusCode).toBe(200);

    const reactivateRes = await request(app)
      .put(`/api/admin/users/${userId}/status`)
      .set('Authorization', `Bearer ${adminLogin.body.accessToken}`)
      .set('X-Admin-Key', process.env.ADMIN_SECRET);
    expect(reactivateRes.statusCode).toBe(200);
    expect(reactivateRes.body.user.isActive).toBe(true);
    expect(reactivateRes.body.user.password).toBeUndefined();
    expect(reactivateRes.body.user.refreshTokens).toBeUndefined();

    // User can log in again after admin reactivation
    const reloginRes = await request(app).post('/api/auth/login').send({ email, password: pwd });
    expect(reloginRes.statusCode).toBe(200);
  });
});
