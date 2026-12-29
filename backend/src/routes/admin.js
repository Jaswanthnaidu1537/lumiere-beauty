const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const User = require('../models/User');
const Product = require('../models/Product');
const Order = require('../models/Order');
const Review = require('../models/Review');
const Coupon = require('../models/Coupon');
const AuditLog = require('../models/AuditLog');
const Category = require('../models/Category');
const { protect, adminOnly, superAdminOnly, adminKey } = require('../middleware/auth');

router.use(protect, adminOnly, adminKey);

// @route   GET /api/admin/dashboard
router.get('/dashboard', async (req, res, next) => {
  try {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    // Revenue aggregations
    const [revToday, revWeek, revMonth, revTotal] = await Promise.all([
      Order.aggregate([
        { $match: { createdAt: { $gte: startOfToday }, status: { $ne: 'cancelled' } } },
        { $group: { _id: null, total: { $sum: '$pricing.total' } } }
      ]),
      Order.aggregate([
        { $match: { createdAt: { $gte: startOfWeek }, status: { $ne: 'cancelled' } } },
        { $group: { _id: null, total: { $sum: '$pricing.total' } } }
      ]),
      Order.aggregate([
        { $match: { createdAt: { $gte: startOfMonth }, status: { $ne: 'cancelled' } } },
        { $group: { _id: null, total: { $sum: '$pricing.total' } } }
      ]),
      Order.aggregate([
        { $match: { status: { $ne: 'cancelled' } } },
        { $group: { _id: null, total: { $sum: '$pricing.total' } } }
      ])
    ]);

    // Order Stats
    const [ordersToday, totalOrders, pendingOrders, statusCountsArr] = await Promise.all([
      Order.countDocuments({ createdAt: { $gte: startOfToday } }),
      Order.countDocuments(),
      Order.countDocuments({ status: 'pending' }),
      Order.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }])
    ]);

    const byStatus = {};
    statusCountsArr.forEach((sc) => (byStatus[sc._id] = sc.count));

    // Customer Stats
    const [totalCustomers, customersToday, activeCustomers] = await Promise.all([
      User.countDocuments({ role: 'customer' }),
      User.countDocuments({ role: 'customer', createdAt: { $gte: startOfToday } }),
      User.countDocuments({ role: 'customer', isActive: true })
    ]);

    // Product & Inventory Stats
    const [totalProducts, activeProducts, allProds] = await Promise.all([
      Product.countDocuments(),
      Product.countDocuments({ isActive: true }),
      Product.find({ isActive: true }).select('name variants')
    ]);

    let lowStockCount = 0;
    let outOfStockCount = 0;
    allProds.forEach((p) => {
      p.variants.forEach((v) => {
        if (v.stock === 0) outOfStockCount++;
        else if (v.stock <= 5) lowStockCount++;
      });
    });

    // Review Stats
    const pendingReviews = await Review.countDocuments({ isApproved: false });

    // 30 Days Revenue Chart Data
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const revenueChartData = await Order.aggregate([
      { $match: { createdAt: { $gte: thirtyDaysAgo }, status: { $ne: 'cancelled' } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          revenue: { $sum: '$pricing.total' },
          orders: { $sum: 1 }
        }
      },
      { $sort: { _id: 1 } }
    ]);

    const formattedChart = revenueChartData.map((d) => ({
      date: d._id,
      revenue: d.revenue,
      orders: d.orders
    }));

    // Top 10 Bestselling Products
    const topProducts = await Product.find({ isActive: true })
      .sort({ totalSold: -1 })
      .limit(10)
      .select('name images totalSold variants brand');

    // Recent 10 Orders
    const recentOrders = await Order.find()
      .populate('user', 'name email avatar')
      .sort({ createdAt: -1 })
      .limit(10);

    res.json({
      success: true,
      stats: {
        revenue: {
          today: revToday[0]?.total || 0,
          week: revWeek[0]?.total || 0,
          month: revMonth[0]?.total || 0,
          total: revTotal[0]?.total || 0
        },
        orders: {
          today: ordersToday,
          total: totalOrders,
          pending: pendingOrders,
          byStatus
        },
        customers: {
          total: totalCustomers,
          today: customersToday,
          active: activeCustomers
        },
        products: {
          total: totalProducts,
          active: activeProducts,
          lowStock: lowStockCount,
          outOfStock: outOfStockCount
        },
        reviews: {
          pending: pendingReviews
        }
      },
      revenueChart: formattedChart,
      topProducts,
      recentOrders
    });
  } catch (err) {
    next(err);
  }
});

