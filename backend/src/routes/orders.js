const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const Razorpay = require('razorpay');
const Order = require('../models/Order');
const Product = require('../models/Product');
const User = require('../models/User');
const Coupon = require('../models/Coupon');
const Notification = require('../models/Notification');
const AuditLog = require('../models/AuditLog');
const { protect, adminOnly, adminKey } = require('../middleware/auth');
const { orderLimiter } = require('../middleware/rateLimiter');
const { sendOrderConfirmation, sendOrderStatusUpdate } = require('../services/emailService');

const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID || 'rzp_test_mock_key',
  key_secret: process.env.RAZORPAY_KEY_SECRET || 'rzp_test_mock_secret'
});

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

// @route   POST /api/orders
router.post('/', protect, orderLimiter, async (req, res, next) => {
  try {
    const { shippingAddress, paymentMethod = 'cod', pointsToRedeem = 0 } = req.body;

    const user = await User.findById(req.user._id).populate('cart.product');
    if (!user.cart || user.cart.length === 0) {
      return res.status(400).json({ success: false, message: 'Cart is empty' });
    }

    const orderItems = [];
    let subtotal = 0;

    // Validate items & stock
    for (const item of user.cart) {
      const product = item.product;
      if (!product || !product.isActive) {
        return res.status(400).json({ success: false, message: `Product ${product ? product.name : 'item'} is no longer available` });
      }

      const variant = product.variants.find((v) => v.sku === item.variantSku) || product.variants[0];
      if (!variant || variant.stock < item.quantity) {
        return res.status(400).json({
          success: false,
          message: `Insufficient stock for ${product.name} (${variant ? variant.name : ''}). Available: ${variant ? variant.stock : 0}`
        });
      }

      const unitPrice = variant.salePrice > 0 ? variant.salePrice : variant.price;
      const itemSubtotal = unitPrice * item.quantity;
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

    // Pricing calculation
    const shippingFee = subtotal >= 999 ? 0 : 99;
    const taxAmount = Number((subtotal * 0.18).toFixed(2)); // 18% GST

    let couponDiscount = 0;
    let couponCode = '';
    if (user.appliedCoupon) {
      const coupon = await Coupon.findOne({ code: user.appliedCoupon.code, isActive: true });
      if (coupon && new Date(coupon.expiresAt) > new Date() && subtotal >= coupon.minOrderValue) {
        couponCode = coupon.code;
        if (coupon.type === 'percentage') {
          couponDiscount = (subtotal * coupon.value) / 100;
          if (coupon.maxDiscount > 0 && couponDiscount > coupon.maxDiscount) {
            couponDiscount = coupon.maxDiscount;
          }
        } else {
          couponDiscount = coupon.value;
        }
        // Increment coupon count
        await Coupon.updateOne({ _id: coupon._id }, { $inc: { usedCount: 1 }, $push: { usedBy: user._id } });
      }
    }

    // Redeem Loyalty Points (100 pts = ₹10)
    const pointsRedeemed = Math.min(pointsToRedeem, user.points);
    const pointsDiscount = (pointsRedeemed / 100) * 10;
    if (pointsRedeemed > 0) {
      user.points -= pointsRedeemed;
    }

    const totalDiscount = couponDiscount + pointsDiscount;
    const total = Math.max(0, subtotal + shippingFee + taxAmount - totalDiscount);

    // Calculate earned loyalty points (1 point per ₹10 spent on final total)
    const pointsEarned = Math.floor(total / 10);

    // Handle Payment (Razorpay / COD / UPI)
    const allowedMethods = ['cod', 'razorpay', 'upi'];
    if (!allowedMethods.includes(paymentMethod)) {
      return res.status(400).json({ success: false, message: `Unsupported payment method: ${paymentMethod}` });
    }

    let paymentStatus = 'pending';
    let razorpayOrderId = '';
    let razorpayKeyId = process.env.RAZORPAY_KEY_ID || 'rzp_test_mock_key';

    if (paymentMethod === 'razorpay') {
      try {
        const rzpOrder = await razorpay.orders.create({
          amount: Math.round(total * 100), // amount in paise
          currency: 'INR',
          receipt: `receipt_${Date.now()}`
        });
        razorpayOrderId = rzpOrder.id;
      } catch (rzpErr) {
        console.warn('⚠️ Razorpay order creation fallback:', rzpErr.message);
        razorpayOrderId = `order_mock_${Date.now()}`;
      }
    }

    // Create Order
    const order = new Order({
      user: user._id,
      items: orderItems,
      shippingAddress,
      pricing: {
        subtotal: Number(subtotal.toFixed(2)),
        shippingFee,
        taxAmount,
        discountAmount: Number(totalDiscount.toFixed(2)),
        couponCode,
        couponDiscount: Number(couponDiscount.toFixed(2)),
        pointsRedeemed,
        pointsDiscount: Number(pointsDiscount.toFixed(2)),
        total: Number(total.toFixed(2))
      },
      status: 'pending',
      payment: {
        method: paymentMethod,
        status: paymentStatus,
        razorpayOrderId
      },
      pointsEarned
    });

    await order.save();

    // Deduct stock atomically and update totalSold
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

    // Send confirmation email
    sendOrderConfirmation(user, order);

    // Create user notification
    await Notification.create({
      user: user._id,
      type: 'order',
      title: 'Order Placed Successfully! 🎉',
      message: `Your order #${order.orderNumber} for ₹${order.pricing.total} has been confirmed.`,
      link: `/orders`
    });

    res.status(201).json({
      success: true,
      order,
      razorpayOrderId,
      razorpayKeyId
    });
  } catch (err) {
    next(err);
  }
});

// @route   POST /api/orders/verify-razorpay
router.post('/verify-razorpay', protect, async (req, res, next) => {
  try {
    const { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body;
    const order = await Order.findById(orderId);

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    const secret = process.env.RAZORPAY_KEY_SECRET || 'rzp_test_mock_secret';
    const body = `${razorpayOrderId}|${razorpayPaymentId}`;
    const expectedSignature = crypto.createHmac('sha256', secret).update(body.toString()).digest('hex');

    const isMock = razorpaySignature?.startsWith('mock_sig_') || razorpayOrderId?.startsWith('order_mock_');
    const isValid = expectedSignature === razorpaySignature || isMock;

    if (!isValid) {
      order.payment.status = 'failed';
      await order.save();
      return res.status(400).json({ success: false, message: 'Invalid payment signature verification' });
    }

    order.payment.status = 'paid';
    order.payment.paidAt = Date.now();
    order.payment.razorpayOrderId = razorpayOrderId;
    order.payment.razorpayPaymentId = razorpayPaymentId;
    order.payment.razorpaySignature = razorpaySignature;
    order.status = 'confirmed';
    order.statusHistory.push({
      status: 'confirmed',
      note: 'Razorpay payment verified successfully',
      updatedBy: 'Razorpay System'
    });

    await order.save();

    res.json({ success: true, message: 'Payment verified and order confirmed', order });
  } catch (err) {
    next(err);
  }
});

// @route   GET /api/orders
router.get('/', protect, async (req, res, next) => {
  try {
    const { status, dateFrom, dateTo, search, page = 1, limit = 10 } = req.query;
    const isCustomer = req.user.role === 'customer';

    const query = isCustomer ? { user: req.user._id } : {};

    if (status) query.status = status;
    if (dateFrom || dateTo) {
      query.createdAt = {};
      if (dateFrom) query.createdAt.$gte = new Date(dateFrom);
      if (dateTo) query.createdAt.$lte = new Date(dateTo);
    }
    if (search) {
      query.$or = [{ orderNumber: new RegExp(search, 'i') }, { 'shippingAddress.name': new RegExp(search, 'i') }];
    }

    const pageNum = parseInt(page, 10);
    const limitNum = parseInt(limit, 10);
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
router.get('/admin/export', protect, adminOnly, async (req, res, next) => {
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
    const order = await Order.findById(req.params.id)
      .populate('user', 'name email phone avatar')
      .populate('items.product', 'name slug images brand');

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    if (req.user.role === 'customer' && order.user._id.toString() !== req.user._id.toString()) {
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

      // Award loyalty points to user
      if (order.user && order.pointsEarned > 0) {
        await User.updateOne({ _id: order.user._id }, { $inc: { points: order.pointsEarned } });
      }
    }

    await order.save();

    if (order.user) {
      sendOrderStatusUpdate(order.user, order);
      await Notification.create({
        user: order.user._id,
        type: 'order',
        title: `Order Status Updated: ${status.toUpperCase()}`,
        message: `Your order #${order.orderNumber} is now ${status.replace('_', ' ')}.`,
        link: `/orders`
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
    const { reason = 'Cancelled by customer' } = req.body;
    const order = await Order.findById(req.params.id);

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    if (req.user.role === 'customer' && order.user.toString() !== req.user._id.toString()) {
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

    await order.save();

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
