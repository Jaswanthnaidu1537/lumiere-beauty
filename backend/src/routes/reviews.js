const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Review = require('../models/Review');
const Product = require('../models/Product');
const Order = require('../models/Order');
const { protect, adminOnly, adminKey } = require('../middleware/auth');

const recalculateProductRating = async (productId) => {
  const stats = await Review.aggregate([
    { $match: { product: productId, isApproved: true } },
    { $group: { _id: '$product', avgRating: { $avg: '$rating' }, count: { $sum: 1 } } }
  ]);

  await Product.findByIdAndUpdate(productId, {
    averageRating: stats[0] ? Number(stats[0].avgRating.toFixed(1)) : 0,
    reviewCount: stats[0] ? stats[0].count : 0
  });
};

// @route   GET /api/reviews/product/:productId
router.get('/product/:productId', async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.productId)) {
      return res.status(400).json({ success: false, message: 'Invalid product ID' });
    }

    const { page = 1, limit = 10 } = req.query;
    const pageNum = Math.max(parseInt(page, 10) || 1, 1);
    const limitNum = Math.min(Math.max(parseInt(limit, 10) || 10, 1), 50);

    const [reviews, total] = await Promise.all([
      Review.find({ product: req.params.productId, isApproved: true })
        .populate('user', 'name avatar')
        .sort({ createdAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum),
      Review.countDocuments({ product: req.params.productId, isApproved: true })
    ]);

    res.json({
      success: true,
      reviews,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitNum)
    });
  } catch (err) {
    next(err);
  }
});

// @route   POST /api/reviews/product/:productId
router.post('/product/:productId', protect, async (req, res, next) => {
  try {
    const productId = req.params.productId;
    if (!mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({ success: false, message: 'Invalid product ID' });
    }

    const product = await Product.findOne({ _id: productId, isActive: true });
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    const ratingNum = Number(req.body?.rating);
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';

    if (!Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) {
      return res.status(400).json({ success: false, message: 'Rating must be a whole number from 1 to 5' });
    }
    if (!title || title.length > 120) {
      return res.status(400).json({ success: false, message: 'Title is required (max 120 characters)' });
    }
    if (!body || body.length > 2000) {
      return res.status(400).json({ success: false, message: 'Review body is required (max 2000 characters)' });
    }

    const userId = req.user._id;

    // Check existing review
    const existing = await Review.findOne({ product: productId, user: userId });
    if (existing) {
      return res.status(400).json({ success: false, message: 'You have already submitted a review for this product.' });
    }

    // Verify purchase
    const verifiedOrder = await Order.findOne({
      user: userId,
      status: 'delivered',
      'items.product': productId
    });

    const review = await Review.create({
      product: product._id,
      user: userId,
      rating: ratingNum,
      title,
      body,
      images: [],
      isVerifiedPurchase: !!verifiedOrder,
      isApproved: true
    });

    await recalculateProductRating(product._id);

    res.status(201).json({
      success: true,
      message: 'Review submitted successfully!',
      review
    });
  } catch (err) {
    next(err);
  }
});

// @route   PUT /api/reviews/:id/helpful
router.put('/:id/helpful', protect, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid review ID' });
    }

    const review = await Review.findById(req.params.id);
    if (!review) {
      return res.status(404).json({ success: false, message: 'Review not found' });
    }

    const userId = req.user._id.toString();
    const index = review.helpfulVotes.findIndex((id) => id.toString() === userId);

    if (index > -1) {
      review.helpfulVotes.splice(index, 1);
    } else {
      review.helpfulVotes.push(userId);
    }

    await review.save();
    res.json({ success: true, helpfulVotesCount: review.helpfulVotes.length });
  } catch (err) {
    next(err);
  }
});

// @route   PUT /api/reviews/:id/approve
router.put('/:id/approve', protect, adminOnly, adminKey, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid review ID' });
    }

    const review = await Review.findById(req.params.id);
    if (!review) {
      return res.status(404).json({ success: false, message: 'Review not found' });
    }

    review.isApproved = true;
    await review.save();
    await recalculateProductRating(review.product);

    res.json({ success: true, message: 'Review approved', review });
  } catch (err) {
    next(err);
  }
});

// @route   DELETE /api/reviews/:id
router.delete('/:id', protect, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid review ID' });
    }

    const review = await Review.findById(req.params.id);
    if (!review) {
      return res.status(404).json({ success: false, message: 'Review not found' });
    }

    if (req.user.role === 'customer' && review.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Unauthorized' });
    }

    const productId = review.product;
    await review.deleteOne();
    await recalculateProductRating(productId);

    res.json({ success: true, message: 'Review deleted' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
