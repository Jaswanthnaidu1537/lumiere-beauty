const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Order = require('../models/Order');
const User = require('../models/User');
const Coupon = require('../models/Coupon');
const Notification = require('../models/Notification');
const AuditLog = require('../models/AuditLog');
const { protect, adminOnly, adminKey } = require('../middleware/auth');
const { orderLimiter } = require('../middleware/rateLimiter');
const { sendOrderConfirmation, sendOrderStatusUpdate } = require('../services/emailService');
const { computeCouponDiscount, checkCouponEligibility } = require('../utils/couponUtils');
const {
  RESERVATION_TTL_MS,
  reserveItemsStock,
  releaseOrderStockOnce
} = require('../services/stockService');

// Helper to validate status transitions
const validTransitions = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['processing', 'cancelled'],
  processing: ['shipped', 'cancelled'],
  shipped: ['out_for_delivery'],
  out_for_delivery: ['delivered'],
  delivered: ['refunded'],
  cancelled: [],
  refunded: []
};

const makeHttpError = (message, statusCode) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const validateShippingAddress = (addr) => {
  if (!addr || typeof addr !== 'object') {
    return 'Shipping address is required';
  }
  const requiredFields = ['name', 'phone', 'street', 'city', 'state', 'pincode'];
  for (const field of requiredFields) {
    if (!addr[field] || typeof addr[field] !== 'string' || !addr[field].trim()) {
      return `Shipping address '${field}' is required`;
    }
  }
  return null;
};