// @route   GET /api/admin/analytics
router.get('/analytics', async (req, res, next) => {
  try {
    const totalOrders = await Order.countDocuments({ status: { $ne: 'cancelled' } });
    const revTotal = await Order.aggregate([
      { $match: { status: { $ne: 'cancelled' } } },
      { $group: { _id: null, total: { $sum: '$pricing.total' } } }
    ]);

    const avgOrderValue = totalOrders > 0 ? (revTotal[0]?.total || 0) / totalOrders : 0;

    // Customer segmentation: repeat buyers vs single order buyers
    const userOrderCounts = await Order.aggregate([
      { $group: { _id: '$user', orderCount: { $sum: 1 } } }
    ]);
    const repeatBuyers = userOrderCounts.filter((u) => u.orderCount > 1).length;
    const repeatRate = userOrderCounts.length > 0 ? (repeatBuyers / userOrderCounts.length) * 100 : 0;

    // Heatmap of orders by hour of day
    const hourlyHeatmap = await Order.aggregate([
      { $group: { _id: { $hour: '$createdAt' }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } }
    ]);

    res.json({
      success: true,
      metrics: {
        averageOrderValue: Number(avgOrderValue.toFixed(2)),
        repeatPurchaseRate: Number(repeatRate.toFixed(1)),
        totalCustomersWithOrders: userOrderCounts.length,
        repeatBuyersCount: repeatBuyers
      },
      hourlyHeatmap
    });
  } catch (err) {
    next(err);
  }
});

// @route   GET /api/admin/orders
// All customers' orders — protected by router.use(protect, adminOnly, adminKey)
router.get('/orders', async (req, res, next) => {
  try {
    const { status, dateFrom, dateTo, search, page = 1, limit = 20 } = req.query;
    const query = {};

    if (status) query.status = status;
    if (dateFrom || dateTo) {
      query.createdAt = {};
      if (dateFrom) query.createdAt.$gte = new Date(dateFrom);
      if (dateTo) query.createdAt.$lte = new Date(dateTo);
    }
    if (search) {
      const safe = String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(safe, 'i');
      query.$or = [{ orderNumber: regex }, { 'shippingAddress.name': regex }];
    }

    const pageNum = Math.max(parseInt(page, 10) || 1, 1);
    const limitNum = Math.min(Math.max(parseInt(limit, 10) || 20, 1), 100);
    const skip = (pageNum - 1) * limitNum;

    const [orders, total] = await Promise.all([
      Order.find(query)
        .populate('user', 'name email avatar')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum),
      Order.countDocuments(query)
    ]);

    res.json({
      success: true,
      orders,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitNum)
    });
  } catch (err) {
    next(err);
  }
});

// @route   GET /api/admin/orders/:id
router.get('/orders/:id', async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid order ID' });
    }

    const order = await Order.findById(req.params.id)
      .populate('user', 'name email phone avatar')
      .populate('items.product', 'name slug images brand');

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    res.json({ success: true, order });
  } catch (err) {
    next(err);
  }
});

// @route   GET /api/admin/users
router.get('/users', async (req, res, next) => {
  try {
    const { role, search, page = 1, limit = 15 } = req.query;
    const query = {};

    if (role) query.role = role;
    if (search) {
      const safe = String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.$or = [{ name: new RegExp(safe, 'i') }, { email: new RegExp(safe, 'i') }];
    }

    const pageNum = Math.max(parseInt(page, 10) || 1, 1);
    const limitNum = Math.min(Math.max(parseInt(limit, 10) || 15, 1), 100);

    const [users, total] = await Promise.all([
      User.find(query).select('-password').sort({ createdAt: -1 }).skip((pageNum - 1) * limitNum).limit(limitNum),
      User.countDocuments(query)
    ]);

    res.json({ success: true, users, total, page: pageNum, totalPages: Math.ceil(total / limitNum) });
  } catch (err) {
    next(err);
  }
});

// @route   GET /api/admin/users/:id
router.get('/users/:id', async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid user ID' });
    }
    const user = await User.findById(req.params.id).select('-password').populate('wishlist');
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const orderHistory = await Order.find({ user: user._id }).sort({ createdAt: -1 });
    const totalSpent = orderHistory.reduce((sum, o) => (o.status !== 'cancelled' ? sum + o.pricing.total : sum), 0);

    res.json({ success: true, user: user.toSafeObject(), orderHistory, totalSpent });
  } catch (err) {
    next(err);
  }
});

