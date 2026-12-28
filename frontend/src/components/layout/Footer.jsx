import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { FiInstagram, FiFacebook, FiTwitter, FiShield, FiTruck, FiRefreshCw, FiAward } from 'react-icons/fi';

const Footer = () => {
  const [email, setEmail] = useState('');

  const handleNewsletterSubmit = (e) => {
    e.preventDefault();
    if (!email || !email.includes('@')) {
      toast.error('Please enter a valid email address');
      return;
    }
    toast.success('✨ Thank you for subscribing to Lumière Insider!');
    setEmail('');
  };

  return (
    <footer className="bg-navy text-cream pt-16 pb-12 border-t border-rose/20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Trust Badges Strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6 pb-12 mb-12 border-b border-white/10 text-center">
          <div className="flex flex-col items-center space-y-2">
            <FiTruck className="w-6 h-6 text-rose" />
            <h4 className="font-semibold text-sm">Free Express Shipping</h4>
            <p className="text-xs text-gray-400">On all orders over ₹999</p>
          </div>
          <div className="flex flex-col items-center space-y-2">
            <FiShield className="w-6 h-6 text-rose" />
            <h4 className="font-semibold text-sm">100% Authentic</h4>
            <p className="text-xs text-gray-400">Sourced directly from France</p>
          </div>
          <div className="flex flex-col items-center space-y-2">
            <FiRefreshCw className="w-6 h-6 text-rose" />
            <h4 className="font-semibold text-sm">Easy 15-Day Returns</h4>
            <p className="text-xs text-gray-400">Hassle-free return policy</p>
          </div>
          <div className="flex flex-col items-center space-y-2">
            <FiAward className="w-6 h-6 text-rose" />
            <h4 className="font-semibold text-sm">Dermatologist Approved</h4>
            <p className="text-xs text-gray-400">Cruelty-free & clean formulas</p>
          </div>
        </div>

        {/* Main 4-Column Footer Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10">
          {/* Brand Info */}
          <div>
            <span className="font-serif text-2xl font-bold tracking-widest text-rose">
              LUMIÈRE
            </span>
            <p className="mt-4 text-xs text-gray-300 leading-relaxed">
              Crafting haute-couture skincare, high-pigment cosmetics, and artisanal fragrances inspired by Parisian elegance.
            </p>
            <div className="flex space-x-4 mt-6">
              <a href="#instagram" className="p-2 bg-white/5 rounded-full hover:bg-rose hover:text-navy transition">
                <FiInstagram className="w-4 h-4" />
              </a>
              <a href="#facebook" className="p-2 bg-white/5 rounded-full hover:bg-rose hover:text-navy transition">
                <FiFacebook className="w-4 h-4" />
              </a>
              <a href="#twitter" className="p-2 bg-white/5 rounded-full hover:bg-rose hover:text-navy transition">
                <FiTwitter className="w-4 h-4" />
              </a>
            </div>
          </div>

          {/* Quick Links */}
          <div>
            <h3 className="font-serif text-lg font-bold text-rose mb-4">Quick Links</h3>
            <ul className="space-y-2.5 text-xs text-gray-300">
              <li><Link to="/products" className="hover:text-rose transition">Shop All Collections</Link></li>
              <li><Link to="/skin-quiz" className="hover:text-rose transition">AI Skin Care Quiz</Link></li>
              <li><Link to="/compare" className="hover:text-rose transition">Product Comparison</Link></li>
              <li><Link to="/orders" className="hover:text-rose transition">Track Order Status</Link></li>
              <li><Link to="/admin-login" className="hover:text-gold transition">Admin Portal Login</Link></li>
            </ul>
          </div>

          {/* Categories */}
          <div>
            <h3 className="font-serif text-lg font-bold text-rose mb-4">Categories</h3>
            <ul className="space-y-2.5 text-xs text-gray-300">
              <li><Link to="/products?category=skincare" className="hover:text-rose transition">Skincare & Serums</Link></li>
              <li><Link to="/products?category=makeup" className="hover:text-rose transition">Haute Cosmetics</Link></li>
              <li><Link to="/products?category=haircare" className="hover:text-rose transition">Botanical Haircare</Link></li>
              <li><Link to="/products?category=fragrance" className="hover:text-rose transition">Eau de Parfums</Link></li>
              <li><Link to="/products?category=bath-body" className="hover:text-rose transition">Bath & Body Care</Link></li>
            </ul>
          </div>

          {/* Newsletter Signup */}
          <div>
            <h3 className="font-serif text-lg font-bold text-rose mb-4">Join Lumière VIP</h3>
            <p className="text-xs text-gray-300 mb-4">
              Subscribe for exclusive secret sales, new arrival drops, and 10% off your first order.
            </p>
            <form onSubmit={handleNewsletterSubmit} className="flex flex-col space-y-2">
              <input
                type="email"
                placeholder="Enter your email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="px-4 py-2.5 text-xs bg-white/10 border border-white/20 rounded-lg text-cream placeholder-gray-400 focus:outline-none focus:border-rose transition"
              />
              <button
                type="submit"
                className="py-2.5 px-4 bg-rose text-navy font-bold text-xs rounded-lg hover:bg-rose-dark transition uppercase tracking-wider"
              >
                Subscribe
              </button>
            </form>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="mt-12 pt-6 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between text-xs text-gray-400">
          <p>© {new Date().getFullYear()} Lumière Beauty Inc. All rights reserved.</p>
          <div className="flex space-x-6 mt-4 sm:mt-0">
            <span>Privacy Policy</span>
            <span>Terms of Service</span>
            <span>Cookie Settings</span>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
