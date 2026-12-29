const express = require('express');
const router = express.Router();
const Product = require('../models/Product');
const User = require('../models/User');
const jwt = require('jsonwebtoken');

// @route   POST /api/quiz/results
router.post('/results', async (req, res, next) => {
  try {
    const skinType = typeof req.body?.skinType === 'string' ? req.body.skinType.trim() : '';
    const concerns = Array.isArray(req.body?.concerns)
      ? req.body.concerns.filter((c) => typeof c === 'string' && c.trim()).map((c) => c.trim())
      : [];
    const ageGroup = typeof req.body?.ageGroup === 'string' ? req.body.ageGroup.trim() : '';
    const climate = typeof req.body?.climate === 'string' ? req.body.climate.trim() : '';
    const budget = typeof req.body?.budget === 'string' ? req.body.budget.trim() : '';

    // Search query for matching products
    const query = { isActive: true };

    if (skinType && skinType !== 'All') {
      query.skinType = { $in: [skinType, 'All'] };
    }

    if (concerns.length > 0) {
      const escapedConcerns = concerns.map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
      query.$or = [
        { tags: { $in: concerns } },
        { description: { $regex: escapedConcerns.join('|'), $options: 'i' } }
      ];
    }

    let recommendedProducts = await Product.find(query).populate('category', 'name slug').limit(6);

    if (recommendedProducts.length < 4) {
      recommendedProducts = await Product.find({ isActive: true }).populate('category', 'name slug').limit(6);
    }

    // Save on user profile if auth token header exists
    const token = req.headers.authorization?.split(' ')[1];
    if (token && process.env.JWT_ACCESS_SECRET) {
      try {
        const decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
        await User.findByIdAndUpdate(decoded.id, {
          quizResults: {
            skinType,
            concerns,
            ageGroup,
            climate,
            budget,
            updatedAt: Date.now()
          }
        });
      } catch (err) {
        // Token invalid, ignore user save
      }
    }

    res.json({
      success: true,
      quizSummary: { skinType, concerns, ageGroup, climate, budget },
      recommendedProducts
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
