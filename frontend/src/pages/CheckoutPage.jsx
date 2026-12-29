import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import toast from 'react-hot-toast';
import { FiLock, FiGift, FiAlertCircle, FiTag, FiX } from 'react-icons/fi';
import { orderAPI, couponAPI, paymentAPI } from '../services/api';
import DemoPaymentPanel from '../components/common/DemoPaymentPanel';
import {
  clearCartState,
  applyCartCouponThunk,
  removeCartCouponThunk
} from '../store/slices/cartSlice';

const CheckoutPage = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const { items, pricing, coupon } = useSelector((state) => state.cart);
  const { user } = useSelector((state) => state.auth);

  const [publicCoupons, setPublicCoupons] = useState([]);
  const [couponInput, setCouponInput] = useState('');
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [paymentConfig, setPaymentConfig] = useState({ mode: 'disabled', isDemo: false, label: '' });
  const [pendingDemoOrder, setPendingDemoOrder] = useState(null);

  useEffect(() => {
    couponAPI
      .getPublic()
      .then((res) => setPublicCoupons(res.data.coupons || []))
      .catch(() => setPublicCoupons([]));
    paymentAPI
      .getConfig()
      .then((res) => {
        setPaymentConfig(res.data);
        if (res.data.mode === 'mock') {
          setPaymentMethod('mock');
        }
      })
      .catch(() => {});
  }, []);

  const handleApplyCoupon = async (code) => {
    const clean = (code || '').trim().toUpperCase();
    if (!clean) return;
    setApplyingCoupon(true);
    try {
      const res = await dispatch(applyCartCouponThunk(clean)).unwrap();
      toast.success(res.message || `Coupon '${clean}' applied!`);
      setCouponInput('');
    } catch (err) {
      toast.error(err || 'Could not apply coupon');
    } finally {
      setApplyingCoupon(false);
    }
  };

  const handleRemoveCoupon = async () => {
    try {
      await dispatch(removeCartCouponThunk()).unwrap();
      toast.success('Coupon removed');
    } catch (err) {
      toast.error(err || 'Could not remove coupon');
    }
  };

  const defaultAddr = user?.addresses?.[0];
  const [address, setAddress] = useState({
    name: defaultAddr?.name || user?.name || '',
    phone: defaultAddr?.phone || user?.phone || '',
    street: defaultAddr?.street || '',
    city: defaultAddr?.city || '',
    state: defaultAddr?.state || '',
    pincode: defaultAddr?.pincode || ''
  });

  const [paymentMethod, setPaymentMethod] = useState('cod');
  const [pointsToRedeem, setPointsToRedeem] = useState(0);
  const [loading, setLoading] = useState(false);

  // Preview only — final totals are ALWAYS calculated on the server
  const pointsDiscountPreview = (pointsToRedeem / 100) * 10;
  const estimatedTotal = Math.max(0, (pricing.total || 0) - pointsDiscountPreview);

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    if (!user) {
      toast.error('Please sign in to place an order');
      navigate('/login');
      return;
    }
    if (pendingDemoOrder) {
    return (
      <div className="min-h-screen bg-[#faf8f5] pt-28 pb-20 px-4">
        <div className="max-w-2xl mx-auto">
          <DemoPaymentPanel
            order={pendingDemoOrder}
            onComplete={(updatedOrder) => {
              navigate(`/orders/${updatedOrder._id}`);
            }}
          />
        </div>
      </div>
    );
  }

  if (items.length === 0) {
      toast.error('Your cart is empty');
      return;
    }

    setLoading(true);
    try {
      const { data } = await orderAPI.create({
        shippingAddress: address,
        paymentMethod,
        pointsToRedeem
      });

      dispatch(clearCartState());

      if (paymentMethod === 'mock' && paymentConfig.mode === 'mock') {
        setPendingDemoOrder(data.order);
        toast.success(`Order #${data.order.orderNumber} created — complete demo payment below.`);
        return;
      }

      toast.success(`Order #${data.order.orderNumber} placed — pending payment!`);
      navigate(`/orders/${data.order._id}`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Order placement failed');
    } finally {
      setLoading(false);
    }
  };

  if (pendingDemoOrder) {
    return (
      <div className="min-h-screen bg-[#faf8f5] pt-28 pb-20 px-4">
        <div className="max-w-2xl mx-auto">
          <DemoPaymentPanel
            order={pendingDemoOrder}
            onComplete={(updatedOrder) => {
              navigate(`/orders/${updatedOrder._id}`);
            }}
          />
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="min-h-screen bg-[#faf8f5] pt-28 pb-20 flex items-center justify-center px-4">
        <div className="bg-white p-10 rounded-3xl border border-cream text-center max-w-md w-full shadow-sm">
          <h2 className="font-serif text-2xl font-bold text-navy mb-2">Your cart is empty</h2>
          <p className="text-xs text-gray-500 mb-6">Add some beauty products before checking out.</p>
          <Link
            to="/products"
            className="inline-block px-6 py-3 bg-navy text-cream font-bold text-xs uppercase tracking-wider rounded-full hover:bg-rose-dark transition"
          >
            Browse Products
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#faf8f5] pt-24 pb-20">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <h1 className="font-serif text-3xl sm:text-4xl font-bold text-navy mb-8">
          Express Checkout
        </h1>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Left Steps Column */}
          <div className="lg:col-span-2 space-y-6">
            {/* Step 1: Shipping Address */}
            <div className="bg-white p-6 rounded-3xl border border-cream shadow-sm">
              <div className="flex items-center space-x-3 mb-4">
                <span className="w-8 h-8 rounded-full bg-navy text-cream flex items-center justify-center font-bold text-xs">
                  1
                </span>
                <h3 className="font-serif font-bold text-xl text-navy">Shipping Address</h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block text-gray-500 font-semibold mb-1">Full Name</label>
                  <input
                    type="text"
                    value={address.name}
                    onChange={(e) => setAddress({ ...address, name: e.target.value })}
                    className="w-full px-3 py-2 border border-cream rounded-lg focus:outline-none focus:border-navy"
                  />
                </div>
                <div>
                  <label className="block text-gray-500 font-semibold mb-1">Phone Number</label>
                  <input
                    type="text"
                    value={address.phone}
                    onChange={(e) => setAddress({ ...address, phone: e.target.value })}
                    className="w-full px-3 py-2 border border-cream rounded-lg focus:outline-none focus:border-navy"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-gray-500 font-semibold mb-1">Street Address</label>
                  <input
                    type="text"
                    value={address.street}
                    onChange={(e) => setAddress({ ...address, street: e.target.value })}
                    className="w-full px-3 py-2 border border-cream rounded-lg focus:outline-none focus:border-navy"
                  />
                </div>
                <div>
                  <label className="block text-gray-500 font-semibold mb-1">City</label>
                  <input
                    type="text"
                    value={address.city}
                    onChange={(e) => setAddress({ ...address, city: e.target.value })}
                    required
                    className="w-full px-3 py-2 border border-cream rounded-lg focus:outline-none focus:border-navy"
                  />
                </div>
                <div>
                  <label className="block text-gray-500 font-semibold mb-1">State</label>
                  <input
                    type="text"
                    value={address.state}
                    onChange={(e) => setAddress({ ...address, state: e.target.value })}
                    required
                    className="w-full px-3 py-2 border border-cream rounded-lg focus:outline-none focus:border-navy"
                  />
                </div>
                <div>
                  <label className="block text-gray-500 font-semibold mb-1">Pincode</label>
                  <input
                    type="text"
                    value={address.pincode}
                    onChange={(e) => setAddress({ ...address, pincode: e.target.value })}
                    required
                    className="w-full px-3 py-2 border border-cream rounded-lg focus:outline-none focus:border-navy"
                  />
                </div>
              </div>
            </div>

            {/* Step 2: Payment Method */}
            <div className="bg-white p-6 rounded-3xl border border-cream shadow-sm">
              <div className="flex items-center space-x-3 mb-4">
                <span className="w-8 h-8 rounded-full bg-navy text-cream flex items-center justify-center font-bold text-xs">
                  2
                </span>
                <h3 className="font-serif font-bold text-xl text-navy">Payment Method</h3>
              </div>

              <div className="space-y-3">
                <label className="flex items-center justify-between p-4 rounded-2xl border border-cream cursor-pointer bg-[#faf8f5]">
                  <div className="flex items-center space-x-3">
                    <input
                      type="radio"
                      name="payment"
                      value="cod"
                      checked={paymentMethod === 'cod'}
                      onChange={() => setPaymentMethod('cod')}
                      className="accent-navy"
                    />
                    <span className="font-bold text-xs text-navy">Cash on Delivery (COD)</span>
                  </div>
                  <span className="text-[10px] bg-green-100 text-green-800 font-bold px-2 py-0.5 rounded-full">
                    No Extra Fee
                  </span>
                </label>

                {paymentConfig.mode === 'mock' && (
                  <label className="flex items-center justify-between p-4 rounded-2xl border border-gold/60 cursor-pointer bg-amber-50/50">
                    <div className="flex items-center space-x-3">
                      <input
                        type="radio"
                        name="payment"
                        value="mock"
                        checked={paymentMethod === 'mock'}
                        onChange={() => setPaymentMethod('mock')}
                        className="accent-navy"
                      />
                      <div>
                        <span className="font-bold text-xs text-navy block">
                          Demo payment, no real money
                        </span>
                        <span className="text-[10px] text-amber-800">
                          Test Simulate success, Simulate failure, or Cancel (auto-disabled in production)
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <FiAlertCircle className="w-4 h-4 text-amber-600" />
                      <span className="text-[10px] bg-amber-100 text-amber-900 font-bold px-2 py-0.5 rounded-full whitespace-nowrap">
                        Demo Only
                      </span>
                    </div>
                  </label>
                )}
              </div>
            </div>

            {/* Loyalty Points Redemption Slider */}
            {user && user.points > 0 && (
              <div className="bg-cream/40 p-6 rounded-3xl border border-cream">
                <div className="flex items-center gap-2 mb-2">
                  <FiGift className="w-5 h-5 text-gold" />
                  <h4 className="font-serif font-bold text-lg text-navy">Redeem Loyalty Points</h4>
                </div>
                <p className="text-xs text-gray-600 mb-3">
                  You have <span className="font-bold text-navy">{user.points} points</span> (100 pts = ₹10 off).
                </p>
                <input
                  type="range"
                  min="0"
                  max={user.points}
                  step="50"
                  value={pointsToRedeem}
                  onChange={(e) => setPointsToRedeem(Number(e.target.value))}
                  className="w-full accent-rose"
                />
                <p className="text-xs text-rose-dark font-bold mt-1">
                  Redeeming {pointsToRedeem} pts → Extra ₹{pointsDiscountPreview} Off
                </p>
              </div>
            )}
          </div>

          {/* Right Summary Column */}
          <div className="bg-white p-6 rounded-3xl border border-cream shadow-sm h-fit space-y-4">
            <h3 className="font-serif font-bold text-xl text-navy pb-3 border-b border-cream">
              Order Summary
            </h3>

            <div className="max-h-60 overflow-y-auto space-y-3 pr-1">
              {items.map((item) => (
                <div key={item._id} className="flex justify-between items-center text-xs">
                  <div>
                    <p className="font-bold text-navy truncate max-w-[180px]">{item.product?.name}</p>
                    <p className="text-gray-400">Qty: {item.quantity}</p>
                  </div>
                  <span className="font-bold text-navy">₹{item.subtotal?.toFixed(2)}</span>
                </div>
              ))}
            </div>

            {/* Available Public Coupons */}
            <div className="pt-3 border-t border-cream space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-navy">
                <FiTag className="text-gold" /> Coupons & Offers
              </div>

              {coupon ? (
                <div className="flex items-center justify-between p-2.5 rounded-xl bg-green-50 border border-green-200 text-xs">
                  <span className="font-bold text-green-800">
                    {coupon.code} applied (-₹{(pricing.couponDiscount || 0).toFixed(2)})
                  </span>
                  <button
                    type="button"
                    onClick={handleRemoveCoupon}
                    className="text-red-600 font-bold hover:underline flex items-center gap-1"
                  >
                    <FiX className="w-3.5 h-3.5" /> Remove
                  </button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Enter coupon code"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    className="flex-1 px-3 py-2 text-xs border border-cream rounded-lg uppercase focus:outline-none focus:border-navy"
                  />
                  <button
                    type="button"
                    disabled={applyingCoupon || !couponInput.trim()}
                    onClick={() => handleApplyCoupon(couponInput)}
                    className="px-4 py-2 bg-navy text-cream text-xs font-bold rounded-lg hover:bg-rose-dark transition disabled:opacity-50"
                  >
                    Apply
                  </button>
                </div>
              )}

              {publicCoupons.length > 0 && !coupon && (
                <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                  {publicCoupons.map((c) => {
                    const meetsMin = (pricing.subtotal || 0) >= (c.minOrderValue || 0);
                    return (
                      <div
                        key={c._id}
                        className="p-2.5 rounded-xl bg-[#faf8f5] border border-cream flex items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="min-w-0">
                          <span className="font-bold text-navy tracking-wide">{c.code}</span>
                          <span className="ml-2 text-gold font-semibold">
                            {c.type === 'percentage' ? `${c.value}% OFF` : `₹${c.value} OFF`}
                          </span>
                          {c.description && <p className="text-gray-500 truncate">{c.description}</p>}
                          <p className="text-[10px] text-gray-400">
                            Min ₹{c.minOrderValue || 0}
                            {c.maxDiscount > 0 ? ` • Max ₹${c.maxDiscount}` : ''}
                            {` • Exp ${new Date(c.expiresAt).toLocaleDateString()}`}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={applyingCoupon || !meetsMin}
                          onClick={() => handleApplyCoupon(c.code)}
                          className="px-3 py-1 bg-rose text-navy font-bold rounded-full hover:bg-rose-dark transition disabled:opacity-40 whitespace-nowrap"
                          title={meetsMin ? 'Apply coupon' : `Add ₹${(c.minOrderValue - (pricing.subtotal || 0)).toFixed(0)} more to use`}
                        >
                          Apply
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-cream space-y-1.5 text-xs text-gray-600">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>₹{pricing.subtotal?.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span>Shipping</span>
                <span>{pricing.shippingFee === 0 ? 'FREE' : `₹${pricing.shippingFee}`}</span>
              </div>
              <div className="flex justify-between">
                <span>GST Tax (18%)</span>
                <span>₹{pricing.taxAmount?.toFixed(2)}</span>
              </div>
              {pricing.couponDiscount > 0 && (
                <div className="flex justify-between text-green-700 font-bold">
                  <span>Coupon ({coupon?.code})</span>
                  <span>-₹{pricing.couponDiscount?.toFixed(2)}</span>
                </div>
              )}
              {pointsDiscountPreview > 0 && (
                <div className="flex justify-between text-rose-dark font-bold">
                  <span>Points Discount</span>
                  <span>-₹{pointsDiscountPreview}</span>
                </div>
              )}
              <div className="flex justify-between font-serif text-xl font-bold text-navy pt-2 border-t">
                <span>Estimated Total</span>
                <span>₹{estimatedTotal.toFixed(2)}</span>
              </div>
              <p className="text-[10px] text-gray-400">Final prices and totals are calculated on the server.</p>
            </div>

            <button
              onClick={handlePlaceOrder}
              disabled={loading}
              className="w-full py-4 bg-rose text-navy font-bold text-xs uppercase tracking-widest rounded-full hover:bg-rose-dark transition shadow-lg flex items-center justify-center gap-2"
            >
              <FiLock className="w-4 h-4" /> Place Order Securely
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CheckoutPage;
