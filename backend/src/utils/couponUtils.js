const computeCouponDiscount = (coupon, subtotal) => {
  if (!coupon || !subtotal || subtotal <= 0) return 0;

  let discount = 0;
  if (coupon.type === 'percentage') {
    discount = (subtotal * coupon.value) / 100;
    if (coupon.maxDiscount > 0 && discount > coupon.maxDiscount) {
      discount = coupon.maxDiscount;
    }
  } else {
    discount = coupon.value;
  }

  // Never discount more than the subtotal itself
  discount = Math.min(discount, subtotal);
  return Number(Math.max(0, discount).toFixed(2));
};

const countUserCouponUses = (coupon, userId) => {
  if (!coupon || !Array.isArray(coupon.usedBy) || !userId) return 0;
  const uid = userId.toString();
  return coupon.usedBy.filter((id) => id.toString() === uid).length;
};

const checkCouponEligibility = (coupon, subtotal, userId = null) => {
  if (!coupon || !coupon.isActive) {
    return 'Coupon is inactive or not found';
  }
  if (new Date(coupon.expiresAt) <= new Date()) {
    return 'Coupon has expired';
  }
  if (coupon.usedCount >= coupon.usageLimit) {
    return 'Coupon usage limit reached';
  }
  if (userId) {
    const perUserLimit = coupon.perUserLimit || 1;
    if (countUserCouponUses(coupon, userId) >= perUserLimit) {
      return 'You have already reached the usage limit for this coupon';
    }
  }
  if (subtotal < (coupon.minOrderValue || 0)) {
    return `Minimum order value of ₹${coupon.minOrderValue} required for coupon '${coupon.code}'`;
  }
  return null;
};

module.exports = {
  computeCouponDiscount,
  countUserCouponUses,
  checkCouponEligibility
};
