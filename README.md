# Lumière Beauty

A full-stack e-commerce web application for beauty and skincare products built with Node.js, Express, MongoDB, and React.

> **Payment Notice:** Online payment is **simulated** (`"Demo payment, no real money"`). Users can trigger **Simulate success**, **Simulate failure**, or **Cancel** from the Demo Payment panel. In production, simulated payments are disabled by default and are only enabled if **both** `PAYMENT_MODE=mock` **and** `ENABLE_DEMO_PAYMENTS=true` are explicitly set. Payment logic is isolated in `backend/src/services/paymentService.js` and `backend/src/routes/payments.js` so a real gateway (such as Razorpay test mode) can replace it later.

---

## Features

- **Authentication & Accounts**
  - Signup, login, logout, and token refresh
  - 15-minute JWT access tokens and rotating 7-day refresh tokens stored hashed in MongoDB and sent in an `HttpOnly` cookie (`SameSite=None; Secure` in production for cross-site Vercel → Render refresh)
  - Account lockout after 5 failed login attempts
  - Password change and password reset endpoints
  - Self-service **Deactivate my account** (password-confirmed; preserves user and order history; revokes tokens; admin-only reactivation)
  - Profile info, saved addresses, and wishlist
- **Catalog, Search & Discovery**
  - Browse products by category, skin type, brand, tags, price range, and minimum rating
  - Partial case-insensitive search (escaped regex) and sorting
  - Product detail pages with variants, reviews, and related products
  - Product reviews (create, helpful votes, delete own review, admin approval, automatic rating recalculation)
  - Skin quiz recommendations and product comparison page
  - In-app notifications
- **Image Uploads**
  - Admin-only product image upload and deletion via `multer`
  - Restricted to **JPG, PNG, and WebP**, max **5 MB** per file, max **5 files** per upload
  - Uploads directly to **Cloudinary** when configured; falls back to local disk (`backend/uploads/products/`) otherwise
  - Migration script (`backend/src/seed/migrateImagesToCloudinary.js`) to move existing images to Cloudinary
- **Cart, Coupons & Orders**
  - Persistent MongoDB shopping cart (kept across page reloads and re-login)
  - All prices, shipping (`₹0` on `₹999+`, else `₹99`), 18% GST, coupon discounts, loyalty points, and totals calculated on the server
  - Public coupon listing at checkout, manual code entry, and server-side validation
  - Atomic coupon claim enforcing total usage limit and per-user usage limit under concurrent orders
  - Purchase-time order item snapshots (product name, variant, unit price, quantity, subtotal)
  - Strict privacy: `GET /api/orders` (**My Orders**) returns only the logged-in user's own orders for every role, including admins
- **Atomic Stock Reservation**
  - Order placement runs inside a MongoDB transaction (`session.withTransaction`) with conditional stock decrement (`stock >= quantity`) so multi-item orders succeed all-or-nothing
  - Unpaid online/demo orders reserve stock for **15 minutes**; payment success keeps reduced stock and clears expiry
  - Failed payment, cancellation before shipping, or 15-minute timeout releases stock **exactly once** (background cron job runs every minute)
  - Late payment attempts on expired orders are rejected (`409`) and never mark the order paid
- **Simulated (Demo) Payment**
  - Clearly labelled `"Demo payment, no real money"` UI panel on Checkout and pending orders in My Orders
  - **Simulate success**, **Simulate failure**, and **Cancel** buttons
  - Owner-only, pending-only, server-calculated total, and atomic double-processing protection (`409` on duplicate requests)
