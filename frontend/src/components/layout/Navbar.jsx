import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FiSearch,
  FiShoppingBag,
  FiHeart,
  FiUser,
  FiBell,
  FiMenu,
  FiX,
  FiLogOut,
  FiPackage,
  FiLayout
} from 'react-icons/fi';
import { toggleCartDrawer, toggleSearchModal, toggleMobileMenu } from '../../store/slices/uiSlice';
import { logoutUser } from '../../store/slices/authSlice';
import { clearCartState } from '../../store/slices/cartSlice';
import { fetchNotifications, markNotificationRead } from '../../store/slices/notificationSlice';

const Navbar = () => {
  const [scrolled, setScrolled] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [notifDropdownOpen, setNotifDropdownOpen] = useState(false);

  const dispatch = useDispatch();
  const navigate = useNavigate();

  const { user } = useSelector((state) => state.auth);
  const { items: cartItems } = useSelector((state) => state.cart);
  const { items: wishlistItems } = useSelector((state) => state.wishlist);
  const { notifications, unreadCount } = useSelector((state) => state.notifications);
  const { mobileMenuOpen, compareList } = useSelector((state) => state.ui);

  const totalCartCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);

  useEffect(() => {
    const handleScroll = () => {
      if (window.scrollY > 30) {
        setScrolled(true);
      } else {
        setScrolled(false);
      }
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (user) {
      dispatch(fetchNotifications());
    }
  }, [dispatch, user]);

  const handleLogout = () => {
    dispatch(logoutUser());
    dispatch(clearCartState());
    setUserDropdownOpen(false);
    navigate('/login');
  };

  return (
    <>
      <header
        className={`fixed top-0 left-0 right-0 z-40 transition-all duration-300 ${
          scrolled ? 'bg-white/90 backdrop-blur-md shadow-sm py-3' : 'bg-transparent py-5'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between">
          {/* Mobile Hamburger */}
          <button
            onClick={() => dispatch(toggleMobileMenu())}
            className="lg:hidden p-2 text-navy hover:text-rose transition"
            aria-label="Toggle menu"
          >
            <FiMenu className="w-6 h-6" />
          </button>

          {/* Logo */}
          <Link to="/" className="flex flex-col items-center group">
            <span className="font-serif text-2xl sm:text-3xl font-bold tracking-widest text-navy group-hover:text-rose-dark transition">
              LUMIÈRE
            </span>
            <span className="text-[9px] tracking-[0.3em] uppercase text-gold font-medium -mt-1">
              Paris • Beauty
            </span>
          </Link>

          {/* Desktop Navigation Links */}
          <nav className="hidden lg:flex items-center space-x-8 text-sm font-medium tracking-wide">
            <Link to="/" className="text-navy hover:text-rose-dark transition">
              Home
            </Link>
            <Link to="/products" className="text-navy hover:text-rose-dark transition">
              Shop All
            </Link>
            <Link to="/products?featured=true" className="text-navy hover:text-rose-dark transition">
              Bestsellers
            </Link>
            <Link
              to="/skin-quiz"
              className="text-navy hover:text-rose-dark transition flex items-center gap-1 font-semibold text-rose-dark"
            >
              <span className="inline-block animate-pulse">✨</span> AI Skin Quiz
            </Link>
            <Link to="/compare" className="text-navy hover:text-rose-dark transition relative">
              Compare
              {compareList.length > 0 && (
                <span className="ml-1 text-[10px] bg-rose text-navy font-bold px-1.5 py-0.5 rounded-full">
                  {compareList.length}
                </span>
              )}
            </Link>
          </nav>

          {/* Right Utilities */}
          <div className="flex items-center space-x-3 sm:space-x-5">
            {/* Search Trigger */}
            <button
              onClick={() => dispatch(toggleSearchModal())}
              className="p-2 text-navy hover:text-rose-dark transition"
              aria-label="Search"
            >
              <FiSearch className="w-5 h-5" />
            </button>

            {/* Wishlist */}
            <Link to="/profile?tab=wishlist" className="relative p-2 text-navy hover:text-rose-dark transition">
              <FiHeart className="w-5 h-5" />
              {wishlistItems.length > 0 && (
                <span className="absolute top-1 right-1 w-4 h-4 bg-rose text-navy text-[10px] font-bold rounded-full flex items-center justify-center">
                  {wishlistItems.length}
                </span>
              )}
            </Link>

            {/* Notification Bell */}
            {user && (
              <div className="relative">
                <button
                  onClick={() => setNotifDropdownOpen(!notifDropdownOpen)}
                  className="relative p-2 text-navy hover:text-rose-dark transition"
                >
                  <FiBell className="w-5 h-5" />
                  {unreadCount > 0 && (
                    <span className="absolute top-1 right-1 w-4 h-4 bg-rose-dark text-white text-[10px] font-bold rounded-full flex items-center justify-center animate-bounce">
                      {unreadCount}
                    </span>
                  )}
                </button>

                <AnimatePresence>
                  {notifDropdownOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 10 }}
                      className="absolute right-0 mt-3 w-80 bg-white rounded-xl shadow-xl border border-cream p-4 z-50"
                    >
                      <div className="flex items-center justify-between mb-3 border-b pb-2">
                        <h4 className="font-serif font-bold text-navy">Notifications</h4>
                        <span className="text-xs text-gold font-medium">{unreadCount} unread</span>
                      </div>
                      <div className="max-h-60 overflow-y-auto space-y-2">
                        {notifications.length === 0 ? (
                          <p className="text-xs text-gray-500 text-center py-4">No notifications yet</p>
                        ) : (
                          notifications.slice(0, 5).map((n) => (
                            <div
                              key={n._id}
                              onClick={() => dispatch(markNotificationRead(n._id))}
                              className={`p-2.5 rounded-lg text-xs cursor-pointer transition ${
                                n.isRead ? 'bg-gray-50 text-gray-600' : 'bg-cream/40 font-medium text-navy'
                              }`}
                            >
                              <p className="font-semibold text-navy mb-0.5">{n.title}</p>
                              <p className="text-[11px] leading-tight">{n.message}</p>
                            </div>
                          ))
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

            {/* Cart Drawer Trigger */}
            <button
              onClick={() => dispatch(toggleCartDrawer())}
              className="relative p-2 text-navy hover:text-rose-dark transition"
              aria-label="Shopping Bag"
            >
              <FiShoppingBag className="w-5 h-5" />
              {totalCartCount > 0 && (
                <span className="absolute top-1 right-1 w-4.5 h-4.5 bg-navy text-cream text-[10px] font-bold rounded-full flex items-center justify-center">
                  {totalCartCount}
                </span>
              )}
            </button>

            {/* User Account Menu */}
            <div className="relative">
              {user ? (
                <button
                  onClick={() => setUserDropdownOpen(!userDropdownOpen)}
                  className="flex items-center space-x-1.5 focus:outline-none p-1 rounded-full border border-rose/50 hover:border-rose transition"
                >
                  <img
                    src={
                      user.avatar ||
                      `https://ui-avatars.com/api/?name=${encodeURIComponent(user.name)}&background=e8b4b8&color=1a1a2e`
                    }
                    alt={user.name}
                    className="w-7 h-7 rounded-full object-cover"
                  />
                </button>
              ) : (
                <Link
                  to="/login"
                  className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold uppercase tracking-wider bg-navy text-cream rounded-full hover:bg-rose-dark hover:text-navy transition shadow-sm"
                >
                  <FiUser className="w-3.5 h-3.5" /> Sign In
                </Link>
              )}

              {/* User Dropdown */}
              <AnimatePresence>
                {userDropdownOpen && user && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className="absolute right-0 mt-3 w-56 bg-white rounded-xl shadow-xl border border-cream py-2 z-50 text-xs"
                  >
                    <div className="px-4 py-2.5 border-b border-gray-100">
                      <p className="font-bold text-navy truncate">{user.name}</p>
                      <p className="text-[11px] text-gray-500 truncate">{user.email}</p>
                      <span className="mt-1 inline-block px-2 py-0.5 bg-cream text-navy rounded-full text-[10px] font-bold">
                        🌟 {user.points || 0} pts
                      </span>
                    </div>

                    <Link
                      to="/profile"
                      onClick={() => setUserDropdownOpen(false)}
                      className="flex items-center gap-2 px-4 py-2 hover:bg-cream/30 text-navy transition"
                    >
                      <FiUser className="w-4 h-4 text-gold" /> My Profile & Addresses
                    </Link>

                    <Link
                      to="/orders"
                      onClick={() => setUserDropdownOpen(false)}
                      className="flex items-center gap-2 px-4 py-2 hover:bg-cream/30 text-navy transition"
                    >
                      <FiPackage className="w-4 h-4 text-gold" /> My Orders
                    </Link>

                    {['admin', 'superadmin'].includes(user.role) && (
                      <Link
                        to="/admin/dashboard"
                        onClick={() => setUserDropdownOpen(false)}
                        className="flex items-center gap-2 px-4 py-2 hover:bg-rose/20 text-rose-dark font-bold transition border-t"
                      >
                        <FiLayout className="w-4 h-4" /> Admin Portal
                      </Link>
                    )}

                    <button
                      onClick={handleLogout}
                      className="w-full text-left flex items-center gap-2 px-4 py-2 text-red-600 hover:bg-red-50 transition border-t mt-1"
                    >
                      <FiLogOut className="w-4 h-4" /> Logout
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm lg:hidden"
            onClick={() => dispatch(toggleMobileMenu(false))}
          >
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="w-4/5 max-w-sm h-full bg-navy text-cream p-6 flex flex-col justify-between"
              onClick={(e) => e.stopPropagation()}
            >
              <div>
                <div className="flex items-center justify-between mb-8 border-b border-white/10 pb-4">
                  <span className="font-serif text-2xl font-bold tracking-widest text-rose">
                    LUMIÈRE
                  </span>
                  <button onClick={() => dispatch(toggleMobileMenu(false))}>
                    <FiX className="w-6 h-6 text-cream hover:text-rose" />
                  </button>
                </div>

                <nav className="space-y-5 text-base font-medium">
                  <Link
                    to="/"
                    onClick={() => dispatch(toggleMobileMenu(false))}
                    className="block hover:text-rose transition"
                  >
                    Home
                  </Link>
                  <Link
                    to="/products"
                    onClick={() => dispatch(toggleMobileMenu(false))}
                    className="block hover:text-rose transition"
                  >
                    Shop All Products
                  </Link>
                  <Link
                    to="/skin-quiz"
                    onClick={() => dispatch(toggleMobileMenu(false))}
                    className="block text-rose font-bold hover:underline"
                  >
                    ✨ AI Skin Quiz
                  </Link>
                  <Link
                    to="/compare"
                    onClick={() => dispatch(toggleMobileMenu(false))}
                    className="block hover:text-rose transition"
                  >
                    Product Comparison
                  </Link>
                  <Link
                    to="/orders"
                    onClick={() => dispatch(toggleMobileMenu(false))}
                    className="block hover:text-rose transition"
                  >
                    My Orders
                  </Link>
                </nav>
              </div>

              {!user && (
                <div className="pt-6 border-t border-white/10">
                  <Link
                    to="/login"
                    onClick={() => dispatch(toggleMobileMenu(false))}
                    className="w-full block text-center py-3 bg-rose text-navy font-bold rounded-full uppercase text-xs tracking-wider"
                  >
                    Sign In / Register
                  </Link>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

export default Navbar;
