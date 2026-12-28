const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Product = require('../models/Product');
const Coupon = require('../models/Coupon');
const { protect } = require('../middleware/auth');

// Helper to calculate cart totals
const calculateCartTotals = (items, coupon = null, pointsToRedeem = 0, userPoints = 0) => {
  let subtotal = 0;
  const processedItems = items.map((item) => {
    const product = item.product;
    const variant = product.variants.find((v) => v.sku === item.variantSku) || product.variants[0];
    const unitPrice = variant.salePrice > 0 ? variant.salePrice : variant.price;
    const itemSubtotal = unitPrice * item.quantity;
    subtotal += itemSubtotal;

    return {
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
    };
  });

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

  // Loyalty points (100 pts = ₹10)
  const actualPointsRedeemed = Math.min(pointsToRedeem, userPoints);
  const pointsDiscount = (actualPointsRedeemed / 100) * 10;

  const totalDiscount = couponDiscount + pointsDiscount;
  const grandTotal = Math.max(0, subtotal + shippingFee + taxAmount - totalDiscount);

  return {
    items: processedItems,
    pricing: {
      subtotal: Number(subtotal.toFixed(2)),
      shippingFee,
      taxAmount,
      couponDiscount: Number(couponDiscount.toFixed(2)),
      pointsRedeemed: actualPointsRedeemed,
      pointsDiscount: Number(pointsDiscount.toFixed(2)),
      discountAmount: Number(totalDiscount.toFixed(2)),
      total: Number(grandTotal.toFixed(2))
    }
  };
};

// @route   GET /api/cart
router.get('/', protect, async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).populate('cart.product');
    const validItems = user.cart.filter((item) => item.product && item.product.isActive);

    const cartData = calculateCartTotals(validItems, user.appliedCoupon, user.pointsToRedeem || 0, user.points);
    res.json({ success: true, ...cartData, coupon: user.appliedCoupon });
  } catch (err) {
    next(err);
  }
});

// @route   POST /api/cart
router.post('/', protect, async (req, res, next) => {
  try {
    const { productId, variantSku, quantity = 1 } = req.body;

    const product = await Product.findById(productId);
    if (!product || !product.isActive) {
      return res.status(404).json({ success: false, message: 'Product not found or inactive' });
    }

    const variant = product.variants.find((v) => v.sku === variantSku) || product.variants[0];
    if (!variant || variant.stock < quantity) {
      return res.status(400).json({ success: false, message: `Only ${variant ? variant.stock : 0} units available in stock` });
    }

    const user = await User.findById(req.user._id);

    const existingIndex = user.cart.findIndex(
      (item) => item.product.toString() === productId && item.variantSku === variant.sku
    );

    if (existingIndex > -1) {
      const newQty = user.cart[existingIndex].quantity + quantity;
      if (newQty > variant.stock) {
        return res.status(400).json({ success: false, message: `Cannot add more. Stock limit: ${variant.stock}` });
      }
      user.cart[existingIndex].quantity = newQty;
    } else {
      user.cart.push({ product: productId, variantSku: variant.sku, quantity });
    }

    user.cartUpdatedAt = Date.now();
    await user.save();

    const updatedUser = await User.findById(user._id).populate('cart.product');
    const cartData = calculateCartTotals(updatedUser.cart, updatedUser.appliedCoupon, updatedUser.pointsToRedeem || 0, updatedUser.points);

    res.json({ success: true, message: 'Item added to cart', ...cartData });
  } catch (err) {
    next(err);
  }
});

// @route   PUT /api/cart/:itemId
router.put('/:itemId', protect, async (req, res, next) => {
  try {
    const { quantity } = req.body;
    const user = await User.findById(req.user._id).populate('cart.product');

    const item = user.cart.id(req.params.itemId);
    if (!item) {
      return res.status(404).json({ success: false, message: 'Cart item not found' });
    }

    const variant = item.product.variants.find((v) => v.sku === item.variantSku) || item.product.variants[0];
    if (quantity > variant.stock) {
      return res.status(400).json({ success: false, message: `Stock limit reached (${variant.stock} available)` });
    }

    item.quantity = quantity;
    user.cartUpdatedAt = Date.now();
    await user.save();

    const cartData = calculateCartTotals(user.cart, user.appliedCoupon, user.pointsToRedeem || 0, user.points);
    res.json({ success: true, message: 'Quantity updated', ...cartData });
  } catch (err) {
    next(err);
  }
});

// @route   DELETE /api/cart/:itemId
router.delete('/:itemId', protect, async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);
    user.cart = user.cart.filter((item) => item._id.toString() !== req.params.itemId);
    user.cartUpdatedAt = Date.now();
    await user.save();

    const updatedUser = await User.findById(user._id).populate('cart.product');
    const cartData = calculateCartTotals(updatedUser.cart, updatedUser.appliedCoupon, updatedUser.pointsToRedeem || 0, updatedUser.points);

    res.json({ success: true, message: 'Item removed from cart', ...cartData });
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
    res.json({ success: true, message: 'Cart cleared' });
  } catch (err) {
    next(err);
  }
});

// @route   POST /api/cart/apply-coupon
router.post('/apply-coupon', protect, async (req, res, next) => {
  try {
    const { code } = req.body;
    const coupon = await Coupon.findOne({ code: code.toUpperCase(), isActive: true });

    if (!coupon || new Date(coupon.expiresAt) < new Date()) {
      return res.status(400).json({ success: false, message: 'Invalid or expired coupon code' });
    }

    if (coupon.usedCount >= coupon.usageLimit) {
      return res.status(400).json({ success: false, message: 'Coupon usage limit reached' });
    }

    const user = await User.findById(req.user._id).populate('cart.product');
    user.appliedCoupon = coupon;
    await user.save();

    const cartData = calculateCartTotals(user.cart, coupon, user.pointsToRedeem || 0, user.points);
    res.json({ success: true, message: `Coupon '${coupon.code}' applied successfully`, ...cartData });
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
    res.json({ success: true, message: 'Coupon removed', ...cartData });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
