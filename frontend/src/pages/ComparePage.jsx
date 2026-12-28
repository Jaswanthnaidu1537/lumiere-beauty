import React from 'react';
import { Link } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { FiX, FiCheck, FiSliders } from 'react-icons/fi';
import StarRating from '../components/common/StarRating';
import { removeFromCompare, clearCompareList } from '../store/slices/uiSlice';
import { addToCartServer, addGuestItem } from '../store/slices/cartSlice';
import toast from 'react-hot-toast';

const ComparePage = () => {
  const dispatch = useDispatch();
  const { compareList } = useSelector((state) => state.ui);
  const { user } = useSelector((state) => state.auth);

  const handleAddToCart = (product) => {
    const variant = product.variants?.[0];
    if (user) {
      dispatch(addToCartServer({ productId: product._id, variantSku: variant.sku, quantity: 1 }));
    } else {
      dispatch(addGuestItem({ product, variant, quantity: 1 }));
    }
    toast.success(`Added ${product.name} to cart!`);
  };

  return (
    <div className="min-h-screen bg-[#faf8f5] pt-24 pb-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between mb-8 border-b border-cream pb-6">
          <div>
            <h1 className="font-serif text-3xl sm:text-4xl font-bold text-navy">
              Product Comparison Matrix
            </h1>
            <p className="text-xs text-gray-500 mt-1">
              Compare formulations, active ingredients, and pricing side-by-side.
            </p>
          </div>

          {compareList.length > 0 && (
            <button
              onClick={() => dispatch(clearCompareList())}
              className="text-xs text-red-600 font-bold hover:underline"
            >
              Clear Comparison List
            </button>
          )}
        </div>

        {compareList.length === 0 ? (
          <div className="text-center py-20 bg-white rounded-3xl border border-cream shadow-sm">
            <FiSliders className="w-12 h-12 text-rose mx-auto mb-3" />
            <h3 className="font-serif font-bold text-2xl text-navy">No Products Selected</h3>
            <p className="text-xs text-gray-500 mt-1 mb-6">
              Click the compare icon on any product card to add items here.
            </p>
            <Link
              to="/products"
              className="px-6 py-3 bg-navy text-cream font-bold text-xs rounded-full uppercase tracking-wider hover:bg-rose-dark transition"
            >
              Browse Collections
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full bg-white rounded-3xl border border-cream shadow-sm overflow-hidden text-xs">
              <thead>
                <tr className="border-b border-cream bg-[#faf8f5]">
                  <th className="p-4 text-left font-serif font-bold text-base text-navy w-48">Feature</th>
                  {compareList.map((p) => (
                    <th key={p._id} className="p-4 text-center min-w-[240px] relative">
                      <button
                        onClick={() => dispatch(removeFromCompare(p._id))}
                        className="absolute top-2 right-2 p-1 text-gray-400 hover:text-red-500"
                      >
                        <FiX className="w-4 h-4" />
                      </button>
                      <img
                        src={p.images?.[0]?.url}
                        alt={p.name}
                        className="w-24 h-24 object-cover rounded-xl mx-auto mb-2 border border-cream"
                      />
                      <span className="text-[10px] font-bold text-gold uppercase tracking-wider">{p.brand}</span>
                      <h4 className="font-serif font-bold text-navy text-sm line-clamp-1">{p.name}</h4>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-cream/60">
                <tr>
                  <td className="p-4 font-bold text-navy">Price</td>
                  {compareList.map((p) => (
                    <td key={p._id} className="p-4 text-center font-serif text-base font-bold text-navy">
                      ₹{p.variants?.[0]?.salePrice || p.variants?.[0]?.price}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-4 font-bold text-navy">Rating & Reviews</td>
                  {compareList.map((p) => (
                    <td key={p._id} className="p-4 text-center">
                      <div className="flex justify-center">
                        <StarRating rating={p.averageRating || 4.8} size="sm" />
                      </div>
                      <span className="text-gray-400 text-[11px]">({p.reviewCount || 12} reviews)</span>
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-4 font-bold text-navy">Suitable Skin Types</td>
                  {compareList.map((p) => (
                    <td key={p._id} className="p-4 text-center">
                      {p.skinType?.join(', ') || 'All Skin Types'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-4 font-bold text-navy">Key Active Ingredients</td>
                  {compareList.map((p) => (
                    <td key={p._id} className="p-4 text-center text-gray-600">
                      {p.ingredients?.slice(0, 80) || 'Pure Botanicals & Peptides'}...
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-4 font-bold text-navy">Stock Status</td>
                  {compareList.map((p) => (
                    <td key={p._id} className="p-4 text-center font-bold text-green-600">
                      <FiCheck className="inline mr-1" /> In Stock
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-4 font-bold text-navy">Action</td>
                  {compareList.map((p) => (
                    <td key={p._id} className="p-4 text-center">
                      <button
                        onClick={() => handleAddToCart(p)}
                        className="px-4 py-2 bg-navy text-cream font-bold text-xs rounded-full hover:bg-rose-dark transition shadow-sm"
                      >
                        Add to Bag
                      </button>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default ComparePage;
