const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Coupon = require('../models/Coupon');
const User = require('../models/User');
const { protect, adminOnly, adminKey } = require('../middleware/auth');
const {
  computeCouponDiscount,
  countUserCouponUses,
  checkCouponEligibility
} = require('../utils/couponUtils');

const validateCouponPayload = (body, { isUpdate = false } = {}) => {
  const allowed = {};

  if (!isUpdate || body.code !== undefined) {
    const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
    if (!code || code.length < 2 || code.length > 32) {
      return { error: 'Coupon code must be between 2 and 32 characters' };
    }
    if (!/^[A-Z0-9_-]+$/.test(code)) {
      return { error: 'Coupon code may only contain letters, numbers, hyphens, and underscores' };
    }
    allowed.code = code;
  }

  if (body.description !== undefined) {
    allowed.description = String(body.description).trim();
  }

  if (!isUpdate || body.type !== undefined) {
    if (!['percentage', 'fixed'].includes(body.type)) {
      return { error: "Coupon type must be 'percentage' or 'fixed'" };
    }
    allowed.type = body.type;
  }

  if (!isUpdate || body.value !== undefined) {
    const val = Number(body.value);
    if (!Number.isFinite(val) || val <= 0) {
      return { error: 'Coupon value must be a positive number' };
    }
    if ((allowed.type || body.type) === 'percentage' && val > 100) {
      return { error: 'Percentage coupon value cannot exceed 100' };
    }
    allowed.value = val;
  }

  if (body.minOrderValue !== undefined) {
    const min = Number(body.minOrderValue);
    if (!Number.isFinite(min) || min < 0) {
      return { error: 'minOrderValue must be a non-negative number' };
    }
    allowed.minOrderValue = min;
  }

  if (body.maxDiscount !== undefined) {
    const max = Number(body.maxDiscount);
    if (!Number.isFinite(max) || max < 0) {
      return { error: 'maxDiscount must be a non-negative number' };
    }
    allowed.maxDiscount = max;
  }

  if (body.usageLimit !== undefined) {
    const limit = Number(body.usageLimit);
    if (!Number.isInteger(limit) || limit < 1) {
      return { error: 'usageLimit must be a whole number of at least 1' };
    }
    allowed.usageLimit = limit;
  }

  if (body.perUserLimit !== undefined) {
    const perUser = Number(body.perUserLimit);
    if (!Number.isInteger(perUser) || perUser < 1) {
      return { error: 'perUserLimit must be a whole number of at least 1' };
    }
    allowed.perUserLimit = perUser;
  }

  if (!isUpdate || body.expiresAt !== undefined) {
    const exp = new Date(body.expiresAt);
    if (Number.isNaN(exp.getTime())) {
      return { error: 'Valid expiry date (expiresAt) is required' };
    }
    if (!isUpdate && exp <= new Date()) {
      return { error: 'Expiry date must be in the future' };
    }
    allowed.expiresAt = exp;
  }

  if (body.isPublic !== undefined) {
    allowed.isPublic = Boolean(body.isPublic);
  }

  if (body.isActive !== undefined) {
    allowed.isActive = Boolean(body.isActive);
  }

  return { data: allowed };
};

// @route   GET /api/coupons/public
// Public coupons available to apply at checkout (never leaks other users' IDs)
router.get('/public', async (req, res, next) => {
  try {
    const now = new Date();
    const coupons = await Coupon.find({
      isActive: true,
      isPublic: true,
      expiresAt: { $gt: now },
      $expr: { $lt: ['$usedCount', '$usageLimit'] }
    })
      .select('code description type value minOrderValue maxDiscount usageLimit perUserLimit usedCount expiresAt')
      .sort({ createdAt: -1 });

    res.json({ success: true, coupons });
  } catch (err) {
    next(err);
  }
});

