import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FiFilter, FiX, FiGrid } from 'react-icons/fi';
import ProductCard from '../components/common/ProductCard';
import { productAPI, categoryAPI } from '../services/api';

const ProductsPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [gridCols, setGridCols] = useState(4);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  // Filters state
  const selectedCategory = searchParams.get('category') || '';
  const searchKeyword = searchParams.get('search') || '';
  const [priceRange, setPriceRange] = useState(5000);
  const [selectedSkinType, setSelectedSkinType] = useState('');
  const [selectedRating, setSelectedRating] = useState('');
  const [sort, setSort] = useState(searchParams.get('sort') || '-createdAt');

  useEffect(() => {
    categoryAPI.getAll().then((res) => setCategories(res.data.rawCategories || res.data.categories || []));
  }, []);

  useEffect(() => {
    const fetchFilteredProducts = async () => {
      setLoading(true);
      try {
        const params = {
          page,
          limit: 12,
          sort,
          maxPrice: priceRange
        };
        if (selectedCategory) params.category = selectedCategory;
        if (searchKeyword) params.search = searchKeyword;
        if (selectedSkinType) params.skinType = selectedSkinType;
        if (selectedRating) params.minRating = selectedRating;

        const { data } = await productAPI.getAll(params);
        setProducts(data.products || []);
        setTotal(data.total || 0);
        setTotalPages(data.totalPages || 1);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    fetchFilteredProducts();
  }, [page, sort, selectedCategory, searchKeyword, priceRange, selectedSkinType, selectedRating]);

  const handleCategorySelect = (catSlug) => {
    if (selectedCategory === catSlug) {
      searchParams.delete('category');
    } else {
      searchParams.set('category', catSlug);
    }
    setSearchParams(searchParams);
    setPage(1);
  };

  const clearAllFilters = () => {
    setSearchParams({});
    setPriceRange(5000);
    setSelectedSkinType('');
    setSelectedRating('');
    setSort('-createdAt');
    setPage(1);
  };

  return (
    <div className="min-h-screen bg-[#faf8f5] pt-24 pb-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="border-b border-cream pb-8 mb-8">
          <h1 className="font-serif text-4xl sm:text-5xl font-bold text-navy">
            {selectedCategory
              ? categories.find((c) => c.slug === selectedCategory)?.name || 'Collection'
              : searchKeyword
              ? `Results for "${searchKeyword}"`
              : 'All Beauty Collections'}
          </h1>
          <p className="text-xs sm:text-sm text-gray-500 mt-2">
            Showing {products.length} of {total} haute-couture skincare & makeup items
          </p>
        </div>

        {/* Toolbar Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 bg-white p-4 rounded-2xl border border-cream shadow-sm mb-8">
          {/* Mobile Filter Toggle */}
          <button
            onClick={() => setMobileFilterOpen(!mobileFilterOpen)}
            className="lg:hidden flex items-center gap-2 px-4 py-2 bg-cream text-navy rounded-lg font-semibold text-xs"
          >
            <FiFilter /> Filters
          </button>

          {/* Active Chips */}
          <div className="flex flex-wrap items-center gap-2">
            {selectedCategory && (
              <span className="px-3 py-1 bg-cream text-navy rounded-full text-xs font-semibold flex items-center gap-1">
                Category: {selectedCategory}
                <FiX className="cursor-pointer" onClick={() => handleCategorySelect(selectedCategory)} />
              </span>
            )}
            {selectedSkinType && (
              <span className="px-3 py-1 bg-cream text-navy rounded-full text-xs font-semibold flex items-center gap-1">
                Skin: {selectedSkinType}
                <FiX className="cursor-pointer" onClick={() => setSelectedSkinType('')} />
              </span>
            )}
            {(selectedCategory || selectedSkinType || searchKeyword) && (
              <button
                onClick={clearAllFilters}
                className="text-xs text-rose-dark hover:underline font-bold"
              >
                Clear All
              </button>
            )}
          </div>

          {/* Sort & Grid Controls */}
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-gray-500 font-medium">Sort by:</span>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                className="bg-cream/40 border border-cream rounded-lg px-3 py-2 text-navy font-semibold focus:outline-none"
              >
                <option value="-createdAt">Newest Arrivals</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="-averageRating">Highest Rated</option>
                <option value="-totalSold">Best Sellers</option>
              </select>
            </div>

            <div className="hidden sm:flex items-center gap-1 border-l border-cream pl-4">
              <button
                onClick={() => setGridCols(3)}
                className={`p-2 rounded ${gridCols === 3 ? 'bg-navy text-cream' : 'text-gray-400'}`}
              >
                <FiGrid className="w-4 h-4" />
              </button>
              <button
                onClick={() => setGridCols(4)}
                className={`p-2 rounded ${gridCols === 4 ? 'bg-navy text-cream' : 'text-gray-400'}`}
              >
                <FiGrid className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Main Content Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
          {/* Filter Sidebar */}
          <aside className={`lg:block ${mobileFilterOpen ? 'block' : 'hidden'} space-y-6 bg-white p-6 rounded-2xl border border-cream shadow-sm h-fit`}>
            <div>
              <h3 className="font-serif font-bold text-lg text-navy mb-3">Categories</h3>
              <div className="space-y-2 text-xs">
                {categories.map((c) => (
                  <label key={c._id} className="flex items-center space-x-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedCategory === c.slug}
                      onChange={() => handleCategorySelect(c.slug)}
                      className="rounded border-rose text-navy focus:ring-rose"
                    />
                    <span className="text-navy font-medium">{c.name}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="border-t border-cream pt-4">
              <h3 className="font-serif font-bold text-lg text-navy mb-3">Max Price: ₹{priceRange}</h3>
              <input
                type="range"
                min="300"
                max="10000"
                step="100"
                value={priceRange}
                onChange={(e) => setPriceRange(Number(e.target.value))}
                className="w-full accent-rose"
              />
            </div>

            <div className="border-t border-cream pt-4">
              <h3 className="font-serif font-bold text-lg text-navy mb-3">Skin Type</h3>
              <div className="flex flex-wrap gap-2 text-xs">
                {['All', 'Oily', 'Dry', 'Combination', 'Sensitive', 'Normal'].map((st) => (
                  <button
                    key={st}
                    onClick={() => setSelectedSkinType(selectedSkinType === st ? '' : st)}
                    className={`px-3 py-1.5 rounded-full border transition font-medium ${
                      selectedSkinType === st
                        ? 'bg-rose text-navy border-rose font-bold'
                        : 'bg-cream/30 text-navy border-cream hover:border-rose'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          </aside>

          {/* Product Grid */}
          <main className="lg:col-span-3">
            {loading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <div key={n} className="h-80 bg-gray-200 animate-pulse rounded-2xl" />
                ))}
              </div>
            ) : products.length === 0 ? (
              <div className="text-center py-20 bg-white rounded-2xl border border-cream">
                <h3 className="font-serif font-bold text-2xl text-navy">No Products Found</h3>
                <p className="text-xs text-gray-500 mt-2 mb-6">
                  Try adjusting your price range or category filters.
                </p>
                <button
                  onClick={clearAllFilters}
                  className="px-6 py-2.5 bg-navy text-cream font-bold text-xs rounded-full uppercase tracking-wider hover:bg-rose-dark transition"
                >
                  Reset All Filters
                </button>
              </div>
            ) : (
              <div
                className={`grid grid-cols-1 sm:grid-cols-2 ${
                  gridCols === 4 ? 'lg:grid-cols-3' : 'lg:grid-cols-3'
                } gap-6`}
              >
                {products.map((p) => (
                  <ProductCard key={p._id} product={p} />
                ))}
              </div>
            )}

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="flex justify-center items-center space-x-2 mt-12">
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((pNum) => (
                  <button
                    key={pNum}
                    onClick={() => setPage(pNum)}
                    className={`w-10 h-10 rounded-full font-bold text-xs transition ${
                      page === pNum ? 'bg-navy text-cream shadow-md' : 'bg-white border border-cream text-navy hover:bg-cream'
                    }`}
                  >
                    {pNum}
                  </button>
                ))}
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
};

export default ProductsPage;
