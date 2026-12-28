import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import { FiX, FiTrash2, FiPlus, FiMinus, FiShoppingBag, FiTag } from 'react-icons/fi';
import { toggleCartDrawer } from '../../store/slices/uiSlice';
import {
  removeFromCartServer,
  updateCartQtyServer,
  applyCartCouponThunk,
  removeCartCouponThunk
} from '../../store/slices/cartSlice';

const CartDrawer = () => {
  const [couponCode, setCouponCode] = useState('');

  const dispatch = useDispatch();
  const navigate = useNavigate();

  const { cartDrawerOpen } = useSelector((state) => state.ui);
  const { items, pricing, coupon } = useSelector((state) => state.cart);
  const { user } = useSelector((state) => state.auth);

  const handleQtyChange = (item, newQty) => {
    if (newQty < 1) return;
    if (user) {
      dispatch(updateCartQtyServer({ itemId: item._id, quantity: newQty }));
    }
  };

  const handleRemove = (itemId) => {
    if (user) {
      dispatch(removeFromCartServer(itemId));
      toast.success('Item removed from cart');
    }
  };

  const handleApplyCoupon = (e) => {
    e.preventDefault();
    if (!couponCode.trim()) return;
    dispatch(applyCartCouponThunk(couponCode.trim()))
      .unwrap()
      .then((res) => {
        toast.success(res.message);
        setCouponCode('');
      })
      .catch((err) => toast.error(err));
  };

  const handleRemoveCoupon = () => {
    dispatch(removeCartCouponThunk());
    toast.success('Coupon removed');
  };

  const handleCheckout = () => {
    dispatch(toggleCartDrawer(false));
    navigate('/checkout');
  };

  return (
    <AnimatePresence>
      {cartDrawerOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => dispatch(toggleCartDrawer(false))}
            className="absolute inset-0 bg-black/60 backdrop-blur-xs"
          />

          <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 220 }}
              className="w-screen max-w-md bg-white shadow-2xl flex flex-col justify-between"
            >
              {/* Header */}
              <div className="p-6 border-b border-cream flex items-center justify-between bg-navy text-cream">
                <div className="flex items-center gap-2">
                  <FiShoppingBag className="w-5 h-5 text-rose" />
                  <h2 className="font-serif text-xl font-bold tracking-wide">Your Shopping Cart</h2>
                </div>
                <button
                  onClick={() => dispatch(toggleCartDrawer(false))}
                  className="p-1 hover:text-rose transition"
                >
                  <FiX className="w-6 h-6" />
                </button>
              </div>

              {/* Items List */}
              <div className="flex-1 overflow-y-auto p-6 space-y-4">
                {items.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center py-12">
                    <div className="w-20 h-20 bg-cream/50 rounded-full flex items-center justify-center mb-4">
                      <FiShoppingBag className="w-10 h-10 text-rose-dark" />
                    </div>
                    <h3 className="font-serif text-xl font-bold text-navy mb-2">Your Bag is Empty</h3>
                    <p className="text-xs text-gray-500 max-w-xs mb-6">
                      Explore our Parisian beauty collections and pamper yourself today.
                    </p>
                    <button
                      onClick={() => {
                        dispatch(toggleCartDrawer(false));
                        navigate('/products');
                      }}
                      className="px-6 py-3 bg-navy text-cream font-bold text-xs rounded-full uppercase tracking-wider hover:bg-rose-dark transition shadow-md"
                    >
                      Start Shopping
                    </button>
                  </div>
                ) : (
                  items.map((item) => (
                    <div
                      key={item._id}
                      className="flex items-center gap-4 p-3 bg-[#faf8f5] rounded-xl border border-cream/60"
                    >
                      <img
                        src={item.product?.images?.[0]?.url || 'https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?w=800'}
                        alt={item.product?.name}
                        className="w-16 h-16 object-cover rounded-lg border border-cream"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs text-gold uppercase tracking-wider font-semibold">
                          {item.product?.brand}
                        </p>
                        <h4 className="font-serif font-bold text-navy text-sm truncate">
                          {item.product?.name}
                        </h4>
                        <p className="text-[11px] text-gray-500">
                          Variant: {item.variant?.name}
                        </p>

                        <div className="flex items-center justify-between mt-2">
                          {/* Qty Stepper */}
                          <div className="flex items-center border border-gray-200 rounded-md bg-white">
                            <button
                              onClick={() => handleQtyChange(item, item.quantity - 1)}
                              className="p-1 text-navy hover:text-rose transition"
                            >
                              <FiMinus className="w-3 h-3" />
                            </button>
                            <span className="px-2 text-xs font-semibold">{item.quantity}</span>
                            <button
                              onClick={() => handleQtyChange(item, item.quantity + 1)}
                              className="p-1 text-navy hover:text-rose transition"
                            >
                              <FiPlus className="w-3 h-3" />
                            </button>
                          </div>

                          <span className="font-semibold text-navy text-sm">
                            ₹{item.subtotal?.toFixed(2)}
                          </span>
                        </div>
                      </div>

                      <button
                        onClick={() => handleRemove(item._id)}
                        className="p-2 text-gray-400 hover:text-red-500 transition"
                      >
                        <FiTrash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>

              {/* Coupon & Summary Footer */}
              {items.length > 0 && (
                <div className="p-6 border-t border-cream bg-[#faf8f5] space-y-4">
                  {/* Coupon Form */}
                  {coupon ? (
                    <div className="flex items-center justify-between p-2.5 bg-green-50 border border-green-200 rounded-lg text-xs text-green-800">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <FiTag className="w-4 h-4 text-green-600" />
                        <span>Code '{coupon.code}' Applied</span>
                      </div>
                      <button
                        onClick={handleRemoveCoupon}
                        className="text-red-600 hover:underline font-bold text-[11px]"
                      >
                        Remove
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleApplyCoupon} className="flex gap-2">
                      <input
                        type="text"
                        placeholder="Coupon Code (e.g. WELCOME10)"
                        value={couponCode}
                        onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                        className="flex-1 px-3 py-2 text-xs border border-gray-200 rounded-lg uppercase focus:outline-none focus:border-navy"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 bg-navy text-cream font-bold text-xs rounded-lg hover:bg-rose-dark transition"
                      >
                        Apply
                      </button>
                    </form>
                  )}

                  {/* Price Breakdown */}
                  <div className="space-y-1.5 text-xs text-gray-600 pt-2 border-t border-gray-200">
                    <div className="flex justify-between">
                      <span>Subtotal</span>
                      <span>₹{pricing.subtotal?.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Shipping Fee</span>
                      <span>{pricing.shippingFee === 0 ? 'FREE' : `₹${pricing.shippingFee}`}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>GST Tax (18%)</span>
                      <span>₹{pricing.taxAmount?.toFixed(2)}</span>
                    </div>
                    {pricing.discountAmount > 0 && (
                      <div className="flex justify-between text-rose-dark font-semibold">
                        <span>Discount Applied</span>
                        <span>-₹{pricing.discountAmount?.toFixed(2)}</span>
                      </div>
                    )}
                    <div className="flex justify-between font-serif text-base font-bold text-navy pt-2 border-t">
                      <span>Total</span>
                      <span>₹{pricing.total?.toFixed(2)}</span>
                    </div>
                  </div>

                  {/* Checkout CTA */}
                  <button
                    onClick={handleCheckout}
                    className="w-full py-3.5 bg-rose text-navy font-bold text-xs uppercase tracking-widest rounded-full hover:bg-rose-dark transition shadow-lg text-center block"
                  >
                    Proceed to Checkout
                  </button>
                </div>
              )}
            </motion.div>
          </div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default CartDrawer;
