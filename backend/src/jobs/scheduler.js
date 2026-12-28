const cron = require('node-cron');
const Order = require('../models/Order');
const Product = require('../models/Product');
const User = require('../models/User');
const { sendLowStockAlert, sendOrderStatusUpdate, sendDailySummaryReport, sendReviewReminderEmail } = require('../services/emailService');

const initScheduler = () => {
  console.log('⏰ Initializing Background Cron Scheduler...');

  // 1. Every day at midnight (0 0 * * *): Cancel pending orders older than 7 days
  cron.schedule('0 0 * * *', async () => {
    try {
      console.log('🔄 Running Cron Job: Auto-cancelling stale pending orders...');
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      const staleOrders = await Order.find({ status: 'pending', createdAt: { $lt: sevenDaysAgo } }).populate('user');

      for (const order of staleOrders) {
        order.status = 'cancelled';
        order.cancelReason = 'Auto-cancelled due to non-payment / pending timeout (7 days)';
        order.statusHistory.push({
          status: 'cancelled',
          note: 'Auto-cancelled after 7 days pending',
          updatedBy: 'System Scheduler'
        });

        // Restore stock
        for (const item of order.items) {
          await Product.updateOne(
            { _id: item.product, 'variants.sku': item.variant.sku },
            { $inc: { 'variants.$.stock': item.quantity, totalSold: -item.quantity } }
          );
        }

        await order.save();
        if (order.user) {
          await sendOrderStatusUpdate(order.user, order);
        }
      }
    } catch (err) {
      console.error('❌ Error in Midnight Stale Orders Cron Job:', err);
    }
  });

  // 2. Every hour (0 * * * *): Low stock alert for admins
  cron.schedule('0 * * * *', async () => {
    try {
      console.log('🔄 Running Cron Job: Checking Low Stock Levels...');
      const products = await Product.find({ isActive: true });
      const admins = await User.find({ role: { $in: ['admin', 'superadmin'] } });

      for (const product of products) {
        for (const variant of product.variants) {
          if (variant.stock <= 5) {
            for (const admin of admins) {
              await sendLowStockAlert(admin, product, variant);
            }
          }
        }
      }
    } catch (err) {
      console.error('❌ Error in Hourly Low Stock Cron Job:', err);
    }
  });

  // 3. Every day at 6am (0 6 * * *): Daily Sales Summary
  cron.schedule('0 6 * * *', async () => {
    try {
      console.log('🔄 Running Cron Job: Daily Sales Summary...');
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);

      const ordersToday = await Order.countDocuments({ createdAt: { $gte: startOfDay } });
      const revenueAgg = await Order.aggregate([
        { $match: { createdAt: { $gte: startOfDay }, status: { $ne: 'cancelled' } } },
        { $group: { _id: null, total: { $sum: '$pricing.total' } } }
      ]);
      const revenueToday = revenueAgg[0]?.total || 0;
      const newCustomers = await User.countDocuments({ createdAt: { $gte: startOfDay }, role: 'customer' });

      const superadmins = await User.find({ role: 'superadmin' });
      for (const sa of superadmins) {
        await sendDailySummaryReport(sa.email, { ordersToday, revenueToday, newCustomers });
      }
    } catch (err) {
      console.error('❌ Error in Daily Sales Summary Cron Job:', err);
    }
  });

  // 4. Automated Post-Delivery Review Reminder (Every day at 10am)
  cron.schedule('0 10 * * *', async () => {
    try {
      console.log('🔄 Running Cron Job: Sending Post-Delivery Review Reminders...');
      const twoDaysAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);
      const threeDaysAgo = new Date(Date.now() - 72 * 60 * 60 * 1000);

      const deliveredOrders = await Order.find({
        status: 'delivered',
        'delivery.deliveredAt': { $gte: threeDaysAgo, $lte: twoDaysAgo }
      }).populate('user');

      for (const order of deliveredOrders) {
        if (order.user) {
          await sendReviewReminderEmail(order.user, order);
        }
      }
    } catch (err) {
      console.error('❌ Error in Review Reminder Cron Job:', err);
    }
  });
};

module.exports = initScheduler;
