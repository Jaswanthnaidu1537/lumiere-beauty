const mongoose = require('mongoose');
const Order = require('../models/Order');
const Product = require('../models/Product');
const Notification = require('../models/Notification');

const RESERVATION_TTL_MS = 15 * 60 * 1000; // 15 minutes

const makeError = (message, statusCode) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

/**
 * Atomically reserves stock for every item inside an active MongoDB transaction session.
 * If ANY item lacks sufficient stock, throws a 400 error so MongoDB rolls back ALL items.
 */
const reserveItemsStock = async (orderItems, session) => {
  for (const item of orderItems) {
    const updatedProduct = await Product.findOneAndUpdate(
      {
        _id: item.product,
        isActive: true,
        variants: {
          $elemMatch: {
            sku: item.variant.sku,
            isActive: { $ne: false },
            stock: { $gte: item.quantity }
          }
        }
      },
      {
        $inc: {
          'variants.$.stock': -item.quantity,
          totalSold: item.quantity
        }
      },
      { session, returnDocument: 'after' }
    );

    if (!updatedProduct) {
      throw makeError(
        `Insufficient stock for ${item.productName} (${item.variant.name || item.variant.sku}). Please update your cart and try again.`,
        400
      );
    }
  }
};

/**
 * Releases reserved stock for an order EXACTLY ONCE inside a MongoDB transaction.
 * Safe under concurrent cancel / payment failure / expiry timeout calls.
 */
const releaseOrderStockOnce = async ({
  orderId,
  newStatus = 'cancelled',
  paymentStatus = null,
  paymentFailureReason = null,
  reason = 'Order cancelled',
  updatedBy = 'System',
  allowedStatuses = ['pending', 'confirmed'],
  userId = null,
  requirePendingPayment = false,
  requireExpiredAt = null,
  isDemo = false
}) => {
  const session = await mongoose.startSession();
  let result = null;

  try {
    await session.withTransaction(async () => {
      const filter = {
        _id: orderId,
        status: { $in: allowedStatuses },
        stockReleased: { $ne: true }
      };

      if (userId) {
        filter.user = userId;
      }
      if (requirePendingPayment) {
        filter['payment.status'] = 'pending';
      }
      if (requireExpiredAt) {
        filter.reservationExpiresAt = { $ne: null, $lte: requireExpiredAt };
      }

      const now = new Date();
      const setFields = {
        status: newStatus,
        cancelReason: reason,
        stockReleased: true,
        stockReleasedAt: now,
        reservationExpiresAt: null
      };

      if (paymentStatus) {
        setFields['payment.status'] = paymentStatus;
      }
      if (paymentFailureReason) {
        setFields['payment.failureReason'] = paymentFailureReason;
      }
      if (isDemo) {
        setFields['payment.method'] = 'mock';
        setFields['payment.isDemo'] = true;
      }

      // Atomic guard: ONLY the first caller flips stockReleased -> true
      const updatedOrder = await Order.findOneAndUpdate(
        filter,
        {
          $set: setFields,
          $push: {
            statusHistory: {
              status: newStatus,
              note: reason,
              updatedBy,
              timestamp: now
            }
          }
        },
        { session, returnDocument: 'after' }
      );

      if (!updatedOrder) {
        result = null;
        return;
      }

      // Restore stock inside the SAME transaction so stock and order stay consistent
      if (updatedOrder.stockReserved !== false) {
        for (const item of updatedOrder.items || []) {
          await Product.updateOne(
            { _id: item.product, 'variants.sku': item.variant?.sku },
            {
              $inc: {
                'variants.$.stock': item.quantity,
                totalSold: -item.quantity
              }
            },
            { session }
          );
        }
      }

      result = updatedOrder;
    });
  } finally {
    await session.endSession();
  }

  return result;
};

/**
 * Finds all unpaid pending orders whose 15-minute stock reservation has expired,
 * cancels them, and restores their reserved stock exactly once.
 */
const releaseExpiredReservations = async (now = new Date()) => {
  const expiredOrders = await Order.find({
    status: 'pending',
    'payment.status': 'pending',
    stockReserved: true,
    stockReleased: { $ne: true },
    reservationExpiresAt: { $ne: null, $lte: now }
  }).select('_id user orderNumber pricing');

  const released = [];
  for (const ord of expiredOrders) {
    const updated = await releaseOrderStockOnce({
      orderId: ord._id,
      newStatus: 'cancelled',
      paymentStatus: 'failed',
      paymentFailureReason: 'Payment window expired (15 minutes)',
      reason: 'Auto-cancelled: 15-minute payment reservation expired',
      updatedBy: 'Reservation Timeout Job',
      allowedStatuses: ['pending'],
      requirePendingPayment: true,
      requireExpiredAt: now
    });

    if (updated) {
      released.push(updated);
      await Notification.create({
        user: updated.user,
        type: 'order',
        title: 'Order Expired — Stock Released',
        message: `Order #${updated.orderNumber} expired before payment was completed and was automatically cancelled.`,
        link: `/orders/${updated._id}`
      });
    }
  }

  return released;
};

module.exports = {
  RESERVATION_TTL_MS,
  reserveItemsStock,
  releaseOrderStockOnce,
  releaseExpiredReservations
};
