const express = require('express');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const router = express.Router();
const Product = require('../models/Product');
const Category = require('../models/Category');
const Review = require('../models/Review');
const AuditLog = require('../models/AuditLog');
const { protect, adminOnly, adminKey } = require('../middleware/auth');
const { upload, cloudinary, isCloudinaryConfigured, LOCAL_UPLOAD_DIR } = require('../config/cloudinary');

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const parseJsonField = (value, fieldName) => {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch (err) {
    const parseErr = new Error(`Invalid JSON format for '${fieldName}'`);
    parseErr.statusCode = 400;
    throw parseErr;
  }
};

const cleanupLocalFiles = (files = []) => {
  if (isCloudinaryConfigured || !Array.isArray(files)) return;
  for (const file of files) {
    if (file?.filename) {
      const target = path.join(LOCAL_UPLOAD_DIR, path.basename(file.filename));
      fs.unlink(target, () => {});
    }
  }
};

const validateVariants = (variants, { required = true } = {}) => {
  if (variants === undefined) {
    if (required) return 'At least one product variant is required';
    return null;
  }
  if (!Array.isArray(variants) || variants.length === 0) {
    return 'Variants must be a non-empty array';
  }

  for (let i = 0; i < variants.length; i++) {
    const v = variants[i];
    if (!v || typeof v !== 'object') {
      return `Variant #${i + 1} must be an object`;
    }
    if (!v.name || typeof v.name !== 'string' || !v.name.trim()) {
      return `Variant #${i + 1} name is required`;
    }
    if (!v.sku || typeof v.sku !== 'string' || !v.sku.trim()) {
      return `Variant #${i + 1} SKU is required`;
    }

    const price = Number(v.price);
    if (v.price === '' || v.price === null || v.price === undefined || !Number.isFinite(price) || price < 0) {
      return `Variant '${v.name}' price must be a non-negative number`;
    }

    const salePrice = v.salePrice === undefined || v.salePrice === '' || v.salePrice === null ? 0 : Number(v.salePrice);
    if (!Number.isFinite(salePrice) || salePrice < 0) {
      return `Variant '${v.name}' salePrice must be a non-negative number`;
    }
    if (salePrice > 0 && salePrice > price) {
      return `Variant '${v.name}' salePrice cannot exceed regular price`;
    }

    const stock = Number(v.stock);
    if (v.stock === '' || v.stock === null || v.stock === undefined || !Number.isInteger(stock) || stock < 0) {
      return `Variant '${v.name}' stock must be a non-negative whole number`;
    }

    v.name = v.name.trim();
    v.sku = v.sku.trim();
    v.price = price;
    v.salePrice = salePrice;
    v.stock = stock;
  }

  return null;
};

