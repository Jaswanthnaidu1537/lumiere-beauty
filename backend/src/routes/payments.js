const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Order = require('../models/Order');
const { protect } = require('../middleware/auth');
const {
  getPaymentConfig,
  isMockPaymentAllowed,
  createPaymentSession,
  processMockPayment
} = require('../services/paymentService');

// @route   GET /api/payments/config
// Tells the frontend which payment mode is active (never enables mock in production).
router.get('/config', (req, res) => {
  res.json({ success: true, ...getPaymentConfig() });
});

// @route   POST /api/payments/mock/session
// Returns a demo payment session using the server-calculated order total.
router.post('/mock/session', protect, async (req, res, next) => {
  try {
    if (!isMockPaymentAllowed()) {
      return res.status(403).json({
        success: false,
        message: 'Demo/mock payments are disabled in production.'
      });
    }

    const { orderId } = req.body || {};
    if (!orderId || !mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({ success: false, message: 'Valid orderId is required' });
    }

    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    if (order.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'You can only pay for your own orders' });
    }
    if (order.status !== 'pending' || order.payment?.status !== 'pending') {
      return res.status(409).json({
        success: false,
        message: `Order is already '${order.status}' (payment: '${order.payment?.status}')`
      });
    }

    const session = await createPaymentSession(order);
    res.json({ success: true, session });
  } catch (err) {
    next(err);
  }
});

// @route   POST /api/payments/mock/complete
// Simulates success, failure, or cancel for the logged-in user's own pending order.
// Strictly ignores any client-sent amount/total/status.
router.post('/mock/complete', protect, async (req, res, next) => {
  try {
    const { orderId, outcome } = req.body || {};
    if (!orderId || !mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({ success: false, message: 'Valid orderId is required' });
    }

    const result = await processMockPayment({
      orderId,
      userId: req.user._id,
      outcome
    });

    const { statusCode, ...payload } = result;
    res.status(statusCode).json(payload);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