// @route   PUT /api/admin/users/:id/role
router.put('/users/:id/role', superAdminOnly, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid user ID' });
    }
    const { role } = req.body || {};
    if (!['customer', 'admin', 'superadmin'].includes(role)) {
      return res.status(400).json({ success: false, message: 'Invalid role' });
    }
    const user = await User.findByIdAndUpdate(req.params.id, { role }, { returnDocument: 'after' }).select('-password');
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    res.json({ success: true, user: user.toSafeObject() });
  } catch (err) {
    next(err);
  }
});

// @route   PUT /api/admin/users/:id/status
router.put('/users/:id/status', async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid user ID' });
    }
    if (req.params.id === req.user._id.toString()) {
      return res.status(400).json({ success: false, message: 'Admins cannot deactivate their own account here' });
    }

    const user = await User.findById(req.params.id).select('+refreshTokens');
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    user.isActive = !user.isActive;
    if (!user.isActive) {
      user.refreshTokens = [];
    }
    await user.save();
    res.json({
      success: true,
      message: `User account ${user.isActive ? 'activated' : 'deactivated'}`,
      user: user.toSafeObject()
    });
  } catch (err) {
    next(err);
  }
});

// @route   GET /api/admin/inventory
router.get('/inventory', async (req, res, next) => {
  try {
    const { filter, search } = req.query;
    let query = { isActive: true };

    if (search) {
      const safe = String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.$or = [{ name: new RegExp(safe, 'i') }, { brand: new RegExp(safe, 'i') }];
    }

    const products = await Product.find(query).populate('category', 'name').sort({ name: 1 });

    const items = [];
    products.forEach((p) => {
      p.variants.forEach((v) => {
        let stockStatus = 'in_stock';
        if (v.stock === 0) stockStatus = 'out_of_stock';
        else if (v.stock <= 5) stockStatus = 'low_stock';

        if (!filter || filter === 'all' || filter === stockStatus) {
          items.push({
            productId: p._id,
            productName: p.name,
            brand: p.brand,
            category: p.category?.name || 'Uncategorized',
            image: p.images[0]?.url || '',
            variantId: v._id,
            variantName: v.name,
            sku: v.sku,
            price: v.price,
            salePrice: v.salePrice,
            stock: v.stock,
            stockStatus
          });
        }
      });
    });

    res.json({ success: true, items });
  } catch (err) {
    next(err);
  }
});

// @route   PUT /api/admin/inventory/bulk-update
router.put('/inventory/bulk-update', async (req, res, next) => {
  try {
    const { updates = [] } = req.body; // array of { productId, sku, stock }
    for (const update of updates) {
      if (!mongoose.Types.ObjectId.isValid(update.productId)) {
        return res.status(400).json({ success: false, message: 'Invalid product ID in bulk update' });
      }
      const stock = Number(update.stock);
      if (!Number.isInteger(stock) || stock < 0) {
        return res.status(400).json({ success: false, message: 'Stock must be a non-negative whole number' });
      }
      await Product.updateOne(
        { _id: update.productId, 'variants.sku': update.sku },
        { $set: { 'variants.$.stock': stock } }
      );
    }

    res.json({ success: true, message: 'Stock levels updated successfully' });
  } catch (err) {
    next(err);
  }
});

// @route   GET /api/admin/audit-log
router.get('/audit-log', async (req, res, next) => {
  try {
    const { page = 1, limit = 20 } = req.query;
    const pageNum = parseInt(page, 10);
    const limitNum = parseInt(limit, 10);

    const [logs, total] = await Promise.all([
      AuditLog.find()
        .populate('admin', 'name email')
        .sort({ createdAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum),
      AuditLog.countDocuments()
    ]);

    res.json({ success: true, logs, total, page: pageNum, totalPages: Math.ceil(total / limitNum) });
  } catch (err) {
    next(err);
  }
});

// @route   GET /api/admin/reviews
router.get('/reviews', async (req, res, next) => {
  try {
    const reviews = await Review.find()
      .populate('user', 'name email avatar')
      .populate('product', 'name images brand')
      .sort({ createdAt: -1 });

    res.json({ success: true, reviews });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
