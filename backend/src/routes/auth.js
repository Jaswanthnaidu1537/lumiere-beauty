const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { body } = require('express-validator');
const User = require('../models/User');
const { protect } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { authLimiter } = require('../middleware/rateLimiter');
const { sendWelcomeEmail, sendPasswordReset } = require('../services/emailService');

const ACCESS_TOKEN_TTL = '15m';
const REFRESH_TOKEN_TTL = '7d';
const REFRESH_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_ACTIVE_SESSIONS = 5;

const getAccessSecret = () => {
  if (!process.env.JWT_ACCESS_SECRET) {
    throw new Error('JWT_ACCESS_SECRET is not configured in environment variables');
  }
  return process.env.JWT_ACCESS_SECRET;
};

const getRefreshSecret = () => {
  if (!process.env.JWT_REFRESH_SECRET) {
    throw new Error('JWT_REFRESH_SECRET is not configured in environment variables');
  }
  return process.env.JWT_REFRESH_SECRET;
};

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

const getRefreshCookieOptions = () => {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    // Cross-site Vercel -> Render refresh requests require SameSite=None + Secure in production
    sameSite: isProd ? 'none' : 'lax',
    path: '/api/auth'
  };
};

// Token Generators
const generateAccessToken = (user) => {
  return jwt.sign(
    { id: user._id.toString(), role: user.role, type: 'access' },
    getAccessSecret(),
    { expiresIn: ACCESS_TOKEN_TTL }
  );
};

const generateRefreshToken = (user) => {
  return jwt.sign(
    { id: user._id.toString(), jti: crypto.randomUUID(), type: 'refresh' },
    getRefreshSecret(),
    { expiresIn: REFRESH_TOKEN_TTL }
  );
};

const pruneExpiredTokens = (tokens = []) => {
  const now = Date.now();
  return tokens.filter((t) => new Date(t.expiresAt).getTime() > now);
};

const issueTokens = async (user, res, oldRefreshTokenHash = null) => {
  const accessToken = generateAccessToken(user);
  const refreshToken = generateRefreshToken(user);
  const newHash = hashToken(refreshToken);
  const expiresAt = new Date(Date.now() + REFRESH_COOKIE_MAX_AGE_MS);

  let activeTokens = pruneExpiredTokens(user.refreshTokens || []);
  if (oldRefreshTokenHash) {
    activeTokens = activeTokens.filter((t) => t.tokenHash !== oldRefreshTokenHash);
  }
  activeTokens.push({ tokenHash: newHash, expiresAt });

  // Keep only the most recent active sessions
  if (activeTokens.length > MAX_ACTIVE_SESSIONS) {
    activeTokens = activeTokens.slice(activeTokens.length - MAX_ACTIVE_SESSIONS);
  }

  user.refreshTokens = activeTokens;
  await user.save();

  res.cookie('refreshToken', refreshToken, {
    ...getRefreshCookieOptions(),
    maxAge: REFRESH_COOKIE_MAX_AGE_MS
  });

  return accessToken;
};

// @route   POST /api/auth/register
router.post(
  '/register',
  authLimiter,
  validate([
    body('name').trim().isLength({ min: 2, max: 80 }).withMessage('Name must be between 2 and 80 characters'),
    body('email').trim().isEmail().withMessage('Valid email is required').normalizeEmail(),
    body('password')
      .isLength({ min: 8 })
      .withMessage('Password must be at least 8 characters long')
      .matches(/^(?=.*[A-Za-z])(?=.*\d).+$/)
      .withMessage('Password must contain at least one letter and one number'),
    body('phone').optional({ values: 'falsy' }).trim().isLength({ min: 7, max: 20 }).withMessage('Invalid phone number')
  ]),
  async (req, res, next) => {
    try {
      const { name, email, password, phone = '' } = req.body;
      const normalizedEmail = email.toLowerCase();

      const existingUser = await User.findOne({ email: normalizedEmail });
      if (existingUser) {
        return res.status(400).json({ success: false, message: 'Email is already registered' });
      }

      // Always force customer role and active status on public signup
      const user = await User.create({
        name,
        email: normalizedEmail,
        password,
        phone,
        role: 'customer',
        isActive: true
      });

      const accessToken = await issueTokens(user, res);
      sendWelcomeEmail(user);

      res.status(201).json({
        success: true,
        user: user.toSafeObject(),
        accessToken
      });
    } catch (err) {
      next(err);
    }
  }
);