const isValidHttpUrl = (url) => {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

const buildUploadedImage = (file, req, isMain = false) => {
  if (isCloudinaryConfigured) {
    return {
      public_id: file.filename || file.public_id || `prod_${Date.now()}`,
      url: file.path || file.secure_url,
      isMain
    };
  }
  const safeName = path.basename(file.filename);
  return {
    public_id: `local:${safeName}`,
    url: `${req.protocol}://${req.get('host')}/uploads/products/${safeName}`,
    isMain
  };
};

// @route   GET /api/products
router.get('/', async (req, res, next) => {
  try {
    const {
      category,
      brand,
      tags,
      skinType,
      minPrice,
      maxPrice,
      minRating,
      search,
      featured,
      sort,
      page = 1,
      limit = 12
    } = req.query;

    const query = { isActive: true };

    // Category filter by slug or ObjectId
    if (category) {
      const catOr = [{ slug: category }];
      if (mongoose.Types.ObjectId.isValid(category)) {
        catOr.push({ _id: category });
      }
      const catObj = await Category.findOne({ $or: catOr });
      if (!catObj) {
        return res.json({
          success: true,
          products: [],
          total: 0,
          page: Math.max(parseInt(page, 10) || 1, 1),
          totalPages: 0,
          facets: { brands: [], tags: [], priceRange: { min: 0, max: 0 } }
        });
      }
      query.category = catObj._id;
    }

    // Brand filter
    if (brand) {
      const brandsArr = Array.isArray(brand) ? brand : String(brand).split(',');
      query.brand = { $in: brandsArr.map((b) => new RegExp(`^${escapeRegex(b.trim())}$`, 'i')) };
    }

    // SkinType filter
    if (skinType) {
      const stArr = Array.isArray(skinType) ? skinType : String(skinType).split(',');
      query.skinType = { $in: stArr.map((s) => s.trim()).filter(Boolean) };
    }

    // Tags filter
    if (tags) {
      const tagsArr = Array.isArray(tags) ? tags : String(tags).split(',');
      query.tags = { $in: tagsArr.map((t) => t.trim()).filter(Boolean) };
    }

    // Minimum rating filter
    if (minRating !== undefined && minRating !== '') {
      const ratingNum = Number(minRating);
      if (Number.isFinite(ratingNum) && ratingNum >= 0 && ratingNum <= 5) {
        query.averageRating = { $gte: ratingNum };
      }
    }

    // Featured filter
    if (featured === 'true') {
      query.isFeatured = true;
    }

    // Partial, case-insensitive safe search across key fields
    if (search && String(search).trim()) {
      const pattern = new RegExp(escapeRegex(String(search).trim()), 'i');
      query.$or = [
        { name: pattern },
        { shortDescription: pattern },
        { description: pattern },
        { brand: pattern },
        { tags: pattern }
      ];
    }

    // Price filtering on variants
    if ((minPrice !== undefined && minPrice !== '') || (maxPrice !== undefined && maxPrice !== '')) {
      const minP = minPrice !== undefined && minPrice !== '' ? Number(minPrice) : 0;
      const maxP = maxPrice !== undefined && maxPrice !== '' ? Number(maxPrice) : 1000000;
      if (!Number.isFinite(minP) || !Number.isFinite(maxP) || minP < 0 || maxP < 0) {
        return res.status(400).json({ success: false, message: 'Price filters must be non-negative numbers' });
      }
      query['variants'] = {
        $elemMatch: {
          $or: [
            { salePrice: { $gt: 0, $gte: minP, $lte: maxP } },
            { salePrice: 0, price: { $gte: minP, $lte: maxP } }
          ]
        }
      };
    }

    // Sorting
    let sortOptions = { createdAt: -1 };
    if (sort === 'price_asc') sortOptions = { 'variants.0.price': 1 };
    else if (sort === 'price_desc') sortOptions = { 'variants.0.price': -1 };
    else if (sort === 'newest' || sort === '-createdAt') sortOptions = { createdAt: -1 };
    else if (sort === 'top_rated') sortOptions = { averageRating: -1 };
    else if (sort === 'bestseller') sortOptions = { totalSold: -1 };

    const pageNum = Math.max(parseInt(page, 10) || 1, 1);
    const limitNum = Math.min(Math.max(parseInt(limit, 10) || 12, 1), 48);
    const skip = (pageNum - 1) * limitNum;

    const [products, total] = await Promise.all([
      Product.find(query)
        .populate('category', 'name slug')
        .sort(sortOptions)
        .skip(skip)
        .limit(limitNum),
      Product.countDocuments(query)
    ]);

    // Facets aggregation
    const allActive = await Product.find({ isActive: true }).select('brand tags variants');
    const brandsSet = new Set();
    const tagsSet = new Set();
    let minObserved = Infinity;
    let maxObserved = 0;

    allActive.forEach((p) => {
      if (p.brand) brandsSet.add(p.brand);
      if (p.tags) p.tags.forEach((t) => tagsSet.add(t));
      if (p.variants) {
        p.variants.forEach((v) => {
          const pr = v.salePrice > 0 ? v.salePrice : v.price;
          if (pr < minObserved) minObserved = pr;
          if (pr > maxObserved) maxObserved = pr;
        });
      }
    });

    const facets = {
      brands: Array.from(brandsSet).sort(),
      tags: Array.from(tagsSet).sort(),
      priceRange: {
        min: minObserved === Infinity ? 0 : minObserved,
        max: maxObserved
      }
    };

    res.json({
      success: true,
      products,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitNum),
      facets
    });
  } catch (err) {
    next(err);
  }
});

// @route   GET /api/products/featured
router.get('/featured', async (req, res, next) => {
  try {
    const products = await Product.find({ isActive: true, isFeatured: true })
      .populate('category', 'name slug')
      .limit(8);
    res.json({ success: true, products });
  } catch (err) {
    next(err);
  }
});

