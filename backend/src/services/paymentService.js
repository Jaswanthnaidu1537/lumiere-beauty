const crypto = require('crypto');
const Order = require('../models/Order');
const Product = require('../models/Product');
const Notification = require('../models/Notification');

const DEMO_LABEL = 'Demo payment, no real money';

/**
 * Mock payments are NEVER allowed in production,
 * even if someone accidentally sets PAYMENT_MODE=mock.
 */
const isMockPaymentAllowed = () => {
  if (process.env.NODE_ENV === 'production') {
    return false;
  }
  const mode = (process.env.PAYMENT_MODE || '').trim().toLowerCase();
  return mode === 'mock';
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

const restoreOrderStock = async (order) => {
  for (const item of order.items || []) {
    await Product.updateOne(
      { _id: item.product, 'variants.sku': item.variant?.sku },
      { $inc: { 'variants.$.stock': item.quantity, totalSold: -item.quantity } }
    );
  }
};

/**
 * Processes a demo payment atomically so:
 * - Only the order's owner can act on it
 * - Only pending orders with pending payment can be processed
 * - Repeated/simultaneous requests can NEVER process the same order twice
 * - Amount always comes from the server-saved order.pricing.total
 */
const processMockPayment = async ({ orderId, userId, outcome }) => {
  if (!isMockPaymentAllowed()) {
    return { statusCode: 403, success: false, message: 'Demo/mock payments are disabled in production.' };
  }

  if (!['success', 'failure', 'cancel'].includes(outcome)) {
    return { statusCode: 400, success: false, message: "Outcome must be 'success', 'failure', or 'cancel'" };
  }

  const now = new Date();
  let update;

  if (outcome === 'success') {
    update = {
      $set: {
        status: 'confirmed',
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
    };
  } else {
    const reason =
      outcome === 'cancel'
        ? `${DEMO_LABEL} — cancelled by user`
        : `${DEMO_LABEL} — simulated failure`;

    update = {
      $set: {
        status: 'cancelled',
        cancelReason: reason,
        'payment.method': 'mock',
        'payment.status': 'failed',
        'payment.isDemo': true,
        'payment.failureReason': reason
      },
      $push: {
        statusHistory: {
          status: 'cancelled',
          note: reason,
          updatedBy: 'Demo Payment Service',
          timestamp: now
        }
      }
    };
  }

  // Atomic conditional transition: prevents double-processing under concurrent requests
  const updatedOrder = await Order.findOneAndUpdate(
    {
      _id: orderId,
      user: userId,
      status: 'pending',
      'payment.status': 'pending'
    },
    update,
    { returnDocument: 'after' }
  );

  if (!updatedOrder) {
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

  if (outcome === 'failure' || outcome === 'cancel') {
    await restoreOrderStock(updatedOrder);
  }

  const notifTitle =
    outcome === 'success'
      ? 'Demo Payment Succeeded'
      : outcome === 'cancel'
      ? 'Demo Payment Cancelled'
      : 'Demo Payment Failed';

  await Notification.create({
    user: updatedOrder.user,
    type: 'order',
    title: notifTitle,
    message: `Order #${updatedOrder.orderNumber} (₹${updatedOrder.pricing.total.toFixed(2)}) — ${DEMO_LABEL} (${outcome}).`,
    link: `/orders/${updatedOrder._id}`
  });

  return {
    statusCode: 200,
    success: true,
    isDemo: true,
    label: DEMO_LABEL,
    amount: updatedOrder.pricing.total,
    order: updatedOrder
  };
};

module.exports = {
  DEMO_LABEL,
  isMockPaymentAllowed,
  getPaymentConfig,
  createPaymentSession,
  processMockPayment
};