// @route   POST /api/auth/login
router.post(
  '/login',
  authLimiter,
  validate([
    body('email').trim().isEmail().withMessage('Valid email is required').normalizeEmail(),
    body('password').notEmpty().withMessage('Password is required')
  ]),
  async (req, res, next) => {
    try {
      const { email, password } = req.body;
      const user = await User.findOne({ email: email.toLowerCase() }).select('+refreshTokens');

      if (!user) {
        return res.status(401).json({ success: false, message: 'Invalid email or password' });
      }

      if (!user.isActive) {
        return res.status(403).json({ success: false, message: 'Account is deactivated. Please contact support.' });
      }

      if (user.isLocked()) {
        const timeRemaining = Math.ceil((user.lockUntil - Date.now()) / 60000);
        return res.status(429).json({
          success: false,
          message: `Account locked due to multiple failed attempts. Try again in ${timeRemaining} minutes.`
        });
      }

      const isMatch = await user.comparePassword(password);
      if (!isMatch) {
        await user.incLoginAttempts();
        return res.status(401).json({ success: false, message: 'Invalid email or password' });
      }

      // Reset login attempts & update lastLoginAt
      user.loginAttempts = 0;
      user.lockUntil = undefined;
      user.lastLoginAt = Date.now();

      const accessToken = await issueTokens(user, res);

      res.status(200).json({
        success: true,
        user: user.toSafeObject(),
        accessToken
      });
    } catch (err) {
      next(err);
    }
  }
);

// @route   POST /api/auth/refresh
router.post('/refresh', async (req, res, next) => {
  const refreshToken = req.cookies?.refreshToken;
  if (!refreshToken) {
    return res.status(401).json({ success: false, message: 'Refresh token missing' });
  }

  try {
    const decoded = jwt.verify(refreshToken, getRefreshSecret());
    if (decoded.type !== 'refresh') {
      res.clearCookie('refreshToken', getRefreshCookieOptions());
      return res.status(401).json({ success: false, message: 'Invalid refresh token' });
    }

    const user = await User.findById(decoded.id).select('+refreshTokens');
    if (!user || !user.isActive) {
      res.clearCookie('refreshToken', getRefreshCookieOptions());
      return res.status(401).json({ success: false, message: 'Invalid refresh token' });
    }

    const incomingHash = hashToken(refreshToken);
    const activeTokens = pruneExpiredTokens(user.refreshTokens || []);
    const tokenExists = activeTokens.some((t) => t.tokenHash === incomingHash);

    if (!tokenExists) {
      res.clearCookie('refreshToken', getRefreshCookieOptions());
      return res.status(401).json({ success: false, message: 'Refresh token revoked or already used' });
    }

    // Rotate refresh token and issue a fresh 15-minute access token
    const newAccessToken = await issueTokens(user, res, incomingHash);
    res.json({
      success: true,
      accessToken: newAccessToken,
      user: user.toSafeObject()
    });
  } catch (err) {
    res.clearCookie('refreshToken', getRefreshCookieOptions());
    if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
      return res.status(401).json({ success: false, message: 'Refresh token expired or invalid' });
    }
    next(err);
  }
});

// @route   POST /api/auth/logout
router.post('/logout', async (req, res, next) => {
  try {
    const refreshToken = req.cookies?.refreshToken;
    if (refreshToken && process.env.JWT_REFRESH_SECRET) {
      try {
        const decoded = jwt.verify(refreshToken, getRefreshSecret());
        const incomingHash = hashToken(refreshToken);
        await User.updateOne(
          { _id: decoded.id },
          { $pull: { refreshTokens: { tokenHash: incomingHash } } }
        );
      } catch (err) {
        // Token may already be expired/invalid; still clear cookie below
      }
    }

    res.clearCookie('refreshToken', getRefreshCookieOptions());
    res.json({ success: true, message: 'Logged out successfully' });
  } catch (err) {
    next(err);
  }
});

