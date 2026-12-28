import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import toast from 'react-hot-toast';
import { FiUser, FiMapPin, FiHeart, FiPlus, FiTrash2, FiAlertTriangle, FiX } from 'react-icons/fi';
import ProductCard from '../components/common/ProductCard';
import { authAPI } from '../services/api';
import { fetchCurrentUser, clearSession } from '../store/slices/authSlice';
import { clearCartState } from '../store/slices/cartSlice';
import { fetchWishlist } from '../store/slices/wishlistSlice';

const ProfilePage = () => {
  const [searchParams] = useSearchParams();
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState(searchParams.get('tab') || 'profile');
  const { user } = useSelector((state) => state.auth);
  const { items: wishlistItems } = useSelector((state) => state.wishlist);

  // Address modal form
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [addressData, setAddressData] = useState({ label: 'Home', street: '', city: '', state: '', pincode: '' });

  // Deactivate account confirmation modal
  const [showDeactivateModal, setShowDeactivateModal] = useState(false);
  const [deactivatePassword, setDeactivatePassword] = useState('');
  const [deactivateError, setDeactivateError] = useState('');
  const [deactivating, setDeactivating] = useState(false);

  useEffect(() => {
    dispatch(fetchWishlist());
  }, [dispatch]);

  const handleAddAddress = async (e) => {
    e.preventDefault();
    try {
      await authAPI.addAddress(addressData);
      toast.success('Address saved successfully');
      dispatch(fetchCurrentUser());
      setShowAddressForm(false);
      setAddressData({ label: 'Home', street: '', city: '', state: '', pincode: '' });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to add address');
    }
  };

  const handleDeleteAddress = async (addrId) => {
    try {
      await authAPI.deleteAddress(addrId);
      toast.success('Address removed');
      dispatch(fetchCurrentUser());
    } catch (err) {
      toast.error('Failed to remove address');
    }
  };

  const handleOpenDeactivateModal = () => {
    setDeactivatePassword('');
    setDeactivateError('');
    setShowDeactivateModal(true);
  };

  const handleCloseDeactivateModal = () => {
    if (deactivating) return;
    setShowDeactivateModal(false);
    setDeactivatePassword('');
    setDeactivateError('');
  };

  const handleDeactivateAccount = async (e) => {
    e.preventDefault();
    if (!deactivatePassword) {
      setDeactivateError('Please enter your current password.');
      return;
    }

    setDeactivating(true);
    setDeactivateError('');
    try {
      await authAPI.deactivateAccount(deactivatePassword);
      setShowDeactivateModal(false);
      dispatch(clearCartState());
      dispatch(clearSession());
      toast.success('Your account has been deactivated.');
      navigate('/login');
    } catch (err) {
      setDeactivateError(err.response?.data?.message || 'Failed to deactivate account');
    } finally {
      setDeactivating(false);
    }
  };

  if (!user) return null;

  return (
    <div className="min-h-screen bg-[#faf8f5] pt-24 pb-20">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header Profile Box */}
        <div className="bg-navy text-cream p-8 rounded-3xl border border-rose/30 shadow-xl flex items-center justify-between mb-8">
          <div className="flex items-center space-x-4">
            <img
              src={
                user.avatar ||
                `https://ui-avatars.com/api/?name=${encodeURIComponent(user.name)}&background=e8b4b8&color=1a1a2e`
              }
              alt={user.name}
              className="w-16 h-16 rounded-full object-cover border-2 border-rose"
            />
            <div>
              <h2 className="font-serif font-bold text-2xl text-cream">{user.name}</h2>
              <p className="text-xs text-gray-300">{user.email}</p>
            </div>
          </div>

          <div className="bg-cream/15 px-4 py-2 rounded-2xl border border-white/10 text-right">
            <span className="text-[10px] text-gold uppercase tracking-widest block font-bold">Lumière Points</span>
            <span className="font-serif text-2xl font-bold text-rose">🌟 {user.points || 0}</span>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex space-x-4 border-b border-cream pb-4 mb-8 text-xs font-bold">
          <button
            onClick={() => setActiveTab('profile')}
            className={`flex items-center gap-2 px-4 py-2 rounded-full transition ${
              activeTab === 'profile' ? 'bg-navy text-cream' : 'bg-white text-navy border border-cream'
            }`}
          >
            <FiUser /> Profile Info
          </button>
          <button
            onClick={() => setActiveTab('addresses')}
            className={`flex items-center gap-2 px-4 py-2 rounded-full transition ${
              activeTab === 'addresses' ? 'bg-navy text-cream' : 'bg-white text-navy border border-cream'
            }`}
          >
            <FiMapPin /> Addresses
          </button>
          <button
            onClick={() => setActiveTab('wishlist')}
            className={`flex items-center gap-2 px-4 py-2 rounded-full transition ${
              activeTab === 'wishlist' ? 'bg-navy text-cream' : 'bg-white text-navy border border-cream'
            }`}
          >
            <FiHeart /> Wishlist ({wishlistItems.length})
          </button>
        </div>

        {/* Tab Content */}
        {activeTab === 'profile' && (
          <div className="space-y-6">
            <div className="bg-white p-6 sm:p-8 rounded-3xl border border-cream shadow-sm space-y-4 text-xs">
              <h3 className="font-serif font-bold text-xl text-navy">Personal Details</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <span className="text-gray-400 font-semibold block">Full Name</span>
                  <span className="font-bold text-navy text-sm">{user.name}</span>
                </div>
                <div>
                  <span className="text-gray-400 font-semibold block">Email</span>
                  <span className="font-bold text-navy text-sm">{user.email}</span>
                </div>
                <div>
                  <span className="text-gray-400 font-semibold block">Phone</span>
                  <span className="font-bold text-navy text-sm">{user.phone || 'Not provided'}</span>
                </div>
                <div>
                  <span className="text-gray-400 font-semibold block">Member Status</span>
                  <span className="font-bold text-gold uppercase text-xs">VIP Club Member</span>
                </div>
              </div>
            </div>

            {/* Account Settings / Danger Zone */}
            <div className="bg-white p-6 sm:p-8 rounded-3xl border border-red-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h3 className="font-serif font-bold text-xl text-navy flex items-center gap-2">
                  <FiAlertTriangle className="text-red-500" /> Account Settings
                </h3>
                <p className="text-xs text-gray-500 max-w-xl">
                  Deactivating your account signs you out immediately on all devices. Your order history is kept safely, and only an admin can reactivate your account.
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenDeactivateModal}
                className="px-5 py-2.5 bg-red-50 text-red-700 border border-red-200 font-bold text-xs uppercase tracking-wider rounded-full hover:bg-red-600 hover:text-white transition whitespace-nowrap"
              >
                Deactivate my account
              </button>
            </div>
          </div>
        )}

        {activeTab === 'addresses' && (
          <div className="space-y-6">
            <div className="flex justify-between items-center">
              <h3 className="font-serif font-bold text-xl text-navy">Saved Addresses</h3>
              <button
                onClick={() => setShowAddressForm(!showAddressForm)}
                className="flex items-center gap-1 px-4 py-2 bg-navy text-cream font-bold text-xs rounded-full hover:bg-rose-dark transition"
              >
                <FiPlus /> Add New Address
              </button>
            </div>

            {showAddressForm && (
              <form onSubmit={handleAddAddress} className="bg-white p-6 rounded-3xl border border-cream space-y-3 text-xs">
                <input
                  type="text"
                  placeholder="Address Label (e.g. Home, Office)"
                  value={addressData.label}
                  onChange={(e) => setAddressData({ ...addressData, label: e.target.value })}
                  required
                  className="w-full px-3 py-2 border rounded-lg"
                />
                <input
                  type="text"
                  placeholder="Street Address"
                  value={addressData.street}
                  onChange={(e) => setAddressData({ ...addressData, street: e.target.value })}
                  required
                  className="w-full px-3 py-2 border rounded-lg"
                />
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder="City"
                    value={addressData.city}
                    onChange={(e) => setAddressData({ ...addressData, city: e.target.value })}
                    required
                    className="px-3 py-2 border rounded-lg"
                  />
                  <input
                    type="text"
                    placeholder="State"
                    value={addressData.state}
                    onChange={(e) => setAddressData({ ...addressData, state: e.target.value })}
                    required
                    className="px-3 py-2 border rounded-lg"
                  />
                  <input
                    type="text"
                    placeholder="Pincode"
                    value={addressData.pincode}
                    onChange={(e) => setAddressData({ ...addressData, pincode: e.target.value })}
                    required
                    className="px-3 py-2 border rounded-lg"
                  />
                </div>
                <button type="submit" className="px-6 py-2 bg-rose text-navy font-bold rounded-full">
                  Save Address
                </button>
              </form>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {user.addresses?.map((addr) => (
                <div key={addr._id} className="bg-white p-5 rounded-2xl border border-cream shadow-sm relative text-xs">
                  <span className="font-bold text-navy uppercase text-[10px] bg-cream px-2 py-0.5 rounded">
                    {addr.label}
                  </span>
                  <p className="font-semibold text-navy mt-2">{addr.street}</p>
                  <p className="text-gray-500">{addr.city}, {addr.state} - {addr.pincode}</p>
                  <button
                    onClick={() => handleDeleteAddress(addr._id)}
                    className="absolute top-4 right-4 text-red-500 hover:text-red-700"
                  >
                    <FiTrash2 />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'wishlist' && (
          <div>
            {wishlistItems.length === 0 ? (
              <div className="text-center py-16 bg-white rounded-3xl border border-cream">
                <FiHeart className="w-12 h-12 text-rose mx-auto mb-2" />
                <p className="text-xs text-gray-500 font-bold">Your wishlist is currently empty.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {wishlistItems.map((prod) => (
                  <ProductCard key={prod._id || prod} product={prod} />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Deactivate Account Confirmation Dialog */}
      {showDeactivateModal && (
        <div
          className="fixed inset-0 z-50 bg-navy/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="deactivate-modal-title"
        >
          <div className="bg-white w-full max-w-md rounded-3xl border border-cream shadow-2xl p-6 sm:p-8 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="deactivate-modal-title" className="font-serif font-bold text-2xl text-navy">
                  Deactivate your account?
                </h3>
                <p className="text-xs text-gray-500 mt-1">
                  Your profile and past orders will <strong>not</strong> be deleted, but you will be signed out everywhere and only an admin can reactivate your account.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCloseDeactivateModal}
                disabled={deactivating}
                className="text-gray-400 hover:text-navy p-1"
                aria-label="Close dialog"
              >
                <FiX className="w-5 h-5" />
              </button>
            </div>

            {deactivateError && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">
                {deactivateError}
              </div>
            )}

            <form onSubmit={handleDeactivateAccount} className="space-y-4 text-xs">
              <div>
                <label htmlFor="deactivate-password" className="block text-navy font-bold mb-1">
                  Enter your current password to confirm
                </label>
                <input
                  id="deactivate-password"
                  type="password"
                  value={deactivatePassword}
                  onChange={(e) => setDeactivatePassword(e.target.value)}
                  required
                  autoFocus
                  placeholder="Current password"
                  className="w-full px-4 py-3 border border-cream rounded-xl focus:outline-none focus:border-red-400 text-navy"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleCloseDeactivateModal}
                  disabled={deactivating}
                  className="px-5 py-2.5 bg-cream/60 text-navy font-bold rounded-full hover:bg-cream transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={deactivating}
                  className="px-5 py-2.5 bg-red-600 text-white font-bold rounded-full hover:bg-red-700 transition disabled:opacity-60"
                >
                  {deactivating ? 'Deactivating...' : 'Confirm Deactivation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProfilePage;
