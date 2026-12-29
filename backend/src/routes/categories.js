const express = require('express');
const router = express.Router();
const Category = require('../models/Category');
const Product = require('../models/Product');
const { protect, adminOnly, adminKey } = require('../middleware/auth');

// @route   GET /api/categories
router.get('/', async (req, res, next) => {
  try {
    const categories = await Category.find({ isActive: true }).sort({ sortOrder: 1, name: 1 });

    // Build hierarchy tree
    const categoryMap = {};
    categories.forEach((cat) => {
      categoryMap[cat._id] = { ...cat.toObject(), children: [] };
    });

    const tree = [];
    categories.forEach((cat) => {
      if (cat.parentCategory) {
        if (categoryMap[cat.parentCategory]) {
          categoryMap[cat.parentCategory].children.push(categoryMap[cat._id]);
        } else {
          tree.push(categoryMap[cat._id]);
        }
      } else {
        tree.push(categoryMap[cat._id]);
      }
    });

    res.json({ success: true, categories: tree, rawCategories: categories });
  } catch (err) {
    next(err);
  }
});

// @route   GET /api/categories/:slug
router.get('/:slug', async (req, res, next) => {
  try {
    const category = await Category.findOne({
      $or: [{ slug: req.params.slug }, { _id: req.params.slug.match(/^[0-9a-fA-F]{24}$/) ? req.params.slug : null }]
    });

    if (!category) {
      return res.status(404).json({ success: false, message: 'Category not found' });
    }

    const productsCount = await Product.countDocuments({ category: category._id, isActive: true });
    res.json({ success: true, category, productsCount });
  } catch (err) {
    next(err);
  }
});

// @route   POST /api/categories
router.post('/', protect, adminOnly, adminKey, async (req, res, next) => {
  try {
    const category = await Category.create(req.body);
    res.status(201).json({ success: true, category });
  } catch (err) {
    next(err);
  }
});

// @route   PUT /api/categories/:id
router.put('/:id', protect, adminOnly, adminKey, async (req, res, next) => {
  try {
    const category = await Category.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!category) {
      return res.status(404).json({ success: false, message: 'Category not found' });
    }
    res.json({ success: true, category });
  } catch (err) {
    next(err);
  }
});

// @route   DELETE /api/categories/:id
router.delete('/:id', protect, adminOnly, adminKey, async (req, res, next) => {
  try {
    const productsLinked = await Product.countDocuments({ category: req.params.id, isActive: true });
    if (productsLinked > 0) {
      return res.status(400).json({
        success: false,
        message: `Cannot delete category: ${productsLinked} active products are linked to it`
      });
    }

    await Category.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: 'Category deleted successfully' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