// @route   GET /api/coupons (Admin only)
router.get('/', protect, adminOnly, adminKey, async (req, res, next) => {
  try {
    const coupons = await Coupon.find().select('-usedBy').sort({ createdAt: -1 });
    res.json({ success: true, coupons });
  } catch (err) {
    next(err);
  }
});

// @route   POST /api/coupons (Admin only)
router.post('/', protect, adminOnly, adminKey, async (req, res, next) => {
  try {
    const { error, data } = validateCouponPayload(req.body || {}, { isUpdate: false });
    if (error) {
      return res.status(400).json({ success: false, message: error });
    }

    const coupon = await Coupon.create(data);
    res.status(201).json({ success: true, coupon });
  } catch (err) {
    next(err);
  }
});

// @route   PUT /api/coupons/:id (Admin only — edit or enable/disable)
router.put('/:id', protect, adminOnly, adminKey, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid coupon ID' });
    }

    const existing = await Coupon.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Coupon not found' });
    }

    const { error, data } = validateCouponPayload(
      { ...req.body, type: req.body?.type ?? existing.type },
      { isUpdate: true }
    );
    if (error) {
      return res.status(400).json({ success: false, message: error });
    }

    if (data.type === 'percentage' && (data.value ?? existing.value) > 100) {
      return res.status(400).json({ success: false, message: 'Percentage coupon value cannot exceed 100' });
    }

    const coupon = await Coupon.findByIdAndUpdate(req.params.id, data, {
      returnDocument: 'after',
      runValidators: true
    }).select('-usedBy');

    res.json({ success: true, coupon });
  } catch (err) {
    next(err);
  }
});

// @route   DELETE /api/coupons/:id (Admin only)
router.delete('/:id', protect, adminOnly, adminKey, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid coupon ID' });
    }

    const deleted = await Coupon.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Coupon not found' });
    }

    res.json({ success: true, message: 'Coupon deleted successfully' });
  } catch (err) {
    next(err);
  }
});

// @route   POST /api/coupons/validate
// Calculates discount on the server (uses the caller's real cart subtotal when they have items,
// or accepts numeric cartAmount >= 0 for quick preview).
router.post('/validate', protect, async (req, res, next) => {
  try {
    const code = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
    if (!code) {
      return res.status(400).json({ success: false, message: 'Coupon code is required' });
    }

    const coupon = await Coupon.findOne({ code, isActive: true });
    if (!coupon) {
      return res.status(404).json({ success: false, message: 'Coupon code not found' });
    }

    const user = await User.findById(req.user._id).populate('cart.product');
    let serverSubtotal = 0;
    if (user?.cart?.length > 0) {
      for (const item of user.cart) {
        if (!item.product || !item.product.isActive) continue;
        const variant = item.product.variants.find((v) => v.sku === item.variantSku && v.isActive !== false);
        if (!variant) continue;
        const unitPrice = variant.salePrice > 0 ? variant.salePrice : variant.price;
        serverSubtotal += unitPrice * item.quantity;
      }
      serverSubtotal = Number(serverSubtotal.toFixed(2));
    } else if (req.body?.cartAmount !== undefined) {
      const parsed = Number(req.body.cartAmount);
      if (!Number.isFinite(parsed) || parsed < 0) {
        return res.status(400).json({ success: false, message: 'cartAmount must be a non-negative number' });
      }
      serverSubtotal = parsed;
    }

    const eligibilityError = checkCouponEligibility(coupon, serverSubtotal, req.user._id);
    if (eligibilityError) {
      return res.status(400).json({ success: false, message: eligibilityError });
    }

    const discountAmount = computeCouponDiscount(coupon, serverSubtotal);

    res.json({
      success: true,
      coupon: {
        code: coupon.code,
        type: coupon.type,
        value: coupon.value,
        maxDiscount: coupon.maxDiscount,
        minOrderValue: coupon.minOrderValue,
        perUserLimit: coupon.perUserLimit,
        usedByYou: countUserCouponUses(coupon, req.user._id),
        discountAmount
      }
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