// @route   GET /api/auth/me
router.get('/me', protect, async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select('-password').populate('wishlist');
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    res.json({
      success: true,
      user: user.toSafeObject(),
      wishlistCount: user.wishlist.length
    });
  } catch (err) {
    next(err);
  }
});

// @route   PUT /api/auth/me
router.put(
  '/me',
  protect,
  validate([
    body('name').optional().trim().isLength({ min: 2, max: 80 }).withMessage('Name must be between 2 and 80 characters'),
    body('phone').optional({ values: 'falsy' }).trim().isLength({ min: 7, max: 20 }).withMessage('Invalid phone number'),
    body('avatar').optional({ values: 'falsy' }).isURL().withMessage('Avatar must be a valid URL')
  ]),
  async (req, res, next) => {
    try {
      const { name, phone, avatar } = req.body;
      const user = await User.findById(req.user._id);
      if (name !== undefined) user.name = name;
      if (phone !== undefined) user.phone = phone;
      if (avatar !== undefined) user.avatar = avatar;
      await user.save();
      res.json({ success: true, user: user.toSafeObject() });
    } catch (err) {
      next(err);
    }
  }
);

// @route   POST /api/auth/me/deactivate
// Self-deactivate the logged-in user (ID always comes from JWT token).
// Keeps user & orders in DB, revokes all refresh tokens, clears cookie.
router.post(
  '/me/deactivate',
  protect,
  authLimiter,
  validate([body('password').notEmpty().withMessage('Current password is required')]),
  async (req, res, next) => {
    try {
      const { password } = req.body;
      const user = await User.findById(req.user._id).select('+refreshTokens');

      if (!user || !user.isActive) {
        res.clearCookie('refreshToken', getRefreshCookieOptions());
        return res.status(401).json({ success: false, message: 'User account not found or already deactivated' });
      }

      const isMatch = await user.comparePassword(password);
      if (!isMatch) {
        return res.status(400).json({ success: false, message: 'Current password is incorrect' });
      }

      user.isActive = false;
      user.refreshTokens = [];
      await user.save();

      res.clearCookie('refreshToken', getRefreshCookieOptions());
      res.json({
        success: true,
        message: 'Your account has been deactivated. Only an admin can reactivate it.'
      });
    } catch (err) {
      next(err);
    }
  }
);

// @route   PUT /api/auth/me/password
router.put(
  '/me/password',
  protect,
  validate([
    body('currentPassword').notEmpty().withMessage('Current password required'),
    body('newPassword')
      .isLength({ min: 8 })
      .withMessage('New password must be at least 8 characters')
      .matches(/^(?=.*[A-Za-z])(?=.*\d).+$/)
      .withMessage('New password must contain at least one letter and one number')
  ]),
  async (req, res, next) => {
    try {
      const { currentPassword, newPassword } = req.body;
      const user = await User.findById(req.user._id).select('+refreshTokens');

      const isMatch = await user.comparePassword(currentPassword);
      if (!isMatch) {
        return res.status(400).json({ success: false, message: 'Current password is incorrect' });
      }

      user.password = newPassword;
      user.refreshTokens = [];
      await user.save();

      res.clearCookie('refreshToken', getRefreshCookieOptions());
      res.json({ success: true, message: 'Password updated successfully. Please log in again.' });
    } catch (err) {
      next(err);
    }
  }
);

// Address endpoints
router.post(
  '/me/addresses',
  protect,
  validate([
    body('street').trim().notEmpty().withMessage('Street is required'),
    body('city').trim().notEmpty().withMessage('City is required'),
    body('state').trim().notEmpty().withMessage('State is required'),
    body('pincode').trim().notEmpty().withMessage('Pincode is required'),
    body('label').optional().trim().isLength({ max: 40 }).withMessage('Label too long')
  ]),
  async (req, res, next) => {
    try {
      const { label = 'Home', street, city, state, pincode, isDefault } = req.body;
      const user = await User.findById(req.user._id);

      if (isDefault) {
        user.addresses.forEach((addr) => (addr.isDefault = false));
      }

      user.addresses.push({ label, street, city, state, pincode, isDefault: isDefault || user.addresses.length === 0 });
      await user.save();
      res.json({ success: true, addresses: user.addresses });
    } catch (err) {
      next(err);
    }
  }
);

