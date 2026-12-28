const jwt = require('jsonwebtoken');
const User = require('../models/User');

const getAccessSecret = () => {
  const secret = process.env.JWT_ACCESS_SECRET;
  if (!secret) {
    throw new Error('JWT_ACCESS_SECRET is not configured in environment variables');
  }
  return secret;
};

const protect = async (req, res, next) => {
  let token;
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    token = req.headers.authorization.split(' ')[1];
  } else if (req.cookies && req.cookies.accessToken) {
    token = req.cookies.accessToken;
  }

  if (!token) {
    return res.status(401).json({ success: false, message: 'Not authorized, token missing' });
  }

  try {
    const decoded = jwt.verify(token, getAccessSecret());
    if (decoded.type && decoded.type !== 'access') {
      return res.status(401).json({ success: false, message: 'Not authorized, invalid token type' });
    }
    const user = await User.findById(decoded.id).select('-password');
    if (!user || !user.isActive) {
      return res.status(401).json({ success: false, message: 'User account not found or deactivated' });
    }
    req.user = user;
    next();
  } catch (error) {
    return res.status(401).json({ success: false, message: 'Not authorized, token invalid or expired' });
  }
};

const adminOnly = (req, res, next) => {
  if (req.user && ['admin', 'superadmin'].includes(req.user.role)) {
    return next();
  }
  return res.status(403).json({ success: false, message: 'Access denied: Admin permissions required' });
};

const superAdminOnly = (req, res, next) => {
  if (req.user && req.user.role === 'superadmin') {
    return next();
  }
  return res.status(403).json({ success: false, message: 'Access denied: Superadmin permissions required' });
};

const adminKey = (req, res, next) => {
  const apiKey = req.headers['x-admin-key'];
  const expectedKey = process.env.ADMIN_SECRET;
  if (!expectedKey) {
    return res.status(500).json({ success: false, message: 'Server error: ADMIN_SECRET is not configured' });
  }
  if (apiKey && apiKey === expectedKey) {
    return next();
  }
  return res.status(403).json({ success: false, message: 'Access denied: Invalid X-Admin-Key header' });
};

module.exports = { protect, adminOnly, superAdminOnly, adminKey };
