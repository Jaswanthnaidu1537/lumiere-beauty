const mongoose = require('mongoose');

const orderItemSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  variant: {
    sku: String,
    name: String,
    price: Number,
    salePrice: Number
  },
  productName: { type: String, required: true },
  productImage: { type: String, default: '' },
  quantity: { type: Number, required: true, min: 1 },
  unitPrice: { type: Number, required: true },
  subtotal: { type: Number, required: true }
});

const statusHistorySchema = new mongoose.Schema({
  status: {
    type: String,
    enum: ['pending', 'confirmed', 'processing', 'shipped', 'out_for_delivery', 'delivered', 'cancelled', 'refunded'],
    required: true
  },
  note: { type: String, default: '' },
  updatedBy: { type: String, default: 'System' },
  timestamp: { type: Date, default: Date.now }
});

const orderSchema = new mongoose.Schema(
  {
    orderNumber: { type: String, unique: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    items: [orderItemSchema],
    shippingAddress: {
      name: { type: String, required: true },
      phone: { type: String, required: true },
      street: { type: String, required: true },
      city: { type: String, required: true },
      state: { type: String, required: true },
      pincode: { type: String, required: true }
    },
    pricing: {
      subtotal: { type: Number, required: true },
      shippingFee: { type: Number, default: 0 },
      taxAmount: { type: Number, default: 0 },
      discountAmount: { type: Number, default: 0 },
      couponCode: { type: String, default: '' },
      couponDiscount: { type: Number, default: 0 },
      pointsRedeemed: { type: Number, default: 0 },
      pointsDiscount: { type: Number, default: 0 },
      total: { type: Number, required: true }
    },
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'processing', 'shipped', 'out_for_delivery', 'delivered', 'cancelled', 'refunded'],
      default: 'pending'
    },
    statusHistory: [statusHistorySchema],
    payment: {
      method: { type: String, enum: ['cod', 'razorpay', 'upi', 'mock'], default: 'cod' },
      status: { type: String, enum: ['pending', 'paid', 'failed', 'refunded'], default: 'pending' },
      mockPaymentId: { type: String, default: '' },
      failureReason: { type: String, default: '' },
      isDemo: { type: Boolean, default: false },
      razorpayOrderId: { type: String, default: '' },
      razorpayPaymentId: { type: String, default: '' },
      razorpaySignature: { type: String, default: '' },
      paidAt: { type: Date }
    },
    delivery: {
      trackingNumber: { type: String, default: '' },
      carrier: { type: String, default: 'Lumière Express' },
      estimatedDate: { type: Date },
      deliveredAt: { type: Date }
    },
    notes: { type: String, default: '' },
    cancelReason: { type: String, default: '' },
    refundStatus: { type: String, default: 'none' },
    pointsEarned: { type: Number, default: 0 },
    stockReserved: { type: Boolean, default: false },
    stockReleased: { type: Boolean, default: false },
    stockReleasedAt: { type: Date, default: null },
    reservationExpiresAt: { type: Date, default: null }
  },
  { timestamps: true }
);

orderSchema.index({ user: 1, status: 1, createdAt: -1 });
orderSchema.index({ status: 1, 'payment.status': 1, reservationExpiresAt: 1 });

orderSchema.pre('save', function () {
  if (!this.orderNumber) {
    const randomCode = Math.floor(10000 + Math.random() * 90000);
    this.orderNumber = `LB-2025-${randomCode}`;
  }
  if (this.isNew && this.statusHistory.length === 0) {
    this.statusHistory.push({
      status: this.status,
      note: 'Order placed successfully',
      updatedBy: 'Customer'
    });
  }
});

module.exports = mongoose.model('Order', orderSchema);