router.put('/me/addresses/:id', protect, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid address ID' });
    }
    const { label, street, city, state, pincode, isDefault } = req.body || {};
    const user = await User.findById(req.user._id);
    const addr = user.addresses.id(req.params.id);

    if (!addr) {
      return res.status(404).json({ success: false, message: 'Address not found' });
    }

    if (isDefault) {
      user.addresses.forEach((a) => (a.isDefault = false));
    }

    if (label) addr.label = label;
    if (street) addr.street = street;
    if (city) addr.city = city;
    if (state) addr.state = state;
    if (pincode) addr.pincode = pincode;
    if (isDefault !== undefined) addr.isDefault = isDefault;

    await user.save();
    res.json({ success: true, addresses: user.addresses });
  } catch (err) {
    next(err);
  }
});

router.delete('/me/addresses/:id', protect, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid address ID' });
    }
    const user = await User.findById(req.user._id);
    user.addresses = user.addresses.filter((a) => a._id.toString() !== req.params.id);
    await user.save();
    res.json({ success: true, addresses: user.addresses });
  } catch (err) {
    next(err);
  }
});

// Forgot & Reset Password
router.post(
  '/forgot-password',
  authLimiter,
  validate([body('email').trim().isEmail().withMessage('Valid email is required').normalizeEmail()]),
  async (req, res, next) => {
    try {
      const { email } = req.body;
      const user = await User.findOne({ email: email.toLowerCase() });

      if (!user) {
        return res.json({ success: true, message: 'If the email exists, a reset link will be sent.' });
      }

      const resetToken = crypto.randomBytes(32).toString('hex');
      user.passwordResetToken = crypto.createHash('sha256').update(resetToken).digest('hex');
      user.passwordResetExpires = Date.now() + 60 * 60 * 1000; // 1 hour
      await user.save();

      const resetURL = `${process.env.CLIENT_URL || 'http://localhost:3000'}/reset-password/${resetToken}`;
      sendPasswordReset(user, resetURL);

      res.json({ success: true, message: 'If the email exists, a reset link will be sent.' });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/reset-password/:token',
  authLimiter,
  validate([
    body('password')
      .isLength({ min: 8 })
      .withMessage('Password must be at least 8 characters long')
      .matches(/^(?=.*[A-Za-z])(?=.*\d).+$/)
      .withMessage('Password must contain at least one letter and one number')
  ]),
  async (req, res, next) => {
    try {
      const hashedToken = crypto.createHash('sha256').update(req.params.token).digest('hex');
      const user = await User.findOne({
        passwordResetToken: hashedToken,
        passwordResetExpires: { $gt: Date.now() }
      }).select('+refreshTokens');

      if (!user) {
        return res.status(400).json({ success: false, message: 'Token invalid or expired' });
      }

      user.password = req.body.password;
      user.passwordResetToken = undefined;
      user.passwordResetExpires = undefined;
      user.refreshTokens = [];
      await user.save();

      res.json({ success: true, message: 'Password reset successful. You can now log in.' });
    } catch (err) {
      next(err);
    }
  }
);

// Wishlist Endpoints
router.post('/me/wishlist/:productId', protect, async (req, res, next) => {
  try {
    const productId = req.params.productId;
    if (!mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({ success: false, message: 'Invalid product ID' });
    }
    const user = await User.findById(req.user._id);

    const exists = user.wishlist.some((id) => id.toString() === productId);
    if (exists) {
      user.wishlist = user.wishlist.filter((id) => id.toString() !== productId);
    } else {
      user.wishlist.push(productId);
    }

    await user.save();
    const updatedUser = await User.findById(user._id).populate('wishlist');
    res.json({ success: true, wishlist: updatedUser.wishlist, inWishlist: !exists });
  } catch (err) {
    next(err);
  }
});

router.get('/me/wishlist', protect, async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).populate({
      path: 'wishlist',
      populate: { path: 'category', select: 'name slug' }
    });
    res.json({ success: true, wishlist: user.wishlist });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
