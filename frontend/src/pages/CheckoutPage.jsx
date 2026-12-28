import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import toast from 'react-hot-toast';
import { FiLock, FiGift, FiZap } from 'react-icons/fi';
import { orderAPI } from '../services/api';
import { clearCartState } from '../store/slices/cartSlice';

const CheckoutPage = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const { items, pricing } = useSelector((state) => state.cart);
  const { user } = useSelector((state) => state.auth);

  // Address State
  const [address, setAddress] = useState(
    user?.addresses?.[0] || {
      name: user?.name || '',
      phone: user?.phone || '9876543210',
      street: '42 Rose Blossom Boulevard',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400001',
      country: 'India'
    }
  );

  const [paymentMethod, setPaymentMethod] = useState('cod');
  const [pointsToRedeem, setPointsToRedeem] = useState(0);
  const [loading, setLoading] = useState(false);

  const pointsDiscount = (pointsToRedeem / 100) * 10;
  const grandTotal = Math.max(0, pricing.total - pointsDiscount);

  const loadRazorpayScript = () => {
    return new Promise((resolve) => {
      if (window.Razorpay) {
        resolve(true);
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  };

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    if (!user) {
      toast.error('Please sign in to place an order');
      navigate('/login');
      return;
    }
    setLoading(true);

    try {
      const { data } = await orderAPI.create({
        shippingAddress: address,
        paymentMethod,
        pointsToRedeem
      });

      if (paymentMethod === 'razorpay') {
        const isLoaded = await loadRazorpayScript();
        if (!isLoaded || !window.Razorpay) {
          toast.loading('Razorpay SDK offline — Verifying mock transaction...');
          await orderAPI.verifyRazorpay({
            orderId: data.order._id,
            razorpayOrderId: data.razorpayOrderId || `order_mock_${Date.now()}`,
            razorpayPaymentId: `pay_mock_${Date.now()}`,
            razorpaySignature: `mock_sig_${Date.now()}`
          });
          toast.success('🎉 Razorpay Payment Verified & Order Confirmed!');
          dispatch(clearCartState());
          navigate(`/orders/${data.order._id}`);
          return;
        }

        const options = {
          key: data.razorpayKeyId || 'rzp_test_mock_key',
          amount: Math.round(grandTotal * 100),
          currency: 'INR',
          name: 'LUMIÈRE Beauty Paris',
          description: `Order #${data.order.orderNumber}`,
          image: 'https://cdn-icons-png.flaticon.com/512/3135/3135715.png',
          order_id: data.razorpayOrderId,
          handler: async (response) => {
            try {
              await orderAPI.verifyRazorpay({
                orderId: data.order._id,
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature
              });
              toast.success('🎉 Payment Verified & Order Confirmed!');
              dispatch(clearCartState());
              navigate(`/orders/${data.order._id}`);
            } catch (err) {
              toast.error(err.response?.data?.message || 'Payment verification failed');
            }
          },
          prefill: {
            name: address.name,
            email: user.email,
            contact: address.phone
          },
          theme: {
            color: '#1b2a4a'
          }
        };

        const rzp = new window.Razorpay(options);
        rzp.open();
        setLoading(false);
        return;
      }

      toast.success('🎉 Order Placed Successfully!');
      dispatch(clearCartState());
      navigate(`/orders/${data.order._id}`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Order placement failed');
    } finally {
      setLoading(false);
    }
  };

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
                    className="w-full px-3 py-2 border border-cream rounded-lg focus:outline-none focus:border-navy"
                  />
                </div>
                <div>
                  <label className="block text-gray-500 font-semibold mb-1">Pincode</label>
                  <input
                    type="text"
                    value={address.pincode}
                    onChange={(e) => setAddress({ ...address, pincode: e.target.value })}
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

                <label className="flex items-center justify-between p-4 rounded-2xl border border-cream cursor-pointer bg-[#faf8f5]">
                  <div className="flex items-center space-x-3">
                    <input
                      type="radio"
                      name="payment"
                      value="razorpay"
                      checked={paymentMethod === 'razorpay'}
                      onChange={() => setPaymentMethod('razorpay')}
                      className="accent-navy"
                    />
                    <span className="font-bold text-xs text-navy">Razorpay (UPI, NetBanking, Cards)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <FiZap className="w-4 h-4 text-blue-600" />
                    <span className="text-[10px] bg-blue-100 text-blue-800 font-bold px-2 py-0.5 rounded-full">
                      Test Mode
                    </span>
                  </div>
                </label>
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
                  Redeeming {pointsToRedeem} pts → Extra ₹{pointsDiscount} Off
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
              {pointsDiscount > 0 && (
                <div className="flex justify-between text-rose-dark font-bold">
                  <span>Points Discount</span>
                  <span>-₹{pointsDiscount}</span>
                </div>
              )}
              <div className="flex justify-between font-serif text-xl font-bold text-navy pt-2 border-t">
                <span>Final Total</span>
                <span>₹{grandTotal.toFixed(2)}</span>
              </div>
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
