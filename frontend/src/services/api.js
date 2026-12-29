import axios from 'axios';

const API = axios.create({
  baseURL: process.env.REACT_APP_API_URL || 'http://localhost:3001/api',
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json'
  }
});

// Admin key is NEVER hardcoded or bundled in frontend code/env.
// It is kept only in memory + sessionStorage for the current browser tab after the admin enters it.
let inMemoryAdminKey = '';

export const setSessionAdminKey = (key) => {
  inMemoryAdminKey = (key || '').trim();
  if (inMemoryAdminKey) {
    sessionStorage.setItem('sessionAdminKey', inMemoryAdminKey);
  } else {
    sessionStorage.removeItem('sessionAdminKey');
  }
};

export const getSessionAdminKey = () => {
  if (inMemoryAdminKey) return inMemoryAdminKey;
  const stored = sessionStorage.getItem('sessionAdminKey') || '';
  inMemoryAdminKey = stored;
  return stored;
};

export const clearSessionAdminKey = () => {
  inMemoryAdminKey = '';
  sessionStorage.removeItem('sessionAdminKey');
};

// Request Interceptor
API.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('accessToken');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    const adminKey = getSessionAdminKey();
    if (adminKey) {
      config.headers['X-Admin-Key'] = adminKey;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response Interceptor for Token Refresh
let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

API.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const reqUrl = originalRequest?.url || '';
    const isAuthEndpoint =
      reqUrl.includes('/auth/login') ||
      reqUrl.includes('/auth/register') ||
      reqUrl.includes('/auth/refresh') ||
      reqUrl.includes('/auth/logout');

    if (error.response?.status === 401 && !originalRequest._retry && !isAuthEndpoint) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((token) => {
            originalRequest.headers.Authorization = `Bearer ${token}`;
            return API(originalRequest);
          })
          .catch((err) => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const { data } = await axios.post(
          `${process.env.REACT_APP_API_URL || 'http://localhost:3001/api'}/auth/refresh`,
          {},
          { withCredentials: true }
        );

        if (data.accessToken) {
          localStorage.setItem('accessToken', data.accessToken);
          if (data.user) {
            localStorage.setItem('user', JSON.stringify(data.user));
          }
          API.defaults.headers.common['Authorization'] = `Bearer ${data.accessToken}`;
          originalRequest.headers['Authorization'] = `Bearer ${data.accessToken}`;
          processQueue(null, data.accessToken);
          return API(originalRequest);
        }
      } catch (refreshErr) {
        processQueue(refreshErr, null);
        localStorage.removeItem('accessToken');
        localStorage.removeItem('user');
        if (window.location.pathname !== '/login' && window.location.pathname !== '/admin-login') {
          window.location.href = '/login';
        }
        return Promise.reject(refreshErr);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);

// Named API Services
export const authAPI = {
  login: (credentials) => API.post('/auth/login', credentials),
  register: (userData) => API.post('/auth/register', userData),
  logout: () => API.post('/auth/logout'),
  getMe: () => API.get('/auth/me'),
  updateProfile: (data) => API.put('/auth/me', data),
  updatePassword: (data) => API.put('/auth/me/password', data),
  deactivateAccount: (password) => API.post('/auth/me/deactivate', { password }),
  addAddress: (address) => API.post('/auth/me/addresses', address),
  updateAddress: (id, address) => API.put(`/auth/me/addresses/${id}`, address),
  deleteAddress: (id) => API.delete(`/auth/me/addresses/${id}`),
  forgotPassword: (email) => API.post('/auth/forgot-password', { email }),
  resetPassword: (token, password) => API.post(`/auth/reset-password/${token}`, { password }),
  toggleWishlist: (productId) => API.post(`/auth/me/wishlist/${productId}`),
  getWishlist: () => API.get('/auth/me/wishlist')
};

export const productAPI = {
  getAll: (params) => API.get('/products', { params }),
  getFeatured: () => API.get('/products/featured'),
  getBestsellers: () => API.get('/products/bestsellers'),
  getNewArrivals: () => API.get('/products/new-arrivals'),
  getBySlug: (slug, params) => API.get(`/products/${slug}`, { params }),
  create: (data) => API.post('/products', data),
  update: (id, data) => API.put(`/products/${id}`, data),
  delete: (id) => API.delete(`/products/${id}`),
  uploadImages: (id, formData) =>
    API.post(`/products/${id}/images`, formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
  deleteImage: (id, imageId) => API.delete(`/products/${id}/images/${imageId}`)
};

export const categoryAPI = {
  getAll: () => API.get('/categories'),
  getBySlug: (slug) => API.get(`/categories/${slug}`),
  create: (data) => API.post('/categories', data),
  update: (id, data) => API.put(`/categories/${id}`, data),
  delete: (id) => API.delete(`/categories/${id}`)
};

export const cartAPI = {
  get: () => API.get('/cart'),
  add: (item) => API.post('/cart', item),
  updateQty: (itemId, quantity) => API.put(`/cart/${itemId}`, { quantity }),
  remove: (itemId) => API.delete(`/cart/${itemId}`),
  clear: () => API.delete('/cart'),
  applyCoupon: (code) => API.post('/cart/apply-coupon', { code }),
  removeCoupon: () => API.delete('/cart/coupon')
};

export const orderAPI = {
  create: (orderData) => API.post('/orders', orderData),
  verifyRazorpay: (data) => API.post('/orders/verify-razorpay', data),
  getAll: (params) => API.get('/orders', { params }),
  getOne: (id) => API.get(`/orders/${id}`),
  updateStatus: (id, data) => API.put(`/orders/${id}/status`, data),
  cancel: (id, reason) => API.post(`/orders/${id}/cancel`, { reason }),
  exportCSV: () => API.get('/orders/admin/export', { responseType: 'blob' })
};

export const reviewAPI = {
  getByProduct: (productId, params) => API.get(`/reviews/product/${productId}`, { params }),
  create: (productId, reviewData) => API.post(`/reviews/product/${productId}`, reviewData),
  toggleHelpful: (id) => API.put(`/reviews/${id}/helpful`),
  approve: (id) => API.put(`/reviews/${id}/approve`),
  delete: (id) => API.delete(`/reviews/${id}`)
};

export const couponAPI = {
  getPublic: () => API.get('/coupons/public'),
  getAll: () => API.get('/coupons'),
  create: (data) => API.post('/coupons', data),
  update: (id, data) => API.put(`/coupons/${id}`, data),
  delete: (id) => API.delete(`/coupons/${id}`),
  validate: (code, cartAmount) => API.post('/coupons/validate', { code, cartAmount })
};

export const notificationAPI = {
  getAll: (params) => API.get('/notifications', { params }),
  getUnreadCount: () => API.get('/notifications/unread-count'),
  markRead: (id) => API.put(`/notifications/${id}/read`),
  markAllRead: () => API.put('/notifications/read-all')
};

export const paymentAPI = {
  getConfig: () => API.get('/payments/config'),
  createMockSession: (orderId) => API.post('/payments/mock/session', { orderId }),
  completeMock: (orderId, outcome) => API.post('/payments/mock/complete', { orderId, outcome })
};

export const quizAPI = {
  submitQuiz: (answers) => API.post('/quiz/results', answers)
};

export const adminAPI = {
  getDashboard: () => API.get('/admin/dashboard'),
  getAnalytics: () => API.get('/admin/analytics'),
  getOrders: (params) => API.get('/admin/orders', { params }),
  getOrderDetail: (id) => API.get(`/admin/orders/${id}`),
  getUsers: (params) => API.get('/admin/users', { params }),
  getUserDetail: (id) => API.get(`/admin/users/${id}`),
  updateUserRole: (id, role) => API.put(`/admin/users/${id}/role`, { role }),
  toggleUserStatus: (id) => API.put(`/admin/users/${id}/status`),
  getInventory: (params) => API.get('/admin/inventory', { params }),
  updateInventoryBulk: (updates) => API.put('/admin/inventory/bulk-update', { updates }),
  getAuditLog: (params) => API.get('/admin/audit-log', { params }),
  getPendingReviews: () => API.get('/admin/reviews')
};

export default API;
