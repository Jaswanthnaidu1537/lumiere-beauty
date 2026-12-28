import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Swiper, SwiperSlide } from 'swiper/react';
import { Autoplay, Pagination } from 'swiper/modules';
import 'swiper/css';
import 'swiper/css/pagination';

import { FiArrowRight, FiStar, FiCheck } from 'react-icons/fi';
import ProductCard from '../components/common/ProductCard';
import { productAPI, categoryAPI } from '../services/api';
import toast from 'react-hot-toast';

const HomePage = () => {
  const [featuredProducts, setFeaturedProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedBundleItems, setSelectedBundleItems] = useState([]);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [prodRes, catRes] = await Promise.all([
          productAPI.getFeatured(),
          categoryAPI.getAll()
        ]);
        setFeaturedProducts(prodRes.data.products || []);
        setCategories(catRes.data.categories || []);
      } catch (err) {
        console.error('Failed to load home data', err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const toggleBundleProduct = (product) => {
    if (selectedBundleItems.find((p) => p._id === product._id)) {
      setSelectedBundleItems(selectedBundleItems.filter((p) => p._id !== product._id));
    } else {
      if (selectedBundleItems.length >= 3) {
        toast.error('Maximum 3 items per custom bundle');
        return;
      }
      setSelectedBundleItems([...selectedBundleItems, product]);
    }
  };

  const bundleTotal = selectedBundleItems.reduce(
    (sum, p) => sum + (p.variants?.[0]?.salePrice || p.variants?.[0]?.price || 0),
    0
  );
  const bundleDiscounted = bundleTotal * 0.85; // 15% bundle discount

  return (
    <div className="min-h-screen bg-[#faf8f5]">
      {/* HERO CAROUSEL */}
      <section className="relative h-[85vh] sm:h-[90vh] bg-navy">
        <Swiper
          modules={[Autoplay, Pagination]}
          loop={true}
          autoplay={{ delay: 5000, disableOnInteraction: false }}
          pagination={{ clickable: true }}
          className="h-full w-full"
        >
          {/* Slide 1 */}
          <SwiperSlide>
            <div className="relative h-full w-full flex items-center justify-center">
              <img
                src="https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?w=1600"
                alt="High Fashion Beauty"
                className="absolute inset-0 w-full h-full object-cover opacity-40"
              />
              <div className="relative z-10 max-w-4xl text-center px-4">
                <motion.span
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="text-gold text-xs sm:text-sm font-semibold tracking-[0.3em] uppercase block mb-3"
                >
                  Haute-Couture Skincare & Cosmetics
                </motion.span>
                <motion.h1
                  initial={{ opacity: 0, y: 30 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.2 }}
                  className="font-serif text-4xl sm:text-6xl md:text-7xl font-bold text-cream leading-tight mb-6"
                >
                  Radiance Redefined in Parisian Elegance
                </motion.h1>
                <motion.div
                  initial={{ opacity: 0, y: 30 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.4 }}
                  className="flex flex-col sm:flex-row items-center justify-center gap-4"
                >
                  <Link
                    to="/products"
                    className="px-8 py-4 bg-rose text-navy font-bold text-xs uppercase tracking-widest rounded-full hover:bg-rose-dark transition shadow-xl"
                  >
                    Explore The Collection
                  </Link>
                  <Link
                    to="/skin-quiz"
                    className="px-8 py-4 bg-white/10 backdrop-blur-md text-cream font-bold text-xs uppercase tracking-widest rounded-full hover:bg-white/20 transition border border-cream/30 flex items-center gap-2"
                  >
                    <FiStar className="w-4 h-4 text-gold animate-spin" /> Take AI Skin Quiz
                  </Link>
                </motion.div>
              </div>
            </div>
          </SwiperSlide>

          {/* Slide 2 */}
          <SwiperSlide>
            <div className="relative h-full w-full flex items-center justify-center">
              <img
                src="https://images.unsplash.com/photo-1556228720-195a672e8a03?w=1600"
                alt="Lumiere Elixirs"
                className="absolute inset-0 w-full h-full object-cover opacity-45"
              />
              <div className="relative z-10 max-w-4xl text-center px-4">
                <span className="text-rose text-xs sm:text-sm font-semibold tracking-[0.3em] uppercase block mb-3">
                  Botanical Science Meets Luxury
                </span>
                <h1 className="font-serif text-4xl sm:text-6xl md:text-7xl font-bold text-cream leading-tight mb-6">
                  Pure 15% Vitamin C & Botanical Oils
                </h1>
                <div className="flex justify-center">
                  <Link
                    to="/products?category=skincare"
                    className="px-8 py-4 bg-cream text-navy font-bold text-xs uppercase tracking-widest rounded-full hover:bg-rose transition shadow-xl"
                  >
                    Shop Radiant Serums
                  </Link>
                </div>
              </div>
            </div>
          </SwiperSlide>
        </Swiper>
      </section>

      {/* FLASH SALE LIVE COUNTDOWN BANNER (Standout Feature 2) */}
      <section className="bg-gradient-to-r from-navy via-[#2a1b3d] to-navy text-cream py-6 px-4 border-y border-rose/30 shadow-inner">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center space-x-3">
            <span className="px-3 py-1 bg-rose text-navy font-bold text-xs uppercase tracking-widest rounded-full animate-bounce">
              ⚡ Flash Sale
            </span>
            <p className="font-serif text-lg sm:text-xl text-cream font-bold">
              Up to 30% Off Parisian Best-Sellers — Limited Time Only
            </p>
          </div>
          <div className="flex items-center gap-6">
            <div className="flex space-x-2 font-mono text-center">
              <div className="bg-white/10 px-3 py-1.5 rounded-lg border border-white/10">
                <span className="block text-lg font-bold text-rose">08</span>
                <span className="text-[10px] text-gray-300">HRS</span>
              </div>
              <div className="bg-white/10 px-3 py-1.5 rounded-lg border border-white/10">
                <span className="block text-lg font-bold text-rose">42</span>
                <span className="text-[10px] text-gray-300">MINS</span>
              </div>
              <div className="bg-white/10 px-3 py-1.5 rounded-lg border border-white/10">
                <span className="block text-lg font-bold text-rose">15</span>
                <span className="text-[10px] text-gray-300">SECS</span>
              </div>
            </div>
            <Link
              to="/products?featured=true"
              className="hidden sm:inline-flex items-center gap-2 px-5 py-2.5 bg-rose text-navy font-bold text-xs rounded-full hover:bg-rose-dark transition"
            >
              Shop Flash Deals <FiArrowRight />
            </Link>
          </div>
        </div>
      </section>

      {/* CATEGORY SHOWCASE */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <span className="text-gold font-bold text-xs uppercase tracking-[0.25em]">Curated Collections</span>
          <h2 className="font-serif text-3xl sm:text-5xl font-bold text-navy mt-2">
            Tailored For Every Beauty Ritual
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-6">
          {categories.slice(0, 5).map((cat) => (
            <Link
              key={cat._id}
              to={`/products?category=${cat.slug}`}
              className="group relative h-80 rounded-2xl overflow-hidden shadow-md flex flex-col justify-end p-6 border border-cream/50"
            >
              <img
                src={cat.image?.url || 'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=800'}
                alt={cat.name}
                className="absolute inset-0 w-full h-full object-cover group-hover:scale-110 transition-transform duration-700"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-navy/90 via-navy/30 to-transparent" />
              <div className="relative z-10">
                <h3 className="font-serif font-bold text-xl text-cream group-hover:text-rose transition">
                  {cat.name}
                </h3>
                <p className="text-xs text-gray-300 line-clamp-1 mt-1">{cat.description}</p>
                <span className="mt-3 inline-flex items-center text-xs font-bold text-rose group-hover:translate-x-1 transition">
                  Shop Now <FiArrowRight className="ml-1" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* FEATURED PRODUCTS GRID */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-12">
          <div>
            <span className="text-gold font-bold text-xs uppercase tracking-[0.25em]">Best In Beauty</span>
            <h2 className="font-serif text-3xl sm:text-4xl font-bold text-navy mt-1">
              Featured Parisian Formulations
            </h2>
          </div>
          <Link
            to="/products"
            className="mt-4 md:mt-0 font-bold text-xs uppercase tracking-widest text-navy hover:text-rose-dark transition flex items-center gap-1"
          >
            View All Products ({featuredProducts.length}) <FiArrowRight />
          </Link>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-80 bg-gray-200 animate-pulse rounded-2xl" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {featuredProducts.slice(0, 4).map((p) => (
              <ProductCard key={p._id} product={p} />
            ))}
          </div>
        )}
      </section>

      {/* CUSTOM BEAUTY BUNDLE BUILDER (Standout Feature 3) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="bg-navy text-cream rounded-3xl p-8 sm:p-14 shadow-2xl border border-rose/30 relative overflow-hidden">
          <div className="max-w-xl">
            <span className="px-3 py-1 bg-rose/20 text-rose font-bold text-xs uppercase tracking-widest rounded-full border border-rose/30">
              ✨ Interactive Ritual Builder
            </span>
            <h2 className="font-serif text-3xl sm:text-5xl font-bold text-cream mt-4">
              Build Your Custom 3-Step Routine & Save 15%
            </h2>
            <p className="text-xs sm:text-sm text-gray-300 mt-3 leading-relaxed">
              Select 3 products to create your personalized skincare or makeup regimen. Enjoy an instant 15% discount applied at checkout.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-4">
            {featuredProducts.slice(0, 3).map((prod) => {
              const isSelected = selectedBundleItems.some((p) => p._id === prod._id);
              return (
                <div
                  key={prod._id}
                  onClick={() => toggleBundleProduct(prod)}
                  className={`p-4 rounded-2xl border cursor-pointer transition-all ${
                    isSelected ? 'bg-rose/20 border-rose shadow-lg' : 'bg-white/5 border-white/10 hover:border-cream'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <img
                      src={prod.images?.[0]?.url}
                      alt={prod.name}
                      className="w-12 h-12 object-cover rounded-lg"
                    />
                    <div className="flex-1 min-w-0">
                      <h4 className="font-serif font-bold text-sm text-cream truncate">{prod.name}</h4>
                      <p className="text-xs text-rose font-semibold">
                        ₹{prod.variants?.[0]?.salePrice || prod.variants?.[0]?.price}
                      </p>
                    </div>
                    <div
                      className={`w-6 h-6 rounded-full border flex items-center justify-center ${
                        isSelected ? 'bg-rose border-rose text-navy' : 'border-white/30'
                      }`}
                    >
                      {isSelected && <FiCheck className="w-4 h-4 font-bold" />}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-8 pt-6 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div>
              <p className="text-xs text-gray-300">
                Selected: <span className="font-bold text-cream">{selectedBundleItems.length}/3 Items</span>
              </p>
              {selectedBundleItems.length > 0 && (
                <p className="font-serif text-xl font-bold text-cream mt-0.5">
                  Bundle Price: <span className="text-rose">₹{bundleDiscounted.toFixed(0)}</span>{' '}
                  <span className="text-xs line-through text-gray-400">₹{bundleTotal.toFixed(0)}</span>
                </p>
              )}
            </div>

            <button
              disabled={selectedBundleItems.length === 0}
              onClick={() => toast.success('Custom 15% Bundle added to cart!')}
              className="w-full sm:w-auto px-8 py-3.5 bg-rose text-navy font-bold text-xs uppercase tracking-widest rounded-full hover:bg-rose-dark transition disabled:opacity-50"
            >
              Add Custom Bundle To Bag
            </button>
          </div>
        </div>
      </section>

      {/* EDITORIAL PRESS & REVIEWS */}
      <section className="bg-cream/30 py-20">
        <div className="max-w-7xl mx-auto px-4 text-center">
          <span className="text-gold font-bold text-xs uppercase tracking-[0.25em]">As Featured In</span>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 mt-10 items-center opacity-70">
            <h3 className="font-serif text-2xl font-bold tracking-widest text-navy">VOGUE</h3>
            <h3 className="font-serif text-2xl font-bold tracking-widest text-navy">ELLE</h3>
            <h3 className="font-serif text-2xl font-bold tracking-widest text-navy">BAZAAR</h3>
            <h3 className="font-serif text-2xl font-bold tracking-widest text-navy">GLAMOUR</h3>
          </div>
        </div>
      </section>
    </div>
  );
};

export default HomePage;
