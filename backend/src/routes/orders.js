const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Order = require('../models/Order');
const Product = require('../models/Product');
const User = require('../models/User');
const Coupon = require('../models/Coupon');
const Notification = require('../models/Notification');
const AuditLog = require('../models/AuditLog');
const { protect, adminOnly, adminKey } = require('../middleware/auth');
const { orderLimiter } = require('../middleware/rateLimiter');
const { sendOrderConfirmation, sendOrderStatusUpdate } = require('../services/emailService');
const { computeCouponDiscount, checkCouponEligibility } = require('../utils/couponUtils');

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
// Calculates ALL prices and totals strictly on the server from DB product prices.
// No payment is processed in Phase 3: every new order starts as "pending" / payment "pending".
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

    const user = await User.findById(req.user._id).populate('cart.product');
    if (!user.cart || user.cart.length === 0) {
      return res.status(400).json({ success: false, message: 'Cart is empty' });
    }

    const orderItems = [];
    let subtotal = 0;

    // Validate every cart item against live DB product data and build purchase-time snapshot
    for (const item of user.cart) {
      const product = item.product;
      if (!product || !product.isActive) {
        return res.status(400).json({
          success: false,
          message: `Product '${product ? product.name : 'item'}' is no longer available`
        });
      }

      if (!Number.isInteger(item.quantity) || item.quantity < 1) {
        return res.status(400).json({
          success: false,
          message: `Invalid quantity for ${product.name}`
        });
      }

      const variant = product.variants.find((v) => v.sku === item.variantSku && v.isActive !== false);
      if (!variant) {
        return res.status(400).json({
          success: false,
          message: `Selected variant for ${product.name} is no longer available`
        });
      }

      if (variant.stock < item.quantity) {
        return res.status(400).json({
          success: false,
          message: `Insufficient stock for ${product.name} (${variant.name}). Available: ${variant.stock}`
        });
      }

      const unitPrice = variant.salePrice > 0 ? variant.salePrice : variant.price;
      const itemSubtotal = Number((unitPrice * item.quantity).toFixed(2));
      subtotal += itemSubtotal;

      // Purchase-time snapshot (stays unchanged even if product is later edited)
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

    // Server-side pricing calculation
    subtotal = Number(subtotal.toFixed(2));
    const shippingFee = subtotal >= 999 ? 0 : 99;
    const taxAmount = Number((subtotal * 0.18).toFixed(2)); // 18% GST

    let couponDiscount = 0;
    let couponCode = '';
    let claimedCouponId = null;

    if (user.appliedCoupon?.code) {
      const candidateCode = String(user.appliedCoupon.code).trim().toUpperCase();
      const now = new Date();

      // Atomic claim: prevents simultaneous orders from exceeding usageLimit OR perUserLimit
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
        { returnDocument: 'after' }
      );

      if (!claimedCoupon) {
        const existingCoupon = await Coupon.findOne({ code: candidateCode });
        const reason =
          checkCouponEligibility(existingCoupon, subtotal, user._id) ||
          'Coupon is no longer available';
        return res.status(400).json({ success: false, message: reason });
      }

      claimedCouponId = claimedCoupon._id;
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

    // Calculate earned loyalty points (1 point per ₹10 spent on final total)
    const pointsEarned = Math.floor(total / 10);

    // Phase 3: No payments yet — every new order stays "pending" / payment "pending"
    const sanitizedAddress = {
      name: shippingAddress.name.trim(),
      phone: shippingAddress.phone.trim(),
      street: shippingAddress.street.trim(),
      city: shippingAddress.city.trim(),
      state: shippingAddress.state.trim(),
      pincode: shippingAddress.pincode.trim()
    };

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
          note: 'Order placed — pending payment',
          updatedBy: 'Customer'
        }
      ],
      payment: {
        method: paymentMethod,
        status: 'pending'
      },
      pointsEarned
    });

    try {
      await order.save();
    } catch (saveErr) {
      // Roll back claimed coupon if order failed to save
      if (claimedCouponId) {
        await Coupon.updateOne(
          { _id: claimedCouponId },
          { $inc: { usedCount: -1 }, $pop: { usedBy: 1 } }
        );
      }
      throw saveErr;
    }

    // Update stock & totalSold (atomic reservation + expiry will be added in Phase 6)
    for (const item of orderItems) {
      await Product.updateOne(
        { _id: item.product, 'variants.sku': item.variant.sku },
        {
          $inc: {
            'variants.$.stock': -item.quantity,
            totalSold: item.quantity
          }
        }
      );
    }

    // Clear cart & saved state
    user.cart = [];
    user.appliedCoupon = undefined;
    user.pointsToRedeem = 0;
    await user.save();

    // Send confirmation email & notification
    sendOrderConfirmation(user, order);

    await Notification.create({
      user: user._id,
      type: 'order',
      title: 'Order Placed — Pending Payment',
      message: `Your order #${order.orderNumber} for ₹${order.pricing.total.toFixed(2)} has been created and is pending payment.`,
      link: `/orders/${order._id}`
    });

    res.status(201).json({
      success: true,
      order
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
    const order = await Order.findById(req.params.id).populate('user');

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    const currentStatus = order.status;
    const allowed = validTransitions[currentStatus] || [];
    if (!allowed.includes(status) && req.user.role !== 'superadmin') {
      return res.status(400).json({
        success: false,
        message: `Invalid status transition from '${currentStatus}' to '${status}'. Allowed: [${allowed.join(', ')}]`
      });
    }

    order.status = status;
    order.statusHistory.push({
      status,
      note: note || `Status updated to ${status}`,
      updatedBy: req.user.name || 'Admin'
    });

    if (trackingNumber) order.delivery.trackingNumber = trackingNumber;
    if (carrier) order.delivery.carrier = carrier;

    if (status === 'shipped') {
      order.delivery.estimatedDate = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    }
    if (status === 'delivered') {
      order.delivery.deliveredAt = Date.now();
      order.payment.status = 'paid';
      order.payment.paidAt = Date.now();

      if (order.user && order.pointsEarned > 0) {
        await User.updateOne({ _id: order.user._id }, { $inc: { points: order.pointsEarned } });
      }
    }

    try {
      await order.save();
    } catch (saveErr) {
      // Roll back claimed coupon if order failed to save
      if (claimedCouponId) {
        await Coupon.updateOne(
          { _id: claimedCouponId },
          { $inc: { usedCount: -1 }, $pop: { usedBy: 1 } }
        );
      }
      throw saveErr;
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
router.post('/:id/cancel', protect, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid order ID' });
    }

    const { reason = 'Cancelled by customer' } = req.body || {};
    const order = await Order.findById(req.params.id);

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    if (order.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Unauthorized' });
    }

    if (!['pending', 'confirmed'].includes(order.status)) {
      return res.status(400).json({
        success: false,
        message: `Order cannot be cancelled in '${order.status}' stage.`
      });
    }

    order.status = 'cancelled';
    order.cancelReason = reason;
    order.statusHistory.push({
      status: 'cancelled',
      note: reason,
      updatedBy: req.user.name
    });

    // Restore product stock
    for (const item of order.items) {
      await Product.updateOne(
        { _id: item.product, 'variants.sku': item.variant.sku },
        { $inc: { 'variants.$.stock': item.quantity, totalSold: -item.quantity } }
      );
    }

    try {
      await order.save();
    } catch (saveErr) {
      // Roll back claimed coupon if order failed to save
      if (claimedCouponId) {
        await Coupon.updateOne(
          { _id: claimedCouponId },
          { $inc: { usedCount: -1 }, $pop: { usedBy: 1 } }
        );
      }
      throw saveErr;
    }

    await AuditLog.create({
      admin: req.user._id,
      action: 'CANCEL_ORDER',
      resourceType: 'Order',
      resourceId: order._id.toString(),
      details: { reason },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    });

    res.json({ success: true, message: 'Order cancelled and stock restored', order });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
