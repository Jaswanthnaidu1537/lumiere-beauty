const crypto = require('crypto');
const Order = require('../models/Order');
const Notification = require('../models/Notification');
const { releaseOrderStockOnce } = require('./stockService');

const DEMO_LABEL = 'Demo payment, no real money';

/**
 * Mock payments are ONLY enabled through an explicit demo setting:
 * - In development/test: requires PAYMENT_MODE=mock
 * - In production: BLOCKED by default; requires BOTH PAYMENT_MODE=mock
 *   AND ENABLE_DEMO_PAYMENTS=true to be explicitly set.
 */
const isMockPaymentAllowed = () => {
  const mode = (process.env.PAYMENT_MODE || '').trim().toLowerCase();
  if (mode !== 'mock') {
    return false;
  }
  if (process.env.NODE_ENV === 'production') {
    return process.env.ENABLE_DEMO_PAYMENTS === 'true';
  }
  return true;
};

const getPaymentConfig = () => {
  if (isMockPaymentAllowed()) {
    return {
      mode: 'mock',
      isDemo: true,
      label: DEMO_LABEL
    };
  }

  const hasRazorpayKeys = Boolean(
    process.env.RAZORPAY_KEY_ID &&
      process.env.RAZORPAY_KEY_SECRET &&
      !process.env.RAZORPAY_KEY_ID.includes('your_key_id')
  );

  if (hasRazorpayKeys) {
    return {
      mode: 'razorpay',
      isDemo: false,
      label: 'Razorpay Payment'
    };
  }

  return {
    mode: 'disabled',
    isDemo: false,
    label: 'Online payments are currently disabled'
  };
};

/**
 * Future swap point for Razorpay TEST mode:
 * replace/extend this function to call razorpay.orders.create(...)
 */
const createPaymentSession = async (order) => {
  if (!isMockPaymentAllowed()) {
    const err = new Error('Mock payment is disabled in this environment');
    err.statusCode = 403;
    throw err;
  }

  return {
    provider: 'mock',
    isDemo: true,
    label: DEMO_LABEL,
    orderId: order._id.toString(),
    orderNumber: order.orderNumber,
    amount: order.pricing.total,
    amountInPaise: Math.round(order.pricing.total * 100),
    currency: 'INR'
  };
};

/**
 * Processes a demo payment atomically so:
 * - Only the order's owner can act on it
 * - Only pending, non-expired orders with pending payment can be paid
 * - Late payments on expired orders NEVER mark them paid (stock is released once instead)
 * - Failure/cancel restores reserved stock EXACTLY ONCE
 * - Repeated/simultaneous requests can NEVER process the same order twice
 */
