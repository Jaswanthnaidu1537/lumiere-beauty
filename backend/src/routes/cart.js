const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const User = require('../models/User');
const Product = require('../models/Product');
const Coupon = require('../models/Coupon');
const { protect } = require('../middleware/auth');

const parsePositiveInt = (val) => {
  if (val === undefined || val === null || val === '' || typeof val === 'boolean') return null;
  const num = Number(val);
  if (!Number.isInteger(num) || num < 1) return null;
  return num;
};

// Always calculate cart totals strictly on the server from current DB prices
const calculateCartTotals = (items, coupon = null, pointsToRedeem = 0, userPoints = 0) => {
  let subtotal = 0;
  const processedItems = [];

  for (const item of items) {
    const product = item.product;
    if (!product || !product.isActive) continue;

    const variant = product.variants.find((v) => v.sku === item.variantSku && v.isActive !== false);
    if (!variant) continue;

    const unitPrice = variant.salePrice > 0 ? variant.salePrice : variant.price;
    const itemSubtotal = Number((unitPrice * item.quantity).toFixed(2));
    subtotal += itemSubtotal;

    processedItems.push({
      _id: item._id,
      product: {
        _id: product._id,
        name: product.name,
        slug: product.slug,
        brand: product.brand,
        images: product.images
      },
      variant: {
        sku: variant.sku,
        name: variant.name,
        price: variant.price,
        salePrice: variant.salePrice,
        stock: variant.stock
      },
      quantity: item.quantity,
      unitPrice,
      subtotal: itemSubtotal
    });
  }

  subtotal = Number(subtotal.toFixed(2));
  const shippingFee = subtotal >= 999 || subtotal === 0 ? 0 : 99;
  const taxAmount = Number((subtotal * 0.18).toFixed(2)); // 18% GST

  let couponDiscount = 0;
  if (coupon && coupon.isActive && new Date(coupon.expiresAt) > new Date()) {
    if (subtotal >= coupon.minOrderValue) {
      if (coupon.type === 'percentage') {
        couponDiscount = (subtotal * coupon.value) / 100;
        if (coupon.maxDiscount > 0 && couponDiscount > coupon.maxDiscount) {
          couponDiscount = coupon.maxDiscount;
        }
      } else {
        couponDiscount = coupon.value;
      }
    }
  }
  couponDiscount = Number(couponDiscount.toFixed(2));

  // Loyalty points (100 pts = ₹10)
  const safePointsToRedeem = Number.isInteger(pointsToRedeem) && pointsToRedeem > 0 ? pointsToRedeem : 0;
  const actualPointsRedeemed = Math.min(safePointsToRedeem, Math.max(0, userPoints || 0));
  const pointsDiscount = Number(((actualPointsRedeemed / 100) * 10).toFixed(2));

  const totalDiscount = Number((couponDiscount + pointsDiscount).toFixed(2));
  const grandTotal = Number(Math.max(0, subtotal + shippingFee + taxAmount - totalDiscount).toFixed(2));

  return {
    items: processedItems,
    pricing: {
      subtotal,
      shippingFee,
      taxAmount,
      couponDiscount,
      pointsRedeemed: actualPointsRedeemed,
      pointsDiscount,
      discountAmount: totalDiscount,
      total: grandTotal
    }
  };
};

// @route   GET /api/cart
router.get('/', protect, async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).populate('cart.product');
    const cartData = calculateCartTotals(user.cart, user.appliedCoupon, user.pointsToRedeem || 0, user.points);
    res.json({ success: true, ...cartData, coupon: user.appliedCoupon || null });
  } catch (err) {
    next(err);
  }
});

// @route   POST /api/cart
router.post('/', protect, async (req, res, next) => {
  try {
    const { productId, variantSku, quantity = 1 } = req.body || {};

    if (!productId || !mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({ success: false, message: 'Valid productId is required' });
    }

    const qty = parsePositiveInt(quantity);
    if (!qty) {
      return res.status(400).json({ success: false, message: 'Quantity must be a positive whole number' });
    }

    const product = await Product.findById(productId);
    if (!product || !product.isActive) {
      return res.status(404).json({ success: false, message: 'Product not found or inactive' });
    }

    const variant = variantSku
      ? product.variants.find((v) => v.sku === variantSku && v.isActive !== false)
      : product.variants.find((v) => v.isActive !== false);

    if (!variant) {
      return res.status(400).json({ success: false, message: 'Selected product variant is unavailable' });
    }

    if (variant.stock < qty) {
      return res.status(400).json({
        success: false,
        message: `Only ${variant.stock} units available in stock`
      });
    }

    const user = await User.findById(req.user._id);

    const existingIndex = user.cart.findIndex(
      (item) => item.product.toString() === productId && item.variantSku === variant.sku
    );

    if (existingIndex > -1) {
      const newQty = user.cart[existingIndex].quantity + qty;
      if (newQty > variant.stock) {
        return res.status(400).json({
          success: false,
          message: `Cannot add more. Only ${variant.stock} units available in stock`
        });
      }
      user.cart[existingIndex].quantity = newQty;
    } else {
      user.cart.push({ product: productId, variantSku: variant.sku, quantity: qty });
    }

    user.cartUpdatedAt = Date.now();
    await user.save();

    const updatedUser = await User.findById(user._id).populate('cart.product');
    const cartData = calculateCartTotals(
      updatedUser.cart,
      updatedUser.appliedCoupon,
      updatedUser.pointsToRedeem || 0,
      updatedUser.points
    );

    res.json({ success: true, message: 'Item added to cart', ...cartData, coupon: updatedUser.appliedCoupon || null });
  } catch (err) {
    next(err);
  }
});

