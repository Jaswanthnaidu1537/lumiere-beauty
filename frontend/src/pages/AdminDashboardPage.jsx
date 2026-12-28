import React, { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import {
  FiDollarSign,
  FiShoppingBag,
  FiUsers,
  FiAlertTriangle,
  FiDownload
} from 'react-icons/fi';
import { adminAPI, orderAPI } from '../services/api';

const AdminDashboardPage = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchAdminData = async () => {
    setLoading(true);
    try {
      const res = await adminAPI.getDashboard();
      setData(res.data);
    } catch (err) {
      toast.error('Failed to load admin metrics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAdminData();
  }, []);

  const handleStatusUpdate = async (orderId, newStatus) => {
    try {
      await orderAPI.updateStatus(orderId, { status: newStatus });
      toast.success(`Order status updated to '${newStatus}'`);
      fetchAdminData();
    } catch (err) {
      toast.error('Failed to update order status');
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
      toast.success('CSV Download Started!');
    } catch (err) {
      toast.error('Failed to export CSV');
    }
  };

  if (loading || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#faf8f5]">
        <p className="font-serif text-xl font-bold text-navy animate-pulse">Loading Admin Portal Metrics...</p>
      </div>
    );
  }

  const { stats, recentOrders, topProducts } = data;

  return (
    <div className="min-h-screen bg-[#faf8f5] pt-24 pb-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8 border-b border-cream pb-6">
          <div>
            <h1 className="font-serif text-3xl sm:text-4xl font-bold text-navy">
              Lumière Admin Command Center
            </h1>
            <p className="text-xs text-gray-500 mt-1">
              Real-time sales analytics, inventory tracking, and order fulfillment
            </p>
          </div>

          <button
            onClick={handleExportCSV}
            className="flex items-center gap-2 px-5 py-2.5 bg-navy text-cream font-bold text-xs rounded-full hover:bg-rose-dark hover:text-navy transition shadow-sm w-fit"
          >
            <FiDownload /> Export Orders CSV
          </button>
        </div>

        {/* 4 KPI Metrics Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-10">
          <div className="bg-white p-6 rounded-3xl border border-cream shadow-sm flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block">Total Revenue</span>
              <span className="font-serif text-3xl font-bold text-navy mt-1 block">₹{stats.revenue.total.toFixed(0)}</span>
              <span className="text-[10px] text-green-600 font-bold mt-1 block"> Today: +₹{stats.revenue.today}</span>
            </div>
            <div className="p-4 bg-green-50 text-green-600 rounded-2xl">
              <FiDollarSign className="w-6 h-6" />
            </div>
          </div>

          <div className="bg-white p-6 rounded-3xl border border-cream shadow-sm flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block">Total Orders</span>
              <span className="font-serif text-3xl font-bold text-navy mt-1 block">{stats.orders.total}</span>
              <span className="text-[10px] text-amber-600 font-bold mt-1 block">Pending: {stats.orders.pending}</span>
            </div>
            <div className="p-4 bg-amber-50 text-amber-600 rounded-2xl">
              <FiShoppingBag className="w-6 h-6" />
            </div>
          </div>

          <div className="bg-white p-6 rounded-3xl border border-cream shadow-sm flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block">Total Customers</span>
              <span className="font-serif text-3xl font-bold text-navy mt-1 block">{stats.customers.total}</span>
              <span className="text-[10px] text-blue-600 font-bold mt-1 block">Active: {stats.customers.active}</span>
            </div>
            <div className="p-4 bg-blue-50 text-blue-600 rounded-2xl">
              <FiUsers className="w-6 h-6" />
            </div>
          </div>

          <div className="bg-white p-6 rounded-3xl border border-cream shadow-sm flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block">Low Stock Alerts</span>
              <span className="font-serif text-3xl font-bold text-red-600 mt-1 block">{stats.products.lowStock}</span>
              <span className="text-[10px] text-red-500 font-bold mt-1 block">Out of stock: {stats.products.outOfStock}</span>
            </div>
            <div className="p-4 bg-red-50 text-red-600 rounded-2xl">
              <FiAlertTriangle className="w-6 h-6" />
            </div>
          </div>
        </div>

        {/* 2 Column Layout: Recent Orders & Top Products */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Recent Orders Table */}
          <div className="lg:col-span-2 bg-white p-6 rounded-3xl border border-cream shadow-sm">
            <h3 className="font-serif font-bold text-xl text-navy mb-4">Recent Orders Fulfillment</h3>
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
                  {recentOrders.map((o) => (
                    <tr key={o._id}>
                      <td className="py-3 font-bold text-navy">{o.orderNumber}</td>
                      <td className="py-3 text-gray-600">{o.user?.name || 'Customer'}</td>
                      <td className="py-3 font-bold text-navy">₹{o.pricing.total}</td>
                      <td className="py-3">
                        <span className="px-2.5 py-1 bg-cream text-navy rounded-full font-bold uppercase text-[10px]">
                          {o.status}
                        </span>
                      </td>
                      <td className="py-3">
                        <select
                          value={o.status}
                          onChange={(e) => handleStatusUpdate(o._id, e.target.value)}
                          className="px-2 py-1 bg-gray-100 border border-cream rounded text-[11px] font-bold text-navy"
                        >
                          <option value="pending">Pending</option>
                          <option value="confirmed">Confirmed</option>
                          <option value="processing">Processing</option>
                          <option value="shipped">Shipped</option>
                          <option value="delivered">Delivered</option>
                          <option value="cancelled">Cancelled</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Top Selling Products */}
          <div className="bg-white p-6 rounded-3xl border border-cream shadow-sm">
            <h3 className="font-serif font-bold text-xl text-navy mb-4">Top Bestselling Items</h3>
            <div className="space-y-3">
              {topProducts.map((p) => (
                <div key={p._id} className="flex items-center gap-3 p-2 bg-[#faf8f5] rounded-xl border border-cream">
                  <img src={p.images?.[0]?.url} alt={p.name} className="w-10 h-10 object-cover rounded-lg" />
                  <div className="flex-1 min-w-0">
                    <h4 className="font-serif font-bold text-xs text-navy line-clamp-1">{p.name}</h4>
                    <p className="text-[10px] text-gray-400">Total Sold: {p.totalSold || 0} units</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminDashboardPage;