const processMockPayment = async ({ orderId, userId, outcome }) => {
  if (!isMockPaymentAllowed()) {
    return { statusCode: 403, success: false, message: 'Demo/mock payments are disabled in production.' };
  }

  if (!['success', 'failure', 'cancel'].includes(outcome)) {
    return { statusCode: 400, success: false, message: "Outcome must be 'success', 'failure', or 'cancel'" };
  }

  const now = new Date();

  if (outcome === 'success') {
    // Atomic guard: MUST still be pending AND within the 15-minute reservation window
    const paidOrder = await Order.findOneAndUpdate(
      {
        _id: orderId,
        user: userId,
        status: 'pending',
        'payment.status': 'pending',
        $or: [
          { reservationExpiresAt: null },
          { reservationExpiresAt: { $gt: now } }
        ]
      },
      {
        $set: {
          status: 'confirmed',
          reservationExpiresAt: null, // keep reduced stock permanently
          'payment.method': 'mock',
          'payment.status': 'paid',
          'payment.isDemo': true,
          'payment.mockPaymentId': `demo_pay_${crypto.randomUUID()}`,
          'payment.failureReason': '',
          'payment.paidAt': now
        },
        $push: {
          statusHistory: {
            status: 'confirmed',
            note: `${DEMO_LABEL} — simulated success`,
            updatedBy: 'Demo Payment Service',
            timestamp: now
          }
        }
      },
      { returnDocument: 'after' }
    );

    if (!paidOrder) {
      const existing = await Order.findById(orderId);
      if (!existing) {
        return { statusCode: 404, success: false, message: 'Order not found' };
      }
      if (existing.user.toString() !== userId.toString()) {
        return { statusCode: 403, success: false, message: 'You can only pay for your own orders' };
      }
      // If reservation window expired, release stock exactly once and refuse late payment
      if (
        existing.status === 'pending' &&
        existing.payment?.status === 'pending' &&
        existing.reservationExpiresAt &&
        existing.reservationExpiresAt <= now
      ) {
        await releaseOrderStockOnce({
          orderId: existing._id,
          newStatus: 'cancelled',
          paymentStatus: 'failed',
          paymentFailureReason: 'Payment window expired (15 minutes)',
          reason: 'Auto-cancelled: 15-minute payment reservation expired before payment arrived',
          updatedBy: 'Demo Payment Service',
          allowedStatuses: ['pending'],
          requirePendingPayment: true,
          requireExpiredAt: now,
          isDemo: true
        });
        return {
          statusCode: 409,
          success: false,
          message: 'Payment window expired (15 minutes). This order has been cancelled and stock was released.'
        };
      }

      return {
        statusCode: 409,
        success: false,
        message: `This order is already '${existing.status}' (payment: '${existing.payment?.status}') and cannot be processed again.`
      };
    }

    await Notification.create({
      user: paidOrder.user,
      type: 'order',
      title: 'Demo Payment Succeeded',
      message: `Order #${paidOrder.orderNumber} (₹${paidOrder.pricing.total.toFixed(2)}) — ${DEMO_LABEL} (success).`,
      link: `/orders/${paidOrder._id}`
    });

    return {
      statusCode: 200,
      success: true,
      isDemo: true,
      label: DEMO_LABEL,
      amount: paidOrder.pricing.total,
      order: paidOrder
    };
  }

  // outcome === 'failure' or 'cancel': release stock EXACTLY ONCE atomically
  const reason =
    outcome === 'cancel'
      ? `${DEMO_LABEL} — cancelled by user`
      : `${DEMO_LABEL} — simulated failure`;

  const cancelledOrder = await releaseOrderStockOnce({
    orderId,
    userId,
    newStatus: 'cancelled',
    paymentStatus: 'failed',
    paymentFailureReason: reason,
    reason,
    updatedBy: 'Demo Payment Service',
    allowedStatuses: ['pending'],
    requirePendingPayment: true,
    isDemo: true
  });

  if (!cancelledOrder) {
    const existing = await Order.findById(orderId);
    if (!existing) {
      return { statusCode: 404, success: false, message: 'Order not found' };
    }
    if (existing.user.toString() !== userId.toString()) {
      return { statusCode: 403, success: false, message: 'You can only pay for your own orders' };
    }
    return {
      statusCode: 409,
      success: false,
      message: `This order is already '${existing.status}' (payment: '${existing.payment?.status}') and cannot be processed again.`
    };
  }

  await Notification.create({
    user: cancelledOrder.user,
    type: 'order',
    title: outcome === 'cancel' ? 'Demo Payment Cancelled' : 'Demo Payment Failed',
    message: `Order #${cancelledOrder.orderNumber} (₹${cancelledOrder.pricing.total.toFixed(2)}) — ${DEMO_LABEL} (${outcome}).`,
    link: `/orders/${cancelledOrder._id}`
  });

  return {
    statusCode: 200,
    success: true,
    isDemo: true,
    label: DEMO_LABEL,
    amount: cancelledOrder.pricing.total,
    order: cancelledOrder
  };
};

module.exports = {
  DEMO_LABEL,
  isMockPaymentAllowed,
  getPaymentConfig,
  createPaymentSession,
  processMockPayment
};