// @route   GET /api/products/bestsellers
router.get('/bestsellers', async (req, res, next) => {
  try {
    const products = await Product.find({ isActive: true })
      .populate('category', 'name slug')
      .sort({ totalSold: -1 })
      .limit(12);
    res.json({ success: true, products });
  } catch (err) {
    next(err);
  }
});

// @route   GET /api/products/new-arrivals
router.get('/new-arrivals', async (req, res, next) => {
  try {
    const products = await Product.find({ isActive: true })
      .populate('category', 'name slug')
      .sort({ createdAt: -1 })
      .limit(12);
    res.json({ success: true, products });
  } catch (err) {
    next(err);
  }
});

// @route   GET /api/products/:slug
router.get('/:slug', async (req, res, next) => {
  try {
    const { slug } = req.params;
    const { reviewPage = 1 } = req.query;

    const orClauses = [{ slug }];
    if (mongoose.Types.ObjectId.isValid(slug)) {
      orClauses.push({ _id: slug });
    }

    const product = await Product.findOne({
      $or: orClauses,
      isActive: true
    })
      .populate('category', 'name slug')
      .populate('bundleItems.product', 'name images brand variants');

    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    // Paginated approved reviews
    const rPage = Math.max(parseInt(reviewPage, 10) || 1, 1);
    const rLimit = 5;
    const [reviews, reviewTotal] = await Promise.all([
      Review.find({ product: product._id, isApproved: true })
        .populate('user', 'name avatar')
        .sort({ createdAt: -1 })
        .skip((rPage - 1) * rLimit)
        .limit(rLimit),
      Review.countDocuments({ product: product._id, isApproved: true })
    ]);

    // Related products in same category
    const relatedProducts = await Product.find({
      category: product.category._id,
      _id: { $ne: product._id },
      isActive: true
    })
      .limit(4)
      .populate('category', 'name slug');

    res.json({
      success: true,
      product,
      reviews: {
        items: reviews,
        total: reviewTotal,
        page: rPage,
        totalPages: Math.ceil(reviewTotal / rLimit)
      },
      relatedProducts
    });
  } catch (err) {
    next(err);
  }
});

// @route   POST /api/products (Admin only)
router.post('/', protect, adminOnly, adminKey, upload.array('images', 5), async (req, res, next) => {
  try {
    const raw = req.body || {};
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    const brand = typeof raw.brand === 'string' ? raw.brand.trim() : '';
    const description = typeof raw.description === 'string' ? raw.description.trim() : '';
    const category = raw.category;

    if (!name || !brand || !description || !category) {
      cleanupLocalFiles(req.files);
      return res.status(400).json({
        success: false,
        message: 'Name, brand, description, and category are required'
      });
    }

    if (!mongoose.Types.ObjectId.isValid(category)) {
      cleanupLocalFiles(req.files);
      return res.status(400).json({ success: false, message: 'Invalid category ID' });
    }
    const categoryDoc = await Category.findById(category);
    if (!categoryDoc) {
      cleanupLocalFiles(req.files);
      return res.status(400).json({ success: false, message: 'Category not found' });
    }

    const variants = parseJsonField(raw.variants, 'variants');
    const variantError = validateVariants(variants, { required: true });
    if (variantError) {
      cleanupLocalFiles(req.files);
      return res.status(400).json({ success: false, message: variantError });
    }

    const tags = parseJsonField(raw.tags, 'tags');
    const skinType = parseJsonField(raw.skinType, 'skinType');

    const images = [];
    if (req.files && req.files.length > 0) {
      req.files.forEach((file, index) => {
        images.push(buildUploadedImage(file, req, index === 0));
      });
    } else if (raw.imageUrl) {
      if (!isValidHttpUrl(raw.imageUrl)) {
        return res.status(400).json({ success: false, message: 'imageUrl must be a valid http/https URL' });
      }
      images.push({ public_id: `url_${Date.now()}`, url: raw.imageUrl, isMain: true });
    }

    const product = await Product.create({
      name,
      brand,
      description,
      shortDescription: raw.shortDescription || '',
      ingredients: raw.ingredients || '',
      howToUse: raw.howToUse || '',
      safetyInfo: raw.safetyInfo || '',
      category: categoryDoc._id,
      variants,
      tags: Array.isArray(tags) ? tags : [],
      skinType: Array.isArray(skinType) ? skinType : [],
      isFeatured: raw.isFeatured === true || raw.isFeatured === 'true',
      isActive: true,
      flashSaleEnd: raw.flashSaleEnd || null,
      metaTitle: raw.metaTitle || '',
      metaDescription: raw.metaDescription || '',
      images
    });

    await AuditLog.create({
      admin: req.user._id,
      action: 'CREATE_PRODUCT',
      resourceType: 'Product',
      resourceId: product._id.toString(),
      details: { name: product.name, brand: product.brand },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    });

    res.status(201).json({ success: true, product });
  } catch (err) {
    cleanupLocalFiles(req.files);
    next(err);
  }
});

