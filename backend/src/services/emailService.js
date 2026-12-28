const nodemailer = require('nodemailer');

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.gmail.com',
  port: parseInt(process.env.SMTP_PORT || '587'),
  secure: false,
  auth: {
    user: process.env.SMTP_USER || 'demo@lumiere.com',
    pass: process.env.SMTP_PASS || 'demopass'
  }
});

const sendMailHelper = async ({ to, subject, html }) => {
  try {
    if (
      process.env.NODE_ENV === 'test' ||
      (process.env.NODE_ENV === 'development' && (!process.env.SMTP_USER || process.env.SMTP_USER === 'your@gmail.com'))
    ) {
      if (process.env.NODE_ENV !== 'test') {
        console.log(`✉️ [DEV MOCK EMAIL] To: ${to} | Subject: ${subject}`);
      }
      return true;
    }
    await transporter.sendMail({
      from: process.env.EMAIL_FROM || 'Lumière Beauty <noreply@lumiere.com>',
      to,
      subject,
      html
    });
    console.log(`✉️ Email sent to ${to}: ${subject}`);
    return true;
  } catch (error) {
    console.error(`❌ Email sending error to ${to}:`, error.message);
    return false;
  }
};

const sendWelcomeEmail = async (user) => {
  const html = `
    <div style="font-family: Arial, sans-serif; background-color: #f7e7ce; padding: 30px; color: #1a1a2e;">
      <div style="max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 15px rgba(0,0,0,0.1);">
        <div style="background-color: #1a1a2e; padding: 25px; text-align: center; color: #e8b4b8;">
          <h1 style="font-family: Georgia, serif; margin: 0; font-size: 28px; letter-spacing: 2px;">LUMIÈRE BEAUTY</h1>
          <p style="margin: 5px 0 0 0; font-size: 14px; color: #c9a96e;">Elegance & Radiance Redefined</p>
        </div>
        <div style="padding: 30px;">
          <h2 style="color: #1a1a2e; margin-top: 0;">Welcome, ${user.name}! 💄</h2>
          <p style="color: #555; line-height: 1.6;">Thank you for joining Lumière Beauty. We are thrilled to have you as part of our exclusive skincare and beauty community.</p>
          <div style="text-align: center; margin: 30px 0;">
            <a href="${process.env.CLIENT_URL || 'http://localhost:3000'}" style="background-color: #e8b4b8; color: #1a1a2e; text-decoration: none; padding: 14px 28px; border-radius: 30px; font-weight: bold; font-size: 15px; display: inline-block;">Shop Now</a>
          </div>
          <p style="color: #777; font-size: 13px; margin-top: 30px; text-align: center;">With love,<br/>The Lumière Beauty Team</p>
        </div>
      </div>
    </div>
  `;
  return sendMailHelper({ to: user.email, subject: 'Welcome to Lumière Beauty 💄', html });
};

const sendOrderConfirmation = async (user, order) => {
  const itemsHtml = order.items
    .map(
      (item) => `
      <tr>
        <td style="padding: 10px; border-bottom: 1px solid #eee;">${item.productName} (${item.variant?.name || 'Default'})</td>
        <td style="padding: 10px; border-bottom: 1px solid #eee; text-align: center;">${item.quantity}</td>
        <td style="padding: 10px; border-bottom: 1px solid #eee; text-align: right;">₹${item.subtotal.toFixed(2)}</td>
      </tr>
    `
    )
    .join('');

  const html = `
    <div style="font-family: Arial, sans-serif; background-color: #f4f4f6; padding: 30px; color: #1a1a2e;">
      <div style="max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 12px; padding: 25px; box-shadow: 0 4px 15px rgba(0,0,0,0.1);">
        <h2 style="color: #1a1a2e; border-bottom: 2px solid #e8b4b8; padding-bottom: 10px;">Order Confirmed! #${order.orderNumber}</h2>
        <p>Dear ${user.name},</p>
        <p>Thank you for your purchase! We are preparing your order for shipment.</p>
        
        <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
          <thead>
            <tr style="background: #1a1a2e; color: #ffffff;">
              <th style="padding: 10px; text-align: left;">Product</th>
              <th style="padding: 10px; text-align: center;">Qty</th>
              <th style="padding: 10px; text-align: right;">Price</th>
            </tr>
          </thead>
          <tbody>
            ${itemsHtml}
          </tbody>
        </table>

        <div style="text-align: right; margin-top: 15px;">
          <p style="margin: 4px 0;"><strong>Subtotal:</strong> ₹${order.pricing.subtotal.toFixed(2)}</p>
          <p style="margin: 4px 0;"><strong>Shipping:</strong> ₹${order.pricing.shippingFee.toFixed(2)}</p>
          <p style="margin: 4px 0;"><strong>Tax (18%):</strong> ₹${order.pricing.taxAmount.toFixed(2)}</p>
          ${order.pricing.discountAmount > 0 ? `<p style="margin: 4px 0; color: #d9534f;"><strong>Discount:</strong> -₹${order.pricing.discountAmount.toFixed(2)}</p>` : ''}
          <h3 style="color: #1a1a2e; margin-top: 10px;">Total: ₹${order.pricing.total.toFixed(2)}</h3>
        </div>

        <div style="margin-top: 25px; background: #f8f9fa; padding: 15px; border-radius: 8px;">
          <h4 style="margin: 0 0 10px 0;">Shipping Address:</h4>
          <p style="margin: 0; color: #555;">${order.shippingAddress.name}<br/>${order.shippingAddress.street}, ${order.shippingAddress.city}, ${order.shippingAddress.state} - ${order.shippingAddress.pincode}<br/>Phone: ${order.shippingAddress.phone}</p>
        </div>
      </div>
    </div>
  `;
  return sendMailHelper({ to: user.email, subject: `Order Confirmed! #${order.orderNumber}`, html });
};