- **Admin Portal (`/admin/dashboard`)**
  - Protected by **JWT admin role + `X-Admin-Key`** header (key is never hardcoded or bundled in the frontend; entered per browser tab session)
  - Tabs for **Overview** (KPIs, recent orders, top products, CSV export), **Products** (add with image upload, edit, soft-delete), **Orders** (list all customers' orders via `/api/admin/orders`, filter, update status), **Users** (search, deactivate/reactivate), and **Coupons** (list, create percentage/flat with min order, max discount, expiry, total & per-user limits, public toggle, disable/enable)
- **Security Hardening**
  - Helmet security headers, strict multi-origin CORS (`CLIENT_URL` with credentials), trust proxy in production
  - Global (`500/15m`), auth (`15/15m`), and order (`20/1h`) rate limiters with standard headers
  - Server-side input validation and ObjectId checks
  - Clean JSON `404` and error responses with no stack traces

---

## Tech Stack

- **Backend:** Node.js, Express 5, MongoDB, Mongoose, `bcryptjs`, `jsonwebtoken`, `multer`, `cloudinary`, `multer-storage-cloudinary`, `helmet`, `cors`, `compression`, `cookie-parser`, `express-rate-limit`, `express-validator`, `morgan`, `node-cron`, `nodemailer`, `slugify`, `dotenv`
- **Frontend:** React 19 (Create React App / `react-scripts`), Redux Toolkit, React Router, Tailwind CSS, Axios, Framer Motion, React Hot Toast, React Icons, Recharts, Swiper
- **Testing:** Jest, Supertest, `mongodb-memory-server` (in-memory replica set)
- **Deployment Configs:** Render (`backend/render.yaml`), Vercel (`frontend/vercel.json`)

---

## Folder Structure

```text
lumiere-beauty/
├── backend/
│   ├── .env.example
│   ├── .gitignore
│   ├── package.json
│   ├── render.yaml
│   ├── src/
│   │   ├── config/
│   │   │   ├── cloudinary.js
│   │   │   └── db.js
│   │   ├── jobs/
│   │   │   └── scheduler.js
│   │   ├── middleware/
│   │   │   ├── auth.js
│   │   │   ├── errorHandler.js
│   │   │   ├── rateLimiter.js
│   │   │   └── validate.js
│   │   ├── models/
│   │   │   ├── AuditLog.js
│   │   │   ├── Category.js
│   │   │   ├── Coupon.js
│   │   │   ├── Notification.js
│   │   │   ├── Order.js
│   │   │   ├── Product.js
│   │   │   ├── Review.js
│   │   │   └── User.js
│   │   ├── routes/
│   │   │   ├── admin.js
│   │   │   ├── auth.js
│   │   │   ├── cart.js
│   │   │   ├── categories.js
│   │   │   ├── coupons.js
│   │   │   ├── notifications.js
│   │   │   ├── orders.js
│   │   │   ├── payments.js
│   │   │   ├── products.js
│   │   │   ├── quiz.js
│   │   │   └── reviews.js
│   │   ├── seed/
│   │   │   ├── migrateImagesToCloudinary.js
│   │   │   └── seed.js
│   │   ├── services/
│   │   │   ├── emailService.js
│   │   │   ├── paymentService.js
│   │   │   └── stockService.js
│   │   ├── utils/
│   │   │   └── couponUtils.js
│   │   └── server.js
│   └── tests/
│       ├── admin_coupons.test.js
│       ├── api.test.js
│       ├── auth.test.js
│       ├── cart_orders.test.js
│       ├── hardening.test.js
│       ├── payments.test.js
│       ├── products.test.js
│       └── stock_reservation.test.js
└── frontend/
    ├── .env.example
    ├── .gitignore
    ├── package.json
    ├── postcss.config.js
    ├── tailwind.config.js
    ├── vercel.json
    ├── public/
    └── src/
        ├── App.jsx
        ├── index.css
        ├── index.js
        ├── components/
        │   ├── common/      # DemoPaymentPanel, ProductCard, SearchModal, StarRating
        │   └── layout/      # CartDrawer, Footer, Navbar
        ├── pages/           # Home, Products, ProductDetail, Checkout, OrderHistory,
        │                    # SkinQuiz, Compare, Login, Register, Profile, AdminDashboard
        ├── services/
        │   └── api.js
        └── store/
            ├── index.js
            └── slices/      # auth, cart, notification, ui, wishlist
```

---

## Setup Steps

### Prerequisites
- Node.js (v18+ recommended) and npm
- A MongoDB Atlas cluster (or MongoDB replica set, required for transactions)
- A Cloudinary account (optional for local dev; required for persistent uploads in production)

### 1. Backend
```bash
cd backend
cp .env.example .env
# Fill in your environment variables in backend/.env
npm install
npm run seed    # Optional: seeds sample categories, products, users, and coupons
npm run dev     # Runs on http://localhost:3001
```
Health check: `http://localhost:3001/api/health`

### 2. Frontend
```bash
cd frontend
cp .env.example .env
# Set REACT_APP_API_URL to your backend API URL
npm install
npm start       # Runs on http://localhost:3000
```

### 3. Production Frontend Build
```bash
cd frontend
npm run build
```

### 4. Optional: Migrate Product Images to Cloudinary
```bash
cd backend
node src/seed/migrateImagesToCloudinary.js                    # local uploads only
node src/seed/migrateImagesToCloudinary.js --include-external # also migrate external URLs
```

---

## Environment Variable Names

### Backend (`backend/.env`)
- `PORT`
- `MONGO_URI`
- `JWT_ACCESS_SECRET`
- `JWT_REFRESH_SECRET`
- `ADMIN_SECRET`
- `NODE_ENV`
- `CLIENT_URL`
- `PAYMENT_MODE`
- `ENABLE_DEMO_PAYMENTS`
- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`
- `SMTP_HOST`
- `SMTP_PORT`
- `SMTP_USER`
- `SMTP_PASS`
- `EMAIL_FROM`
- `RAZORPAY_KEY_ID` *(reserved for future Razorpay test mode)*
- `RAZORPAY_KEY_SECRET` *(reserved for future Razorpay test mode)*
- `RAZORPAY_WEBHOOK_SECRET` *(reserved for future Razorpay test mode)*

### Frontend (`frontend/.env`)
- `REACT_APP_API_URL`

> Never commit `.env` files, and never place backend secrets (such as `ADMIN_SECRET`, `MONGO_URI`, `JWT_*`, or `CLOUDINARY_API_SECRET`) in the frontend.

---

## How to Run Tests

```bash
cd backend
npm test
```

Tests run against an isolated **in-memory MongoDB replica set** (`mongodb-memory-server`) so MongoDB transactions work and your real `MONGO_URI` database is never touched.

Test suites included:
- `auth.test.js` — signup, login, logout, refresh rotation, deactivation & reactivation
- `products.test.js` — browsing, partial search, filters, admin auth, validation, image uploads
- `cart_orders.test.js` — cart CRUD, persistence after re-login, server-side pricing, order snapshots, privacy
- `admin_coupons.test.js` — admin authz, user toggle, coupon CRUD/validation, concurrent coupon limits, My Orders vs Admin Orders isolation
- `payments.test.js` — demo payment config, production opt-in guard, success/failure/cancel, double-processing protection
- `stock_reservation.test.js` — two buyers for the last item, multi-item rollback, 15-minute expiry, late-payment block, single-restore cancellation
- `hardening.test.js` — Helmet/CORS/rate-limit headers, JSON `404`, no stack traces, reviews, cross-user privacy
- `api.test.js` — general API smoke tests

To run a single test file:
```bash
cd backend
npx jest tests/stock_reservation.test.js --runInBand --detectOpenHandles --forceExit
```