// @route   POST /api/orders
// Calculates ALL prices on the server and reserves stock atomically inside a MongoDB transaction
// so ALL items succeed or NONE do.
router.post('/', protect, orderLimiter, async (req, res, next) => {
  try {
    const { shippingAddress, paymentMethod = 'cod', pointsToRedeem = 0 } = req.body || {};

    const allowedMethods = ['cod', 'razorpay', 'upi', 'mock'];
    if (!allowedMethods.includes(paymentMethod)) {
      return res.status(400).json({ success: false, message: `Unsupported payment method: ${paymentMethod}` });
    }

    const addressError = validateShippingAddress(shippingAddress);
    if (addressError) {
      return res.status(400).json({ success: false, message: addressError });
    }

    const parsedPoints = Number(pointsToRedeem);
    if (!Number.isInteger(parsedPoints) || parsedPoints < 0) {
      return res.status(400).json({
        success: false,
        message: 'pointsToRedeem must be a non-negative whole number'
      });
    }

    const sanitizedAddress = {
      name: shippingAddress.name.trim(),
      phone: shippingAddress.phone.trim(),
      street: shippingAddress.street.trim(),
      city: shippingAddress.city.trim(),
      state: shippingAddress.state.trim(),
      pincode: shippingAddress.pincode.trim()
    };

    const session = await mongoose.startSession();
    let createdOrder = null;
    let userSnapshot = null;

    try {
      await session.withTransaction(async () => {
        const user = await User.findById(req.user._id).populate('cart.product').session(session);
        if (!user || !user.cart || user.cart.length === 0) {
          throw makeHttpError('Cart is empty', 400);
        }

        const orderItems = [];
        let subtotal = 0;

        // Validate every cart item against live DB product data and build purchase-time snapshot
        for (const item of user.cart) {
          const product = item.product;
          if (!product || !product.isActive) {
            throw makeHttpError(
              `Product '${product ? product.name : 'item'}' is no longer available`,
              400
            );
          }

          if (!Number.isInteger(item.quantity) || item.quantity < 1) {
            throw makeHttpError(`Invalid quantity for ${product.name}`, 400);
          }

          const variant = product.variants.find(
            (v) => v.sku === item.variantSku && v.isActive !== false
          );
          if (!variant) {
            throw makeHttpError(`Selected variant for ${product.name} is no longer available`, 400);
          }

          if (variant.stock < item.quantity) {
            throw makeHttpError(
              `Insufficient stock for ${product.name} (${variant.name}). Available: ${variant.stock}`,
              400
            );
          }

          const unitPrice = variant.salePrice > 0 ? variant.salePrice : variant.price;
          const itemSubtotal = Number((unitPrice * item.quantity).toFixed(2));
          subtotal += itemSubtotal;

          orderItems.push({
            product: product._id,
            variant: {
              sku: variant.sku,
              name: variant.name,
              price: variant.price,
              salePrice: variant.salePrice
            },
            productName: product.name,
            productImage: product.images[0]?.url || '',
            quantity: item.quantity,
            unitPrice,
            subtotal: itemSubtotal
          });
        }

        // Atomically reserve stock for ALL items inside this transaction (all or nothing)
        await reserveItemsStock(orderItems, session);

        // Server-side pricing calculation
        subtotal = Number(subtotal.toFixed(2));
        const shippingFee = subtotal >= 999 ? 0 : 99;
        const taxAmount = Number((subtotal * 0.18).toFixed(2)); // 18% GST

        let couponDiscount = 0;
        let couponCode = '';

        if (user.appliedCoupon?.code) {
          const candidateCode = String(user.appliedCoupon.code).trim().toUpperCase();
          const now = new Date();

          // Atomic coupon claim inside the SAME transaction
          const claimedCoupon = await Coupon.findOneAndUpdate(
            {
              code: candidateCode,
              isActive: true,
              expiresAt: { $gt: now },
              minOrderValue: { $lte: subtotal },
              $expr: {
                $and: [
                  { $lt: ['$usedCount', '$usageLimit'] },
                  {
                    $lt: [
                      {
                        $size: {
                          $filter: {
                            input: { $ifNull: ['$usedBy', []] },
                            as: 'u',
                            cond: { $eq: ['$$u', user._id] }
                          }
                        }
                      },
                      { $ifNull: ['$perUserLimit', 1] }
                    ]
                  }
                ]
              }
            },
            {
              $inc: { usedCount: 1 },
              $push: { usedBy: user._id }
            },
            { session, returnDocument: 'after' }
          );

          if (!claimedCoupon) {
            const existingCoupon = await Coupon.findOne({ code: candidateCode }).session(session);
            const reason =
              checkCouponEligibility(existingCoupon, subtotal, user._id) ||
              'Coupon is no longer available';
            throw makeHttpError(reason, 400);
          }

          couponCode = claimedCoupon.code;
          couponDiscount = computeCouponDiscount(claimedCoupon, subtotal);
        }

        // Redeem Loyalty Points (100 pts = ₹10)
        const pointsRedeemed = Math.min(parsedPoints, Math.max(0, user.points || 0));
        const pointsDiscount = Number(((pointsRedeemed / 100) * 10).toFixed(2));
        if (pointsRedeemed > 0) {
          user.points -= pointsRedeemed;
        }

        const totalDiscount = Number((couponDiscount + pointsDiscount).toFixed(2));
        const total = Number(Math.max(0, subtotal + shippingFee + taxAmount - totalDiscount).toFixed(2));
        const pointsEarned = Math.floor(total / 10);

        // Online/demo orders hold reserved stock for 15 minutes before auto-release
        const reservationExpiresAt =
          paymentMethod === 'cod' ? null : new Date(Date.now() + RESERVATION_TTL_MS);

        const order = new Order({
          user: user._id,
          items: orderItems,
          shippingAddress: sanitizedAddress,
          pricing: {
            subtotal,
            shippingFee,
            taxAmount,
            discountAmount: totalDiscount,
            couponCode,
            couponDiscount,
            pointsRedeemed,
            pointsDiscount,
            total
          },
          status: 'pending',
          statusHistory: [
            {
              status: 'pending',
              note:
                paymentMethod === 'cod'
                  ? 'Order placed — Cash on Delivery'
                  : 'Order placed — pending payment (stock reserved for 15 minutes)',
              updatedBy: 'Customer'
            }
          ],
          payment: {
            method: paymentMethod,
            status: 'pending'
          },
          pointsEarned,
          stockReserved: true,
          stockReleased: false,
          reservationExpiresAt
        });

        await order.save({ session });

        // Clear cart & saved state atomically inside the SAME transaction
        user.cart = [];
        user.appliedCoupon = undefined;
        user.pointsToRedeem = 0;
        await user.save({ session });

        createdOrder = order;
        userSnapshot = user;
      });
    } finally {
      await session.endSession();
    }

    // Side effects run ONLY after transaction commits cleanly
    sendOrderConfirmation(userSnapshot, createdOrder);

    await Notification.create({
      user: createdOrder.user,
      type: 'order',
      title: 'Order Placed — Pending Payment',
      message: `Your order #${createdOrder.orderNumber} for ₹${createdOrder.pricing.total.toFixed(2)} has been created and is pending payment.`,
      link: `/orders/${createdOrder._id}`
    });

    res.status(201).json({
      success: true,
      order: createdOrder
    });
  } catch (err) {
    next(err);
  }
});