// @route   PUT /api/cart/:itemId
router.put('/:itemId', protect, async (req, res, next) => {
  try {
    const qty = parsePositiveInt(req.body?.quantity);
    if (!qty) {
      return res.status(400).json({ success: false, message: 'Quantity must be a positive whole number' });
    }

    const user = await User.findById(req.user._id).populate('cart.product');
    const item = user.cart.id(req.params.itemId);
    if (!item) {
      return res.status(404).json({ success: false, message: 'Cart item not found' });
    }

    if (!item.product || !item.product.isActive) {
      return res.status(400).json({ success: false, message: 'This product is no longer available' });
    }

    const variant = item.product.variants.find((v) => v.sku === item.variantSku && v.isActive !== false);
    if (!variant) {
      return res.status(400).json({ success: false, message: 'This product variant is no longer available' });
    }

    if (qty > variant.stock) {
      return res.status(400).json({
        success: false,
        message: `Stock limit reached (${variant.stock} available)`
      });
    }

    item.quantity = qty;
    user.cartUpdatedAt = Date.now();
    await user.save();

    const cartData = calculateCartTotals(user.cart, user.appliedCoupon, user.pointsToRedeem || 0, user.points);
    res.json({ success: true, message: 'Quantity updated', ...cartData, coupon: user.appliedCoupon || null });
  } catch (err) {
    next(err);
  }
});

// @route   DELETE /api/cart/:itemId
router.delete('/:itemId', protect, async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);
    const beforeLen = user.cart.length;
    user.cart = user.cart.filter((item) => item._id.toString() !== req.params.itemId);

    if (user.cart.length === beforeLen) {
      return res.status(404).json({ success: false, message: 'Cart item not found' });
    }

    user.cartUpdatedAt = Date.now();
    await user.save();

    const updatedUser = await User.findById(user._id).populate('cart.product');
    const cartData = calculateCartTotals(
      updatedUser.cart,
      updatedUser.appliedCoupon,
      updatedUser.pointsToRedeem || 0,
      updatedUser.points
    );

    res.json({ success: true, message: 'Item removed from cart', ...cartData, coupon: updatedUser.appliedCoupon || null });
  } catch (err) {
    next(err);
  }
});

// @route   DELETE /api/cart
router.delete('/', protect, async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);
    user.cart = [];
    user.appliedCoupon = undefined;
    user.pointsToRedeem = 0;
    await user.save();
    res.json({
      success: true,
      message: 'Cart cleared',
      items: [],
      coupon: null,
      pricing: {
        subtotal: 0,
        shippingFee: 0,
        taxAmount: 0,
        couponDiscount: 0,
        pointsRedeemed: 0,
        pointsDiscount: 0,
        discountAmount: 0,
        total: 0
      }
    });
  } catch (err) {
    next(err);
  }
});

// @route   POST /api/cart/apply-coupon
router.post('/apply-coupon', protect, async (req, res, next) => {
  try {
    const code = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
    if (!code) {
      return res.status(400).json({ success: false, message: 'Coupon code is required' });
    }

    const coupon = await Coupon.findOne({ code, isActive: true });
    if (!coupon || new Date(coupon.expiresAt) < new Date()) {
      return res.status(400).json({ success: false, message: 'Invalid or expired coupon code' });
    }

    if (coupon.usedCount >= coupon.usageLimit) {
      return res.status(400).json({ success: false, message: 'Coupon usage limit reached' });
    }

    const user = await User.findById(req.user._id).populate('cart.product');
    const preview = calculateCartTotals(user.cart, null, user.pointsToRedeem || 0, user.points);
    if (preview.pricing.subtotal < coupon.minOrderValue) {
      return res.status(400).json({
        success: false,
        message: `Minimum order value of ₹${coupon.minOrderValue} required for coupon '${coupon.code}'`
      });
    }

    user.appliedCoupon = {
      _id: coupon._id,
      code: coupon.code,
      description: coupon.description,
      type: coupon.type,
      value: coupon.value,
      minOrderValue: coupon.minOrderValue,
      maxDiscount: coupon.maxDiscount,
      isActive: coupon.isActive,
      expiresAt: coupon.expiresAt
    };
    await user.save();

    const cartData = calculateCartTotals(user.cart, user.appliedCoupon, user.pointsToRedeem || 0, user.points);
    res.json({
      success: true,
      message: `Coupon '${coupon.code}' applied successfully`,
      ...cartData,
      coupon: user.appliedCoupon
    });
  } catch (err) {
    next(err);
  }
});

// @route   DELETE /api/cart/coupon
router.delete('/coupon', protect, async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).populate('cart.product');
    user.appliedCoupon = undefined;
    await user.save();

    const cartData = calculateCartTotals(user.cart, null, user.pointsToRedeem || 0, user.points);
    res.json({ success: true, message: 'Coupon removed', ...cartData, coupon: null });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
