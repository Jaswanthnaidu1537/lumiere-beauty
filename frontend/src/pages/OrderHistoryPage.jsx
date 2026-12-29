import React, { useState, useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { orderAPI, paymentAPI } from '../services/api';
import toast from 'react-hot-toast';
import { FiPackage, FiTruck, FiCheckCircle, FiClock, FiXCircle } from 'react-icons/fi';
import DemoPaymentPanel from '../components/common/DemoPaymentPanel';

const OrderHistoryPage = () => {
  const { id: selectedOrderId } = useParams();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState('all');
  const [paymentConfig, setPaymentConfig] = useState({ mode: 'disabled', isDemo: false });
  const [activeDemoOrderId, setActiveDemoOrderId] = useState(null);

  const fetchOrders = async () => {
    setLoading(true);
    try {
      const { data } = await orderAPI.getAll();
      setOrders(data.orders || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
    paymentAPI
      .getConfig()
      .then((res) => setPaymentConfig(res.data))
      .catch(() => {});
  }, []);

  const handleCancelOrder = async (orderId) => {
    if (!window.confirm('Are you sure you want to cancel this order?')) return;
    try {
      await orderAPI.cancel(orderId, 'Cancelled by customer');
      toast.success('Order cancelled successfully');
      fetchOrders();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to cancel order');
    }
  };

  const filteredOrders = filterStatus === 'all'
    ? orders
    : orders.filter((o) => o.status === filterStatus);

  const getStatusBadge = (order) => {
    switch (order.status) {
      case 'delivered':
        return <span className="bg-green-100 text-green-800 px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1"><FiCheckCircle /> Delivered</span>;
      case 'shipped':
        return <span className="bg-blue-100 text-blue-800 px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1"><FiTruck /> Shipped</span>;
      case 'cancelled':
        return <span className="bg-red-100 text-red-800 px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1"><FiXCircle /> Cancelled</span>;
      case 'pending':
        return (
          <span className="bg-amber-100 text-amber-800 px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1">
            <FiClock /> {order.payment?.status === 'pending' ? 'PENDING PAYMENT' : 'PENDING'}
          </span>
        );
      default:
        return <span className="bg-amber-100 text-amber-800 px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1"><FiClock /> {order.status.toUpperCase()}</span>;
    }
  };

  return (
    <div className="min-h-screen bg-[#faf8f5] pt-24 pb-20">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <h1 className="font-serif text-3xl sm:text-4xl font-bold text-navy mb-6">
          My Order History
        </h1>

        {/* Filter Tabs */}
        <div className="flex space-x-2 border-b border-cream pb-4 mb-8 overflow-x-auto text-xs font-bold">
          {['all', 'pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'].map((st) => (
            <button
              key={st}
              onClick={() => setFilterStatus(st)}
              className={`px-4 py-2 rounded-full capitalize transition ${
                filterStatus === st ? 'bg-navy text-cream shadow-sm' : 'bg-white text-navy border border-cream hover:bg-cream'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        {/* Orders List */}
        {loading ? (
          <div className="space-y-4">
            {[1, 2].map((n) => (
              <div key={n} className="h-40 bg-gray-200 animate-pulse rounded-2xl" />
            ))}
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="text-center py-16 bg-white rounded-3xl border border-cream">
            <FiPackage className="w-12 h-12 text-rose mx-auto mb-3" />
            <h3 className="font-serif font-bold text-xl text-navy">No Orders Found</h3>
            <p className="text-xs text-gray-500 mt-1 mb-6">You haven't placed any orders yet.</p>
            <Link
              to="/products"
              className="px-6 py-2.5 bg-navy text-cream font-bold text-xs rounded-full uppercase tracking-wider hover:bg-rose-dark transition"
            >
              Start Shopping
            </Link>
          </div>
        ) : (
          <div className="space-y-6">
            {filteredOrders.map((order) => (
              <div
                key={order._id}
                className={`bg-white p-6 rounded-3xl border shadow-sm ${
                  selectedOrderId === order._id ? 'border-rose ring-2 ring-rose/40' : 'border-cream'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-cream gap-2">
                  <div>
                    <span className="font-serif font-bold text-lg text-navy">Order #{order.orderNumber}</span>
                    <p className="text-xs text-gray-400">Placed on {new Date(order.createdAt).toLocaleDateString()}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    {getStatusBadge(order)}
                    <span className="font-serif font-bold text-lg text-navy">₹{order.pricing.total}</span>
                  </div>
                </div>

                {/* Items Thumbnails */}
                <div className="py-4 flex items-center space-x-4 overflow-x-auto">
                  {order.items.map((item, idx) => (
                    <div key={idx} className="flex items-center gap-3 bg-[#faf8f5] p-2.5 rounded-xl border border-cream flex-shrink-0">
                      <img
                        src={item.productImage || 'https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?w=800'}
                        alt={item.productName}
                        className="w-12 h-12 object-cover rounded-lg"
                      />
                      <div>
                        <p className="font-bold text-xs text-navy line-clamp-1 max-w-[140px]">{item.productName}</p>
                        <p className="text-[11px] text-gray-400">Qty: {item.quantity} • ₹{item.unitPrice}</p>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Progress Tracker Strip */}
                <div className="pt-4 border-t border-cream flex items-center justify-between text-xs">
                  <div className="flex items-center space-x-2 text-gray-500">
                    <span>Payment: <strong className="uppercase text-navy">{order.payment.method} ({order.payment.status})</strong></span>
                  </div>

                  <div className="flex gap-3">
                    {paymentConfig.mode === 'mock' && order.status === 'pending' && order.payment?.status === 'pending' && (
                      <button
                        onClick={() =>
                          setActiveDemoOrderId(activeDemoOrderId === order._id ? null : order._id)
                        }
                        className="text-xs px-3 py-1 bg-amber-100 text-amber-900 rounded-full font-bold hover:bg-amber-200 transition"
                      >
                        {activeDemoOrderId === order._id ? 'Hide Demo Payment' : 'Pay (Demo)'}
                      </button>
                    )}
                    {['pending', 'confirmed'].includes(order.status) && (
                      <button
                        onClick={() => handleCancelOrder(order._id)}
                        className="text-xs text-red-600 font-bold hover:underline"
                      >
                        Cancel Order
                      </button>
                    )}
                  </div>
                </div>

                {activeDemoOrderId === order._id && paymentConfig.mode === 'mock' && (
                  <div className="mt-4">
                    <DemoPaymentPanel
                      order={order}
                      onComplete={() => {
                        setActiveDemoOrderId(null);
                        fetchOrders();
                      }}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default OrderHistoryPage;