// @route   PUT /api/products/:id (Admin only)
router.put('/:id', protect, adminOnly, adminKey, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid product ID' });
    }

    const allowedFields = [
      'name',
      'description',
      'shortDescription',
      'ingredients',
      'howToUse',
      'safetyInfo',
      'brand',
      'category',
      'variants',
      'tags',
      'skinType',
      'isFeatured',
      'isActive',
      'flashSaleEnd',
      'metaTitle',
      'metaDescription'
    ];

    const updates = {};
    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    }

    if (updates.variants !== undefined) {
      updates.variants = parseJsonField(updates.variants, 'variants');
      const variantError = validateVariants(updates.variants, { required: true });
      if (variantError) {
        return res.status(400).json({ success: false, message: variantError });
      }
    }

    if (updates.category !== undefined) {
      if (!mongoose.Types.ObjectId.isValid(updates.category)) {
        return res.status(400).json({ success: false, message: 'Invalid category ID' });
      }
      const categoryDoc = await Category.findById(updates.category);
      if (!categoryDoc) {
        return res.status(400).json({ success: false, message: 'Category not found' });
      }
    }

    const product = await Product.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true
    });
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    await AuditLog.create({
      admin: req.user._id,
      action: 'UPDATE_PRODUCT',
      resourceType: 'Product',
      resourceId: product._id.toString(),
      details: updates,
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    });

    res.json({ success: true, product });
  } catch (err) {
    next(err);
  }
});

// @route   DELETE /api/products/:id (Admin only, soft delete)
router.delete('/:id', protect, adminOnly, adminKey, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid product ID' });
    }

    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    product.isActive = false;
    await product.save();

    await AuditLog.create({
      admin: req.user._id,
      action: 'SOFT_DELETE_PRODUCT',
      resourceType: 'Product',
      resourceId: product._id.toString(),
      details: { name: product.name },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    });

    res.json({ success: true, message: 'Product soft deleted' });
  } catch (err) {
    next(err);
  }
});

// @route   POST /api/products/:id/images (Admin only)
router.post('/:id/images', protect, adminOnly, adminKey, upload.array('images', 5), async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      cleanupLocalFiles(req.files);
      return res.status(400).json({ success: false, message: 'Invalid product ID' });
    }

    const product = await Product.findById(req.params.id);
    if (!product) {
      cleanupLocalFiles(req.files);
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ success: false, message: 'Please upload at least one JPG, PNG, or WebP image' });
    }

    req.files.forEach((file) => {
      product.images.push(buildUploadedImage(file, req, product.images.length === 0));
    });
    await product.save();

    res.json({ success: true, images: product.images });
  } catch (err) {
    cleanupLocalFiles(req.files);
    next(err);
  }
});

// @route   DELETE /api/products/:id/images/:imageId (Admin only)
router.delete('/:id/images/:imageId', protect, adminOnly, adminKey, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid product ID' });
    }

    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found' });
    }

    const img = product.images.id(req.params.imageId);
    if (!img) {
      return res.status(404).json({ success: false, message: 'Image not found' });
    }

    if (img.public_id && img.public_id.includes('lumiere/products') && isCloudinaryConfigured) {
      await cloudinary.uploader.destroy(img.public_id);
    } else if (img.public_id && img.public_id.startsWith('local:')) {
      const filename = path.basename(img.public_id.slice('local:'.length));
      const target = path.join(LOCAL_UPLOAD_DIR, filename);
      fs.unlink(target, () => {});
    }

    product.images = product.images.filter((i) => i._id.toString() !== req.params.imageId);
    await product.save();

    res.json({ success: true, images: product.images });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
