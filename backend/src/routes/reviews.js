const express = require('express');
const router = express.Router();
const Review = require('../models/Review');
const Product = require('../models/Product');
const Order = require('../models/Order');
const { protect, adminOnly, adminKey } = require('../middleware/auth');

// @route   GET /api/reviews/product/:productId
router.get('/product/:productId', async (req, res, next) => {
  try {
    const { page = 1, limit = 10 } = req.query;
    const pageNum = parseInt(page, 10);
    const limitNum = parseInt(limit, 10);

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
    const { rating, title, body, images = [] } = req.body;
    const productId = req.params.productId;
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
      product: productId,
      user: userId,
      rating: Number(rating),
      title,
      body,
      images,
      isVerifiedPurchase: !!verifiedOrder,
      isApproved: true // Auto-approve for smooth demo experience
    });

    // Recalculate product rating
    const stats = await Review.aggregate([
      { $match: { product: product._id || review.product, isApproved: true } },
      { $group: { _id: '$product', avgRating: { $avg: '$rating' }, count: { $sum: 1 } } }
    ]);

    if (stats.length > 0) {
      await Product.findByIdAndUpdate(productId, {
        averageRating: Number(stats[0].avgRating.toFixed(1)),
        reviewCount: stats[0].count
      });
    }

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
    const review = await Review.findById(req.params.id);
    if (!review) {
      return res.status(404).json({ success: false, message: 'Review not found' });
    }

    review.isApproved = true;
    await review.save();

    // Recalculate rating
    const stats = await Review.aggregate([
      { $match: { product: review.product, isApproved: true } },
      { $group: { _id: '$product', avgRating: { $avg: '$rating' }, count: { $sum: 1 } } }
    ]);

    if (stats.length > 0) {
      await Product.findByIdAndUpdate(review.product, {
        averageRating: Number(stats[0].avgRating.toFixed(1)),
        reviewCount: stats[0].count
      });
    }

    res.json({ success: true, message: 'Review approved', review });
  } catch (err) {
    next(err);
  }
});

// @route   DELETE /api/reviews/:id
router.delete('/:id', protect, async (req, res, next) => {
  try {
    const review = await Review.findById(req.params.id);
    if (!review) {
      return res.status(404).json({ success: false, message: 'Review not found' });
    }

    if (req.user.role === 'customer' && review.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Unauthorized' });
    }

    const productId = review.product;
    await review.remove();

    // Recalculate rating
    const stats = await Review.aggregate([
      { $match: { product: productId, isApproved: true } },
      { $group: { _id: '$product', avgRating: { $avg: '$rating' }, count: { $sum: 1 } } }
    ]);

    await Product.findByIdAndUpdate(productId, {
      averageRating: stats[0] ? Number(stats[0].avgRating.toFixed(1)) : 0,
      reviewCount: stats[0] ? stats[0].count : 0
    });

    res.json({ success: true, message: 'Review deleted' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