const sendOrderStatusUpdate = async (user, order) => {
  const statusColorMap = {
    confirmed: '#3b82f6',
    processing: '#8b5cf6',
    shipped: '#06b6d4',
    out_for_delivery: '#f59e0b',
    delivered: '#10b981',
    cancelled: '#ef4444'
  };
  const color = statusColorMap[order.status] || '#1a1a2e';

  const html = `
    <div style="font-family: Arial, sans-serif; background-color: #f4f4f6; padding: 30px; color: #1a1a2e;">
      <div style="max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 12px; padding: 25px;">
        <h2 style="color: ${color}; font-size: 22px;">Order Status Update — ${order.status.toUpperCase()}</h2>
        <p>Hi ${user.name}, your order <strong>#${order.orderNumber}</strong> status has been updated to: <span style="background: ${color}; color: #fff; padding: 4px 10px; border-radius: 12px; font-size: 13px; font-weight: bold;">${order.status}</span></p>
        
        ${
          order.delivery?.trackingNumber
            ? `<p style="margin: 15px 0;"><strong>Carrier:</strong> ${order.delivery.carrier}<br/><strong>Tracking Number:</strong> ${order.delivery.trackingNumber}</p>`
            : ''
        }

        <div style="text-align: center; margin: 25px 0;">
          <a href="${process.env.CLIENT_URL || 'http://localhost:3000'}/orders" style="background-color: #1a1a2e; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 6px;">Track Order Timeline</a>
        </div>
      </div>
    </div>
  `;
  return sendMailHelper({ to: user.email, subject: `Order Status: ${order.status.toUpperCase()} — #${order.orderNumber}`, html });
};

const sendPasswordReset = async (user, resetURL) => {
  const html = `
    <div style="font-family: Arial, sans-serif; background-color: #f4f4f6; padding: 30px;">
      <div style="max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 12px; padding: 25px;">
        <h2 style="color: #1a1a2e;">Reset Your Password</h2>
        <p>Hello ${user.name}, you requested a password reset. Click the button below to set a new password. This link is valid for 1 hour.</p>
        <div style="text-align: center; margin: 30px 0;">
          <a href="${resetURL}" style="background-color: #e8b4b8; color: #1a1a2e; text-decoration: none; padding: 12px 26px; border-radius: 25px; font-weight: bold;">Reset Password</a>
        </div>
        <p style="color: #777; font-size: 12px;">If you didn't request this, please ignore this email.</p>
      </div>
    </div>
  `;
  return sendMailHelper({ to: user.email, subject: 'Reset Your Password', html });
};

const sendLowStockAlert = async (admin, product, variant) => {
  const html = `
    <div style="font-family: Arial, sans-serif; padding: 20px; background-color: #fff3cd; color: #856404; border-radius: 8px;">
      <h2>⚠️ Low Stock Alert: ${product.name}</h2>
      <p>Variant: <strong>${variant.name}</strong> (SKU: ${variant.sku})</p>
      <p>Current Stock Level: <strong style="color: #d9534f; font-size: 18px;">${variant.stock}</strong> units remaining.</p>
      <p>Please log in to the Lumière Admin Portal to restock immediately.</p>
    </div>
  `;
  return sendMailHelper({ to: admin.email, subject: `⚠️ Low Stock Alert: ${product.name}`, html });
};

const sendReviewReminderEmail = async (user, order) => {
  const html = `
    <div style="font-family: Arial, sans-serif; padding: 25px; background: #ffffff; border: 1px solid #e8b4b8; border-radius: 10px;">
      <h2 style="color: #1a1a2e;">How was your experience? ✨</h2>
      <p>Hi ${user.name}, we hope you're loving your recent purchase from order #${order.orderNumber}!</p>
      <p>Share your honest thoughts and help others make the right choice.</p>
      <a href="${process.env.CLIENT_URL || 'http://localhost:3000'}/orders" style="display: inline-block; background: #e8b4b8; color: #1a1a2e; padding: 10px 20px; border-radius: 20px; text-decoration: none; font-weight: bold;">Write a Review</a>
    </div>
  `;
  return sendMailHelper({ to: user.email, subject: 'How was your Lumière experience? ✨', html });
};

const sendDailySummaryReport = async (superadminEmail, reportData) => {
  const html = `
    <div style="font-family: Arial, sans-serif; padding: 25px; background: #1a1a2e; color: #ffffff; border-radius: 12px;">
      <h2 style="color: #e8b4b8;">📊 Lumière Daily Performance Report</h2>
      <p>Date: ${new Date().toLocaleDateString()}</p>
      <ul>
        <li>Orders Today: <strong>${reportData.ordersToday}</strong></li>
        <li>Revenue Today: <strong>₹${reportData.revenueToday.toFixed(2)}</strong></li>
        <li>New Customers: <strong>${reportData.newCustomers}</strong></li>
      </ul>
    </div>
  `;
  return sendMailHelper({ to: superadminEmail, subject: '📊 Lumière Daily Sales Summary Report', html });
};

module.exports = {
  sendWelcomeEmail,
  sendOrderConfirmation,
  sendOrderStatusUpdate,
  sendPasswordReset,
  sendLowStockAlert,
  sendReviewReminderEmail,
  sendDailySummaryReport
};