// @route   GET /api/orders
// "My Orders" — ALWAYS scoped to the logged-in user's ID for every role (including admins).
// Admins must use GET /api/admin/orders to view all customers' orders.
router.get('/', protect, async (req, res, next) => {
  try {
    const { status, dateFrom, dateTo, search, page = 1, limit = 10 } = req.query;
    const query = { user: req.user._id };

    if (status) query.status = status;
    if (dateFrom || dateTo) {
      query.createdAt = {};
      if (dateFrom) query.createdAt.$gte = new Date(dateFrom);
      if (dateTo) query.createdAt.$lte = new Date(dateTo);
    }
    if (search) {
      const safe = String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(safe, 'i');
      query.$or = [{ orderNumber: regex }, { 'shippingAddress.name': regex }];
    }

    const pageNum = Math.max(parseInt(page, 10) || 1, 1);
    const limitNum = Math.min(Math.max(parseInt(limit, 10) || 10, 1), 50);
    const skip = (pageNum - 1) * limitNum;

    const [orders, total] = await Promise.all([
      Order.find(query)
        .populate('user', 'name email avatar')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum),
      Order.countDocuments(query)
    ]);

    res.json({
      success: true,
      orders,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitNum)
    });
  } catch (err) {
    next(err);
  }
});

// @route   GET /api/orders/admin/export
router.get('/admin/export', protect, adminOnly, adminKey, async (req, res, next) => {
  try {
    const orders = await Order.find().populate('user', 'name email').sort({ createdAt: -1 });

    let csv = 'OrderNumber,Customer,Email,Total,Status,PaymentMethod,PaymentStatus,Date\n';
    orders.forEach((o) => {
      csv += `"${o.orderNumber}","${o.user?.name || 'N/A'}","${o.user?.email || 'N/A'}",${o.pricing.total},"${o.status}","${o.payment.method}","${o.payment.status}","${o.createdAt.toISOString()}"\n`;
    });

    res.header('Content-Type', 'text/csv');
    res.attachment('lumiere_orders_export.csv');
    res.send(csv);
  } catch (err) {
    next(err);
  }
});

// @route   GET /api/orders/:id
router.get('/:id', protect, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid order ID' });
    }

    const order = await Order.findById(req.params.id)
      .populate('user', 'name email phone avatar')
      .populate('items.product', 'name slug images brand');

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    if (order.user._id.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Access denied to this order' });
    }

    res.json({ success: true, order });
  } catch (err) {
    next(err);
  }
});

