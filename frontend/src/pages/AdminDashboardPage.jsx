import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import {
  FiDollarSign,
  FiShoppingBag,
  FiUsers,
  FiAlertTriangle,
  FiDownload,
  FiLock,
  FiUnlock,
  FiPackage,
  FiTag,
  FiPlus,
  FiTrash2,
  FiEdit2
} from 'react-icons/fi';
import {
  adminAPI,
  orderAPI,
  productAPI,
  categoryAPI,
  couponAPI,
  getSessionAdminKey,
  setSessionAdminKey,
  clearSessionAdminKey
} from '../services/api';

const TABS = [
  { id: 'overview', label: 'Overview', icon: FiDollarSign },
  { id: 'products', label: 'Products', icon: FiPackage },
  { id: 'orders', label: 'Orders', icon: FiShoppingBag },
  { id: 'users', label: 'Users', icon: FiUsers },
  { id: 'coupons', label: 'Coupons', icon: FiTag }
];

const AdminDashboardPage = () => {
  const { user } = useSelector((state) => state.auth);
  const isAdmin = user && ['admin', 'superadmin'].includes(user.role);

  const [unlocked, setUnlocked] = useState(Boolean(getSessionAdminKey()));
  const [keyInput, setKeyInput] = useState('');
  const [keyError, setKeyError] = useState('');

  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(false);

  const [dashboard, setDashboard] = useState(null);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [orders, setOrders] = useState([]);
  const [orderStatusFilter, setOrderStatusFilter] = useState('');
  const [usersList, setUsersList] = useState([]);
  const [userSearch, setUserSearch] = useState('');
  const [coupons, setCoupons] = useState([]);

  // Product form
  const [newProduct, setNewProduct] = useState({
    name: '',
    brand: '',
    description: '',
    category: '',
    variantName: '30ml',
    sku: '',
    price: '',
    salePrice: '',
    stock: ''
  });
  const [productImages, setProductImages] = useState([]);
  const [editingProduct, setEditingProduct] = useState(null);

  // Coupon form
  const [newCoupon, setNewCoupon] = useState({
    code: '',
    description: '',
    type: 'percentage',
    value: '',
    minOrderValue: '0',
    maxDiscount: '0',
    usageLimit: '100',
    perUserLimit: '1',
    expiresAt: '',
    isPublic: true
  });

  const handleAuthError = useCallback((err, fallbackMsg) => {
    const status = err.response?.status;
    const msg = err.response?.data?.message || fallbackMsg;
    if (status === 403 && /X-Admin-Key/i.test(msg)) {
      clearSessionAdminKey();
      setUnlocked(false);
      setKeyError('Invalid X-Admin-Key. Please enter the correct admin key.');
    } else {
      toast.error(msg);
    }
  }, []);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminAPI.getDashboard();
      setDashboard(res.data);
    } catch (err) {
      handleAuthError(err, 'Failed to load admin dashboard');
    } finally {
      setLoading(false);
    }
  }, [handleAuthError]);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      const [prodRes, catRes] = await Promise.all([
        productAPI.getAll({ limit: 48 }),
        categoryAPI.getAll()
      ]);
      setProducts(prodRes.data.products || []);
      const rawCats = catRes.data.rawCategories || catRes.data.categories || [];
      setCategories(rawCats);
      if (rawCats.length > 0) {
        setNewProduct((prev) => (prev.category ? prev : { ...prev, category: rawCats[0]._id }));
      }
    } catch (err) {
      handleAuthError(err, 'Failed to load products');
    } finally {
      setLoading(false);
    }
  }, [handleAuthError]);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const params = { limit: 50 };
      if (orderStatusFilter) params.status = orderStatusFilter;
      const res = await adminAPI.getOrders(params);
      setOrders(res.data.orders || []);
    } catch (err) {
      handleAuthError(err, 'Failed to load orders');
    } finally {
      setLoading(false);
    }
  }, [handleAuthError, orderStatusFilter]);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const params = { limit: 50 };
      if (userSearch.trim()) params.search = userSearch.trim();
      const res = await adminAPI.getUsers(params);
      setUsersList(res.data.users || []);
    } catch (err) {
      handleAuthError(err, 'Failed to load users');
    } finally {
      setLoading(false);
    }
  }, [handleAuthError, userSearch]);

  const loadCoupons = useCallback(async () => {
    setLoading(true);
    try {
      const res = await couponAPI.getAll();
      setCoupons(res.data.coupons || []);
    } catch (err) {
      handleAuthError(err, 'Failed to load coupons');
    } finally {
      setLoading(false);
    }
  }, [handleAuthError]);

  useEffect(() => {
    if (!isAdmin || !unlocked) return;
    if (activeTab === 'overview') loadDashboard();
    else if (activeTab === 'products') loadProducts();
    else if (activeTab === 'orders') loadOrders();
    else if (activeTab === 'users') loadUsers();
    else if (activeTab === 'coupons') loadCoupons();
  }, [isAdmin, unlocked, activeTab, loadDashboard, loadProducts, loadOrders, loadUsers, loadCoupons]);

  const handleUnlock = async (e) => {
    e.preventDefault();
    if (!keyInput.trim()) {
      setKeyError('Please enter your X-Admin-Key');
      return;
    }
    setKeyError('');
    setSessionAdminKey(keyInput.trim());
    try {
      const res = await adminAPI.getDashboard();
      setDashboard(res.data);
      setUnlocked(true);
      setKeyInput('');
      toast.success('Admin panel unlocked for this tab session');
    } catch (err) {
      clearSessionAdminKey();
      setUnlocked(false);
      setKeyError(err.response?.data?.message || 'Invalid X-Admin-Key');
    }
  };

  const handleLock = () => {
    clearSessionAdminKey();
    setUnlocked(false);
    setDashboard(null);
    toast.success('Admin key cleared from this session');
  };

  const handleStatusUpdate = async (orderId, newStatus) => {
    try {
      await orderAPI.updateStatus(orderId, { status: newStatus });
      toast.success(`Order status updated to '${newStatus}'`);
      if (activeTab === 'overview') loadDashboard();
      else loadOrders();
    } catch (err) {
      handleAuthError(err, 'Failed to update order status');
    }
  };

  const handleExportCSV = async () => {
    try {
      const res = await orderAPI.exportCSV();
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', 'lumiere_orders_export.csv');
      document.body.appendChild(link);
      link.click();
      link.remove();
      toast.success('CSV Download Started!');
    } catch (err) {
      handleAuthError(err, 'Failed to export CSV');
    }
  };

  const handleCreateProduct = async (e) => {
    e.preventDefault();
    try {
      const formData = new FormData();
      formData.append('name', newProduct.name);
      formData.append('brand', newProduct.brand);
      formData.append('description', newProduct.description);
      formData.append('category', newProduct.category);
      formData.append(
        'variants',
        JSON.stringify([
          {
            name: newProduct.variantName || 'Standard',
            sku: newProduct.sku || `SKU-${Date.now()}`,
            price: Number(newProduct.price),
            salePrice: Number(newProduct.salePrice || 0),
            stock: Number(newProduct.stock)
          }
        ])
      );
      productImages.forEach((file) => formData.append('images', file));

      await productAPI.create(formData);
      toast.success('Product added!');
      setNewProduct({
        name: '',
        brand: '',
        description: '',
        category: categories[0]?._id || '',
        variantName: '30ml',
        sku: '',
        price: '',
        salePrice: '',
        stock: ''
      });
      setProductImages([]);
      loadProducts();
    } catch (err) {
      handleAuthError(err, 'Failed to create product');
    }
  };

  const handleSaveProductEdit = async (e) => {
    e.preventDefault();
    if (!editingProduct) return;
    try {
      const updatedVariants = editingProduct.variants.map((v, idx) =>
        idx === 0
          ? {
              ...v,
              price: Number(editingProduct.editPrice),
              salePrice: Number(editingProduct.editSalePrice || 0),
              stock: Number(editingProduct.editStock)
            }
          : v
      );
      await productAPI.update(editingProduct._id, {
        name: editingProduct.editName,
        variants: updatedVariants
      });
      toast.success('Product updated!');
      setEditingProduct(null);
      loadProducts();
    } catch (err) {
      handleAuthError(err, 'Failed to update product');
    }
  };

  const handleDeleteProduct = async (productId) => {
    if (!window.confirm('Soft-delete this product? It will be hidden from customers.')) return;
    try {
      await productAPI.delete(productId);
      toast.success('Product removed');
      loadProducts();
    } catch (err) {
      handleAuthError(err, 'Failed to delete product');
    }
  };

  const handleToggleUserStatus = async (targetUser) => {
    try {
      const res = await adminAPI.toggleUserStatus(targetUser._id);
      toast.success(res.data.message);
      loadUsers();
    } catch (err) {
      handleAuthError(err, 'Failed to update user status');
    }
  };

  const handleCreateCoupon = async (e) => {
    e.preventDefault();
    try {
      await couponAPI.create({
        ...newCoupon,
        value: Number(newCoupon.value),
        minOrderValue: Number(newCoupon.minOrderValue || 0),
        maxDiscount: Number(newCoupon.maxDiscount || 0),
        usageLimit: Number(newCoupon.usageLimit || 1),
        perUserLimit: Number(newCoupon.perUserLimit || 1)
      });
      toast.success('Coupon created!');
      setNewCoupon({
        code: '',
        description: '',
        type: 'percentage',
        value: '',
        minOrderValue: '0',
        maxDiscount: '0',
        usageLimit: '100',
        perUserLimit: '1',
        expiresAt: '',
        isPublic: true
      });
      loadCoupons();
    } catch (err) {
      handleAuthError(err, 'Failed to create coupon');
    }
  };

  const handleToggleCoupon = async (coupon) => {
    try {
      await couponAPI.update(coupon._id, { isActive: !coupon.isActive });
      toast.success(`Coupon ${coupon.isActive ? 'disabled' : 'enabled'}`);
      loadCoupons();
    } catch (err) {
      handleAuthError(err, 'Failed to update coupon');
    }
  };

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#faf8f5] pt-28 pb-20 flex items-center justify-center px-4">
        <div className="bg-white p-10 rounded-3xl border border-cream shadow-lg max-w-md w-full text-center space-y-4">
          <FiLock className="w-10 h-10 text-rose-dark mx-auto" />
          <h1 className="font-serif text-3xl font-bold text-navy">Admin Access Required</h1>
          <p className="text-xs text-gray-500">
            Please sign in with an admin account to access the Lumière Admin Portal.
          </p>
          <Link
            to="/login"
            className="inline-block px-6 py-3 bg-navy text-cream text-xs font-bold uppercase tracking-widest rounded-full hover:bg-rose-dark transition"
          >
            Go to Login
          </Link>
        </div>
      </div>
    );
  }

  if (!unlocked) {
    return (
      <div className="min-h-screen bg-[#faf8f5] pt-28 pb-20 flex items-center justify-center px-4">
        <div className="bg-white p-8 sm:p-10 rounded-3xl border border-cream shadow-xl max-w-md w-full space-y-5">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-navy text-cream flex items-center justify-center mx-auto">
              <FiLock className="w-5 h-5" />
            </div>
            <h1 className="font-serif text-3xl font-bold text-navy">Unlock Admin Panel</h1>
            <p className="text-xs text-gray-500">
              Enter your server <code className="font-bold text-navy">X-Admin-Key</code>. It is never stored in frontend code and clears when you lock or close this tab.
            </p>
          </div>

          {keyError && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">
              {keyError}
            </div>
          )}

          <form onSubmit={handleUnlock} className="space-y-4 text-xs">
            <div>
              <label htmlFor="admin-key-input" className="block font-bold text-navy mb-1">
                Admin Key
              </label>
              <input
                id="admin-key-input"
                type="password"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                required
                autoFocus
                placeholder="Enter X-Admin-Key"
                className="w-full px-4 py-3 border border-cream rounded-xl focus:outline-none focus:border-navy text-navy"
              />
            </div>
            <button
              type="submit"
              className="w-full py-3 bg-navy text-cream font-bold uppercase tracking-widest rounded-full hover:bg-rose-dark transition flex items-center justify-center gap-2"
            >
              <FiUnlock /> Unlock Portal
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#faf8f5] pt-24 pb-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 border-b border-cream pb-6">
          <div>
            <h1 className="font-serif text-3xl sm:text-4xl font-bold text-navy">
              Lumière Admin Command Center
            </h1>
            <p className="text-xs text-gray-500 mt-1">
              Manage products, orders, users, and coupons
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={handleExportCSV}
              className="flex items-center gap-2 px-4 py-2 bg-navy text-cream font-bold text-xs rounded-full hover:bg-rose-dark hover:text-navy transition"
            >
              <FiDownload /> Export CSV
            </button>
            <button
              onClick={handleLock}
              className="flex items-center gap-2 px-4 py-2 bg-white border border-cream text-navy font-bold text-xs rounded-full hover:bg-cream transition"
            >
              <FiLock /> Lock Panel
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-2 mb-8 text-xs font-bold">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-full transition ${
                activeTab === id
                  ? 'bg-navy text-cream shadow-sm'
                  : 'bg-white text-navy border border-cream hover:bg-cream/60'
              }`}
            >
              <Icon /> {label}
            </button>
          ))}
        </div>

        {loading && (
          <p className="text-xs text-gray-500 animate-pulse mb-4">Loading...</p>
        )}

        {/* OVERVIEW */}
        {activeTab === 'overview' && dashboard && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-10">
              <div className="bg-white p-6 rounded-3xl border border-cream shadow-sm flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-gray-400 uppercase block">Total Revenue</span>
                  <span className="font-serif text-3xl font-bold text-navy mt-1 block">₹{dashboard.stats.revenue.total.toFixed(0)}</span>
                  <span className="text-[10px] text-green-600 font-bold mt-1 block">Today: +₹{dashboard.stats.revenue.today.toFixed(0)}</span>
                </div>
                <div className="p-4 bg-green-50 text-green-600 rounded-2xl"><FiDollarSign className="w-6 h-6" /></div>
              </div>
              <div className="bg-white p-6 rounded-3xl border border-cream shadow-sm flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-gray-400 uppercase block">Total Orders</span>
                  <span className="font-serif text-3xl font-bold text-navy mt-1 block">{dashboard.stats.orders.total}</span>
                  <span className="text-[10px] text-amber-600 font-bold mt-1 block">Pending: {dashboard.stats.orders.pending}</span>
                </div>
                <div className="p-4 bg-amber-50 text-amber-600 rounded-2xl"><FiShoppingBag className="w-6 h-6" /></div>
              </div>
              <div className="bg-white p-6 rounded-3xl border border-cream shadow-sm flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-gray-400 uppercase block">Customers</span>
                  <span className="font-serif text-3xl font-bold text-navy mt-1 block">{dashboard.stats.customers.total}</span>
                  <span className="text-[10px] text-blue-600 font-bold mt-1 block">Active: {dashboard.stats.customers.active}</span>
                </div>
                <div className="p-4 bg-blue-50 text-blue-600 rounded-2xl"><FiUsers className="w-6 h-6" /></div>
              </div>
              <div className="bg-white p-6 rounded-3xl border border-cream shadow-sm flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-gray-400 uppercase block">Low Stock</span>
                  <span className="font-serif text-3xl font-bold text-red-600 mt-1 block">{dashboard.stats.products.lowStock}</span>
                  <span className="text-[10px] text-red-500 font-bold mt-1 block">Out of stock: {dashboard.stats.products.outOfStock}</span>
                </div>
                <div className="p-4 bg-red-50 text-red-600 rounded-2xl"><FiAlertTriangle className="w-6 h-6" /></div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              <div className="lg:col-span-2 bg-white p-6 rounded-3xl border border-cream shadow-sm">
                <h3 className="font-serif font-bold text-xl text-navy mb-4">Recent Orders</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-cream text-gray-400 uppercase">
                        <th className="pb-3 font-bold">Order #</th>
                        <th className="pb-3 font-bold">Customer</th>
                        <th className="pb-3 font-bold">Total</th>
                        <th className="pb-3 font-bold">Status</th>
                        <th className="pb-3 font-bold">Update</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-cream/60">
                      {dashboard.recentOrders.map((o) => (
                        <tr key={o._id}>
                          <td className="py-3 font-bold text-navy">{o.orderNumber}</td>
                          <td className="py-3 text-gray-600">{o.user?.name || 'Customer'}</td>
                          <td className="py-3 font-bold text-navy">₹{o.pricing.total}</td>
                          <td className="py-3">
                            <span className="px-2.5 py-1 bg-cream text-navy rounded-full font-bold uppercase text-[10px]">{o.status}</span>
                          </td>
                          <td className="py-3">
                            <select
                              value={o.status}
                              onChange={(e) => handleStatusUpdate(o._id, e.target.value)}
                              className="px-2 py-1 bg-gray-100 border border-cream rounded text-[11px] font-bold text-navy"
                            >
                              {['pending', 'confirmed', 'processing', 'shipped', 'out_for_delivery', 'delivered', 'cancelled', 'refunded'].map((st) => (
                                <option key={st} value={st}>{st}</option>
                              ))}
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="bg-white p-6 rounded-3xl border border-cream shadow-sm">
                <h3 className="font-serif font-bold text-xl text-navy mb-4">Top Bestselling</h3>
                <div className="space-y-3">
                  {dashboard.topProducts.map((p) => (
                    <div key={p._id} className="flex items-center gap-3 p-2 bg-[#faf8f5] rounded-xl border border-cream">
                      <img src={p.images?.[0]?.url} alt={p.name} className="w-10 h-10 object-cover rounded-lg" />
                      <div className="flex-1 min-w-0">
                        <h4 className="font-serif font-bold text-xs text-navy line-clamp-1">{p.name}</h4>
                        <p className="text-[10px] text-gray-400">Sold: {p.totalSold || 0}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}

        {/* PRODUCTS */}
        {activeTab === 'products' && (
          <div className="space-y-8">
            <form onSubmit={handleCreateProduct} className="bg-white p-6 rounded-3xl border border-cream shadow-sm space-y-4 text-xs">
              <h3 className="font-serif font-bold text-xl text-navy flex items-center gap-2">
                <FiPlus /> Add New Product
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <input required placeholder="Product Name" value={newProduct.name} onChange={(e) => setNewProduct({ ...newProduct, name: e.target.value })} className="px-3 py-2 border border-cream rounded-lg" />
                <input required placeholder="Brand" value={newProduct.brand} onChange={(e) => setNewProduct({ ...newProduct, brand: e.target.value })} className="px-3 py-2 border border-cream rounded-lg" />
                <select required value={newProduct.category} onChange={(e) => setNewProduct({ ...newProduct, category: e.target.value })} className="px-3 py-2 border border-cream rounded-lg bg-white">
                  {categories.map((c) => (<option key={c._id} value={c._id}>{c.name}</option>))}
                </select>
                <input required placeholder="Variant (e.g. 30ml)" value={newProduct.variantName} onChange={(e) => setNewProduct({ ...newProduct, variantName: e.target.value })} className="px-3 py-2 border border-cream rounded-lg" />
                <input required placeholder="SKU (e.g. SERUM-30ML)" value={newProduct.sku} onChange={(e) => setNewProduct({ ...newProduct, sku: e.target.value })} className="px-3 py-2 border border-cream rounded-lg" />
                <input required type="number" min="0" step="0.01" placeholder="Price (₹)" value={newProduct.price} onChange={(e) => setNewProduct({ ...newProduct, price: e.target.value })} className="px-3 py-2 border border-cream rounded-lg" />
                <input type="number" min="0" step="0.01" placeholder="Sale Price (₹, optional)" value={newProduct.salePrice} onChange={(e) => setNewProduct({ ...newProduct, salePrice: e.target.value })} className="px-3 py-2 border border-cream rounded-lg" />
                <input required type="number" min="0" step="1" placeholder="Stock" value={newProduct.stock} onChange={(e) => setNewProduct({ ...newProduct, stock: e.target.value })} className="px-3 py-2 border border-cream rounded-lg" />
                <input type="file" multiple accept=".jpg,.jpeg,.png,.webp" onChange={(e) => setProductImages(Array.from(e.target.files || []))} className="px-3 py-1.5 border border-cream rounded-lg" />
              </div>
              <textarea required placeholder="Description" value={newProduct.description} onChange={(e) => setNewProduct({ ...newProduct, description: e.target.value })} rows="2" className="w-full px-3 py-2 border border-cream rounded-lg" />
              <button type="submit" className="px-6 py-2.5 bg-navy text-cream font-bold rounded-full hover:bg-rose-dark transition">
                Create Product
              </button>
            </form>

            {editingProduct && (
              <form onSubmit={handleSaveProductEdit} className="bg-cream/40 p-5 rounded-2xl border border-gold space-y-3 text-xs">
                <h4 className="font-serif font-bold text-lg text-navy">Edit: {editingProduct.name}</h4>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <input required value={editingProduct.editName} onChange={(e) => setEditingProduct({ ...editingProduct, editName: e.target.value })} className="px-3 py-2 bg-white border border-cream rounded-lg" placeholder="Name" />
                  <input required type="number" min="0" value={editingProduct.editPrice} onChange={(e) => setEditingProduct({ ...editingProduct, editPrice: e.target.value })} className="px-3 py-2 bg-white border border-cream rounded-lg" placeholder="Price" />
                  <input type="number" min="0" value={editingProduct.editSalePrice} onChange={(e) => setEditingProduct({ ...editingProduct, editSalePrice: e.target.value })} className="px-3 py-2 bg-white border border-cream rounded-lg" placeholder="Sale Price" />
                  <input required type="number" min="0" step="1" value={editingProduct.editStock} onChange={(e) => setEditingProduct({ ...editingProduct, editStock: e.target.value })} className="px-3 py-2 bg-white border border-cream rounded-lg" placeholder="Stock" />
                </div>
                <div className="flex gap-2">
                  <button type="submit" className="px-4 py-2 bg-navy text-cream font-bold rounded-full">Save Changes</button>
                  <button type="button" onClick={() => setEditingProduct(null)} className="px-4 py-2 bg-white border border-cream rounded-full font-bold text-navy">Cancel</button>
                </div>
              </form>
            )}

            <div className="bg-white p-6 rounded-3xl border border-cream shadow-sm overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-cream text-gray-400 uppercase">
                    <th className="pb-3 font-bold">Product</th>
                    <th className="pb-3 font-bold">Brand</th>
                    <th className="pb-3 font-bold">Price</th>
                    <th className="pb-3 font-bold">Stock</th>
                    <th className="pb-3 font-bold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream/60">
                  {products.map((p) => {
                    const v = p.variants?.[0] || {};
                    return (
                      <tr key={p._id}>
                        <td className="py-3 font-bold text-navy">{p.name}</td>
                        <td className="py-3 text-gray-600">{p.brand}</td>
                        <td className="py-3 font-bold text-navy">₹{v.salePrice > 0 ? v.salePrice : v.price}</td>
                        <td className="py-3">{v.stock ?? 0}</td>
                        <td className="py-3 flex items-center gap-3">
                          <button
                            onClick={() =>
                              setEditingProduct({
                                ...p,
                                editName: p.name,
                                editPrice: v.price ?? 0,
                                editSalePrice: v.salePrice ?? 0,
                                editStock: v.stock ?? 0
                              })
                            }
                            className="text-navy hover:text-gold flex items-center gap-1 font-bold"
                          >
                            <FiEdit2 /> Edit
                          </button>
                          <button
                            onClick={() => handleDeleteProduct(p._id)}
                            className="text-red-600 hover:underline flex items-center gap-1 font-bold"
                          >
                            <FiTrash2 /> Delete
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ORDERS */}
        {activeTab === 'orders' && (
          <div className="bg-white p-6 rounded-3xl border border-cream shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-serif font-bold text-xl text-navy">All Orders</h3>
              <select
                value={orderStatusFilter}
                onChange={(e) => setOrderStatusFilter(e.target.value)}
                className="px-3 py-2 border border-cream rounded-lg text-xs font-bold text-navy bg-white"
              >
                <option value="">All Statuses</option>
                {['pending', 'confirmed', 'processing', 'shipped', 'out_for_delivery', 'delivered', 'cancelled', 'refunded'].map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-cream text-gray-400 uppercase">
                    <th className="pb-3 font-bold">Order #</th>
                    <th className="pb-3 font-bold">Customer</th>
                    <th className="pb-3 font-bold">Total</th>
                    <th className="pb-3 font-bold">Payment</th>
                    <th className="pb-3 font-bold">Status</th>
                    <th className="pb-3 font-bold">Update</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream/60">
                  {orders.map((o) => (
                    <tr key={o._id}>
                      <td className="py-3 font-bold text-navy">{o.orderNumber}</td>
                      <td className="py-3 text-gray-600">{o.user?.name || 'Customer'}</td>
                      <td className="py-3 font-bold text-navy">₹{o.pricing.total}</td>
                      <td className="py-3 uppercase text-[10px] font-bold text-gray-500">{o.payment?.method} ({o.payment?.status})</td>
                      <td className="py-3"><span className="px-2.5 py-1 bg-cream text-navy rounded-full font-bold uppercase text-[10px]">{o.status}</span></td>
                      <td className="py-3">
                        <select
                          value={o.status}
                          onChange={(e) => handleStatusUpdate(o._id, e.target.value)}
                          className="px-2 py-1 bg-gray-100 border border-cream rounded text-[11px] font-bold text-navy"
                        >
                          {['pending', 'confirmed', 'processing', 'shipped', 'out_for_delivery', 'delivered', 'cancelled', 'refunded'].map((st) => (
                            <option key={st} value={st}>{st}</option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* USERS */}
        {activeTab === 'users' && (
          <div className="bg-white p-6 rounded-3xl border border-cream shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-serif font-bold text-xl text-navy">Users</h3>
              <form
                onSubmit={(e) => { e.preventDefault(); loadUsers(); }}
                className="flex gap-2 text-xs"
              >
                <input
                  placeholder="Search name or email"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  className="px-3 py-2 border border-cream rounded-lg"
                />
                <button type="submit" className="px-4 py-2 bg-navy text-cream font-bold rounded-lg">Search</button>
              </form>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-cream text-gray-400 uppercase">
                    <th className="pb-3 font-bold">Name</th>
                    <th className="pb-3 font-bold">Email</th>
                    <th className="pb-3 font-bold">Role</th>
                    <th className="pb-3 font-bold">Status</th>
                    <th className="pb-3 font-bold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream/60">
                  {usersList.map((u) => (
                    <tr key={u._id}>
                      <td className="py-3 font-bold text-navy">{u.name}</td>
                      <td className="py-3 text-gray-600">{u.email}</td>
                      <td className="py-3 uppercase text-[10px] font-bold text-gold">{u.role}</td>
                      <td className="py-3">
                        <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${u.isActive ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                          {u.isActive ? 'ACTIVE' : 'DEACTIVATED'}
                        </span>
                      </td>
                      <td className="py-3">
                        {u._id !== user._id ? (
                          <button
                            onClick={() => handleToggleUserStatus(u)}
                            className={`px-3 py-1 rounded-full text-[11px] font-bold transition ${
                              u.isActive ? 'bg-red-50 text-red-700 hover:bg-red-600 hover:text-white' : 'bg-green-50 text-green-700 hover:bg-green-600 hover:text-white'
                            }`}
                          >
                            {u.isActive ? 'Deactivate' : 'Reactivate'}
                          </button>
                        ) : (
                          <span className="text-[10px] text-gray-400">You</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* COUPONS */}
        {activeTab === 'coupons' && (
          <div className="space-y-8">
            <form onSubmit={handleCreateCoupon} className="bg-white p-6 rounded-3xl border border-cream shadow-sm space-y-4 text-xs">
              <h3 className="font-serif font-bold text-xl text-navy flex items-center gap-2">
                <FiPlus /> Create Coupon
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <input required placeholder="Code (e.g. ROSE20)" value={newCoupon.code} onChange={(e) => setNewCoupon({ ...newCoupon, code: e.target.value.toUpperCase() })} className="px-3 py-2 border border-cream rounded-lg uppercase" />
                <select value={newCoupon.type} onChange={(e) => setNewCoupon({ ...newCoupon, type: e.target.value })} className="px-3 py-2 border border-cream rounded-lg bg-white">
                  <option value="percentage">Percentage (%)</option>
                  <option value="fixed">Flat Amount (₹)</option>
                </select>
                <input required type="number" min="1" placeholder="Value" value={newCoupon.value} onChange={(e) => setNewCoupon({ ...newCoupon, value: e.target.value })} className="px-3 py-2 border border-cream rounded-lg" />
                <input required type="date" value={newCoupon.expiresAt} onChange={(e) => setNewCoupon({ ...newCoupon, expiresAt: e.target.value })} className="px-3 py-2 border border-cream rounded-lg" />
                <input type="number" min="0" placeholder="Min Order (₹)" value={newCoupon.minOrderValue} onChange={(e) => setNewCoupon({ ...newCoupon, minOrderValue: e.target.value })} className="px-3 py-2 border border-cream rounded-lg" />
                <input type="number" min="0" placeholder="Max Discount (0 = uncapped)" value={newCoupon.maxDiscount} onChange={(e) => setNewCoupon({ ...newCoupon, maxDiscount: e.target.value })} className="px-3 py-2 border border-cream rounded-lg" />
                <input type="number" min="1" placeholder="Total Usage Limit" value={newCoupon.usageLimit} onChange={(e) => setNewCoupon({ ...newCoupon, usageLimit: e.target.value })} className="px-3 py-2 border border-cream rounded-lg" />
                <input type="number" min="1" placeholder="Per-User Limit" value={newCoupon.perUserLimit} onChange={(e) => setNewCoupon({ ...newCoupon, perUserLimit: e.target.value })} className="px-3 py-2 border border-cream rounded-lg" />
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                <input placeholder="Description" value={newCoupon.description} onChange={(e) => setNewCoupon({ ...newCoupon, description: e.target.value })} className="flex-1 px-3 py-2 border border-cream rounded-lg" />
                <label className="flex items-center gap-2 font-bold text-navy">
                  <input type="checkbox" checked={newCoupon.isPublic} onChange={(e) => setNewCoupon({ ...newCoupon, isPublic: e.target.checked })} className="accent-navy" />
                  Show publicly at checkout
                </label>
                <button type="submit" className="px-6 py-2.5 bg-navy text-cream font-bold rounded-full hover:bg-rose-dark transition">
                  Create Coupon
                </button>
              </div>
            </form>

            <div className="bg-white p-6 rounded-3xl border border-cream shadow-sm overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-cream text-gray-400 uppercase">
                    <th className="pb-3 font-bold">Code</th>
                    <th className="pb-3 font-bold">Discount</th>
                    <th className="pb-3 font-bold">Rules</th>
                    <th className="pb-3 font-bold">Usage</th>
                    <th className="pb-3 font-bold">Expiry</th>
                    <th className="pb-3 font-bold">Status</th>
                    <th className="pb-3 font-bold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream/60">
                  {coupons.map((c) => (
                    <tr key={c._id}>
                      <td className="py-3 font-bold text-navy">
                        {c.code}
                        {c.isPublic ? (
                          <span className="ml-2 text-[9px] bg-cream px-1.5 py-0.5 rounded font-bold text-navy">PUBLIC</span>
                        ) : (
                          <span className="ml-2 text-[9px] bg-gray-100 px-1.5 py-0.5 rounded font-bold text-gray-500">PRIVATE</span>
                        )}
                      </td>
                      <td className="py-3 font-bold text-gold">
                        {c.type === 'percentage' ? `${c.value}%` : `₹${c.value}`}
                        {c.maxDiscount > 0 ? ` (max ₹${c.maxDiscount})` : ''}
                      </td>
                      <td className="py-3 text-gray-500">Min ₹{c.minOrderValue || 0} • {c.perUserLimit || 1}/user</td>
                      <td className="py-3 font-bold text-navy">{c.usedCount} / {c.usageLimit}</td>
                      <td className="py-3 text-gray-500">{new Date(c.expiresAt).toLocaleDateString()}</td>
                      <td className="py-3">
                        <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${c.isActive ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                          {c.isActive ? 'ACTIVE' : 'DISABLED'}
                        </span>
                      </td>
                      <td className="py-3">
                        <button
                          onClick={() => handleToggleCoupon(c)}
                          className={`px-3 py-1 rounded-full text-[11px] font-bold ${
                            c.isActive ? 'bg-red-50 text-red-700 hover:bg-red-600 hover:text-white' : 'bg-green-50 text-green-700 hover:bg-green-600 hover:text-white'
                          }`}
                        >
                          {c.isActive ? 'Disable' : 'Enable'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminDashboardPage;
