import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { motion, AnimatePresence } from 'framer-motion';
import { FiSearch, FiX } from 'react-icons/fi';
import { toggleSearchModal } from '../../store/slices/uiSlice';
import { productAPI } from '../../services/api';

const SearchModal = () => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);

  const dispatch = useDispatch();
  const navigate = useNavigate();

  const { searchOpen } = useSelector((state) => state.ui);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const { data } = await productAPI.getAll({ search: query, limit: 6 });
        setResults(data.products || []);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [query]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (!query.trim()) return;
    dispatch(toggleSearchModal(false));
    navigate(`/products?search=${encodeURIComponent(query)}`);
    setQuery('');
  };

  return (
    <AnimatePresence>
      {searchOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => dispatch(toggleSearchModal(false))}
            className="fixed inset-0 bg-black/70 backdrop-blur-md"
          />

          <motion.div
            initial={{ opacity: 0, y: -40 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -40 }}
            className="relative max-w-2xl mx-auto mt-20 p-6 z-50"
          >
            <div className="bg-white rounded-2xl shadow-2xl overflow-hidden border border-cream">
              {/* Search Header */}
              <form onSubmit={handleSearchSubmit} className="p-4 flex items-center border-b border-cream">
                <FiSearch className="w-6 h-6 text-gold mr-3" />
                <input
                  type="text"
                  placeholder="Search serums, lipsticks, perfumes, skin concerns..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  autoFocus
                  className="flex-1 text-lg font-serif text-navy focus:outline-none placeholder-gray-400"
                />
                <button
                  type="button"
                  onClick={() => dispatch(toggleSearchModal(false))}
                  className="p-2 text-gray-400 hover:text-navy"
                >
                  <FiX className="w-6 h-6" />
                </button>
              </form>

              {/* Results Container */}
              <div className="max-h-96 overflow-y-auto p-4">
                {loading ? (
                  <div className="text-center py-8 text-xs text-gray-500 font-medium animate-pulse">
                    Searching Lumière catalog...
                  </div>
                ) : results.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {results.map((p) => (
                      <Link
                        key={p._id}
                        to={`/products/${p.slug}`}
                        onClick={() => dispatch(toggleSearchModal(false))}
                        className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-cream/40 transition group border border-transparent hover:border-cream"
                      >
                        <img
                          src={p.images?.[0]?.url || 'https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?w=800'}
                          alt={p.name}
                          className="w-14 h-14 object-cover rounded-lg"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-[10px] uppercase font-bold text-gold">{p.brand}</p>
                          <h4 className="font-serif font-bold text-navy text-sm line-clamp-1 group-hover:text-rose-dark">
                            {p.name}
                          </h4>
                          <p className="text-xs font-semibold text-navy mt-0.5">
                            ₹{p.variants?.[0]?.salePrice || p.variants?.[0]?.price}
                          </p>
                        </div>
                      </Link>
                    ))}
                  </div>
                ) : query.trim() ? (
                  <div className="text-center py-8 text-xs text-gray-500">
                    No products found matching "{query}".
                  </div>
                ) : (
                  <div className="py-4 text-xs text-gray-500">
                    <p className="font-semibold text-navy mb-2">Popular Searches:</p>
                    <div className="flex flex-wrap gap-2">
                      {['Vitamin C', 'Peptide Cream', 'Matte Lipstick', 'Eau De Parfum', 'Argan Oil'].map((tag) => (
                        <button
                          key={tag}
                          onClick={() => setQuery(tag)}
                          className="px-3 py-1 bg-cream/50 text-navy rounded-full text-xs hover:bg-rose hover:text-navy transition"
                        >
                          {tag}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default SearchModal;