// @route   PUT /api/orders/:id/status
router.put('/:id/status', protect, adminOnly, adminKey, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid order ID' });
    }

    const { status, note = '', trackingNumber, carrier } = req.body;
    const existingOrder = await Order.findById(req.params.id).populate('user');

    if (!existingOrder) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    const currentStatus = existingOrder.status;
    const allowed = validTransitions[currentStatus] || [];
    if (!allowed.includes(status) && req.user.role !== 'superadmin') {
      return res.status(400).json({
        success: false,
        message: `Invalid status transition from '${currentStatus}' to '${status}'. Allowed: [${allowed.join(', ')}]`
      });
    }

    let order;
    if (status === 'cancelled') {
      // Restore reserved stock EXACTLY ONCE when admin cancels before shipping
      order = await releaseOrderStockOnce({
        orderId: existingOrder._id,
        newStatus: 'cancelled',
        reason: note || 'Cancelled by admin',
        updatedBy: req.user.name || 'Admin',
        allowedStatuses: ['pending', 'confirmed', 'processing']
      });
      if (!order) {
        return res.status(409).json({
          success: false,
          message: 'Order could not be cancelled (already cancelled, shipped, or stock already released).'
        });
      }
      await order.populate('user');
    } else {
      existingOrder.status = status;
      existingOrder.statusHistory.push({
        status,
        note: note || `Status updated to ${status}`,
        updatedBy: req.user.name || 'Admin'
      });

      if (trackingNumber) existingOrder.delivery.trackingNumber = trackingNumber;
      if (carrier) existingOrder.delivery.carrier = carrier;

      if (status === 'shipped') {
        existingOrder.delivery.estimatedDate = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
        existingOrder.reservationExpiresAt = null;
      }
      if (status === 'delivered') {
        existingOrder.delivery.deliveredAt = Date.now();
        existingOrder.payment.status = 'paid';
        existingOrder.payment.paidAt = Date.now();
        existingOrder.reservationExpiresAt = null;

        if (existingOrder.user && existingOrder.pointsEarned > 0) {
          await User.updateOne(
            { _id: existingOrder.user._id },
            { $inc: { points: existingOrder.pointsEarned } }
          );
        }
      }

      await existingOrder.save();
      order = existingOrder;
    }

    if (order.user) {
      sendOrderStatusUpdate(order.user, order);
      await Notification.create({
        user: order.user._id,
        type: 'order',
        title: `Order Status Updated: ${status.toUpperCase()}`,
        message: `Your order #${order.orderNumber} is now ${status.replace('_', ' ')}.`,
        link: `/orders/${order._id}`
      });
    }

    await AuditLog.create({
      admin: req.user._id,
      action: 'UPDATE_ORDER_STATUS',
      resourceType: 'Order',
      resourceId: order._id.toString(),
      details: { orderNumber: order.orderNumber, from: currentStatus, to: status },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    });

    res.json({ success: true, order });
  } catch (err) {
    next(err);
  }
});

// @route   POST /api/orders/:id/cancel
// Cancels the logged-in user's own order before shipping and restores stock EXACTLY ONCE.
router.post('/:id/cancel', protect, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid order ID' });
    }

    const { reason = 'Cancelled by customer' } = req.body || {};

    const updatedOrder = await releaseOrderStockOnce({
      orderId: req.params.id,
      userId: req.user._id,
      newStatus: 'cancelled',
      reason,
      updatedBy: req.user.name || 'Customer',
      allowedStatuses: ['pending', 'confirmed']
    });

    if (!updatedOrder) {
      const existing = await Order.findById(req.params.id);
      if (!existing) {
        return res.status(404).json({ success: false, message: 'Order not found' });
      }
      if (existing.user.toString() !== req.user._id.toString()) {
        return res.status(403).json({ success: false, message: 'Unauthorized' });
      }
      if (existing.status === 'cancelled') {
        return res.status(409).json({
          success: false,
          message: 'Order is already cancelled.'
        });
      }
      return res.status(400).json({
        success: false,
        message: `Order cannot be cancelled in '${existing.status}' stage.`
      });
    }

    await AuditLog.create({
      admin: req.user._id,
      action: 'CANCEL_ORDER',
      resourceType: 'Order',
      resourceId: updatedOrder._id.toString(),
      details: { reason },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    });

    res.json({
      success: true,
      message: 'Order cancelled and stock restored',
      order: updatedOrder
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
