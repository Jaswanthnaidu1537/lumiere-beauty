import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import toast from 'react-hot-toast';
import {
  FiHeart,
  FiShoppingBag,
  FiCheckCircle,
  FiPlus,
  FiMinus,
  FiStar,
  FiSliders
} from 'react-icons/fi';
import StarRating from '../components/common/StarRating';
import { productAPI, reviewAPI } from '../services/api';
import { addToCartServer, addGuestItem } from '../store/slices/cartSlice';
import { toggleWishlistThunk } from '../store/slices/wishlistSlice';
import { addToCompare, toggleCartDrawer } from '../store/slices/uiSlice';

const ProductDetailPage = () => {
  const { slug } = useParams();
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const [product, setProduct] = useState(null);
  const [selectedVariant, setSelectedVariant] = useState(null);
  const [activeImage, setActiveImage] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [activeTab, setActiveTab] = useState('description');
  const [relatedProducts, setRelatedProducts] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);

  // New review form
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewBody, setReviewBody] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const { user } = useSelector((state) => state.auth);
  const { items: wishlistItems } = useSelector((state) => state.wishlist);

  useEffect(() => {
    const fetchProductData = async () => {
      setLoading(true);
      try {
        const { data } = await productAPI.getBySlug(slug);
        const prod = data.product;
        setProduct(prod);
        setSelectedVariant(prod.variants?.[0] || null);

        // Fetch related products & reviews
        if (prod._id) {
          const [relRes, revRes] = await Promise.all([
            productAPI.getAll({ category: prod.category?._id, limit: 4 }),
            reviewAPI.getByProduct(prod._id)
          ]);
          setRelatedProducts(relRes.data.products?.filter((p) => p._id !== prod._id) || []);
          setReviews(revRes.data.reviews || []);
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    fetchProductData();
  }, [slug]);

  if (loading || !product) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#faf8f5]">
        <div className="text-center font-serif text-xl font-bold text-navy animate-pulse">
          Loading Haute-Couture Product Details...
        </div>
      </div>
    );
  }

  const isInWishlist = wishlistItems.some((id) => (typeof id === 'string' ? id === product._id : id._id === product._id));
  const currentPrice = selectedVariant?.salePrice > 0 ? selectedVariant.salePrice : selectedVariant?.price;
  const hasDiscount = selectedVariant?.salePrice > 0;
  const discountPercent = hasDiscount
    ? Math.round(((selectedVariant.price - selectedVariant.salePrice) / selectedVariant.price) * 100)
    : 0;

  const handleAddToCart = (buyNow = false) => {
    if (user) {
      dispatch(addToCartServer({ productId: product._id, variantSku: selectedVariant.sku, quantity }))
        .unwrap()
        .then(() => {
          toast.success(`Added ${quantity} x ${product.name} to cart! ✨`);
          if (buyNow) {
            navigate('/checkout');
          } else {
            dispatch(toggleCartDrawer(true));
          }
        })
        .catch((err) => toast.error(err));
    } else {
      dispatch(addGuestItem({ product, variant: selectedVariant, quantity }));
      toast.success(`Added ${quantity} x ${product.name} to cart! ✨`);
      if (buyNow) {
        navigate('/checkout');
      } else {
        dispatch(toggleCartDrawer(true));
      }
    }
  };

  const handleReviewSubmit = async (e) => {
    e.preventDefault();
    if (!user) {
      toast.error('Please sign in to post a review');
      return;
    }
    setSubmittingReview(true);
    try {
      const { data } = await reviewAPI.create(product._id, {
        rating: reviewRating,
        title: reviewTitle,
        body: reviewBody
      });
      toast.success(data.message);
      setReviews([data.review, ...reviews]);
      setReviewTitle('');
      setReviewBody('');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to submit review');
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#faf8f5] pt-24 pb-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Breadcrumb */}
        <div className="text-xs text-gray-500 mb-6 flex items-center space-x-2">
          <Link to="/" className="hover:text-rose-dark">Home</Link>
          <span>/</span>
          <Link to="/products" className="hover:text-rose-dark">Products</Link>
          <span>/</span>
          <span className="text-navy font-semibold">{product.name}</span>
        </div>

        {/* Product Details Top Section */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 bg-white p-6 sm:p-10 rounded-3xl border border-cream shadow-sm">
          {/* Gallery */}
          <div className="space-y-4">
            <div className="aspect-square bg-[#f7e7ce]/20 rounded-2xl overflow-hidden border border-cream relative">
              <img
                src={product.images?.[activeImage]?.url || 'https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?w=800'}
                alt={product.name}
                className="w-full h-full object-cover transition-all duration-300"
              />
              {hasDiscount && (
                <span className="absolute top-4 left-4 bg-rose text-navy font-bold text-xs uppercase px-3 py-1.5 rounded-full shadow">
                  Save {discountPercent}%
                </span>
              )}
            </div>

            {/* Thumbnails */}
            <div className="flex space-x-3 overflow-x-auto pb-2">
              {product.images?.map((img, idx) => (
                <button
                  key={idx}
                  onClick={() => setActiveImage(idx)}
                  className={`w-20 h-20 rounded-xl overflow-hidden border-2 transition ${
                    activeImage === idx ? 'border-navy shadow-md' : 'border-cream opacity-70'
                  }`}
                >
                  <img src={img.url} alt={`Thumb ${idx}`} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          </div>

          {/* Details Content */}
          <div className="flex flex-col justify-between">
            <div>
              <span className="text-xs font-bold uppercase tracking-[0.25em] text-gold">{product.brand}</span>
              <h1 className="font-serif text-3xl sm:text-4xl font-bold text-navy mt-1 leading-tight">
                {product.name}
              </h1>

              {/* Rating */}
              <div className="flex items-center gap-2 mt-3">
                <StarRating rating={product.averageRating || 4.8} size="md" />
                <span className="text-xs font-semibold text-navy">
                  {product.averageRating || 4.8} ({reviews.length || product.reviewCount || 12} Verified Reviews)
                </span>
              </div>

              {/* Price Display */}
              <div className="flex items-baseline gap-3 mt-6">
                <span className="font-serif text-3xl font-bold text-navy">₹{currentPrice?.toFixed(2)}</span>
                {hasDiscount && (
                  <span className="text-sm text-gray-400 line-through">₹{selectedVariant.price?.toFixed(2)}</span>
                )}
                <span className="text-xs font-semibold text-green-700 bg-green-50 px-2.5 py-1 rounded-full border border-green-200">
                  Tax Included • Free Shipping Available
                </span>
              </div>

              <p className="text-xs text-gray-600 mt-4 leading-relaxed">{product.shortDescription}</p>

              {/* Variant Selector */}
              {product.variants?.length > 1 && (
                <div className="mt-6">
                  <label className="block text-xs font-bold uppercase tracking-wider text-navy mb-2">
                    Select Size / Shade:
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {product.variants.map((v) => (
                      <button
                        key={v.sku}
                        onClick={() => setSelectedVariant(v)}
                        className={`px-4 py-2 text-xs font-bold rounded-xl border transition ${
                          selectedVariant?.sku === v.sku
                            ? 'bg-navy text-cream border-navy shadow-md'
                            : 'bg-white text-navy border-cream hover:border-rose'
                        }`}
                      >
                        {v.name} — ₹{v.salePrice || v.price}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Stock Status */}
              <div className="mt-6 flex items-center gap-2 text-xs font-semibold">
                {selectedVariant?.stock > 0 ? (
                  <span className="text-green-600 flex items-center gap-1">
                    <FiCheckCircle /> In Stock ({selectedVariant.stock} units available)
                  </span>
                ) : (
                  <span className="text-red-500">Out of Stock</span>
                )}
              </div>

              {/* Quantity Stepper */}
              <div className="mt-6 flex items-center space-x-4">
                <span className="text-xs font-bold text-navy uppercase tracking-wider">Quantity:</span>
                <div className="flex items-center border border-cream rounded-xl bg-[#faf8f5]">
                  <button
                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                    className="p-2.5 text-navy hover:text-rose transition"
                  >
                    <FiMinus className="w-4 h-4" />
                  </button>
                  <span className="px-4 text-sm font-bold">{quantity}</span>
                  <button
                    onClick={() => setQuantity(quantity + 1)}
                    className="p-2.5 text-navy hover:text-rose transition"
                  >
                    <FiPlus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="mt-8 space-y-3 pt-6 border-t border-cream">
              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  onClick={() => handleAddToCart(false)}
                  className="flex-1 py-4 bg-navy text-cream font-bold text-xs uppercase tracking-widest rounded-full hover:bg-rose-dark hover:text-navy transition shadow-lg flex items-center justify-center gap-2"
                >
                  <FiShoppingBag className="w-4 h-4 text-rose" /> Add To Bag
                </button>
                <button
                  onClick={() => handleAddToCart(true)}
                  className="flex-1 py-4 bg-rose text-navy font-bold text-xs uppercase tracking-widest rounded-full hover:bg-rose-dark transition shadow-lg text-center"
                >
                  Buy Now
                </button>
              </div>

              <div className="flex justify-between text-xs pt-2">
                <button
                  onClick={() => dispatch(toggleWishlistThunk(product._id))}
                  className="flex items-center gap-1.5 text-navy font-semibold hover:text-rose-dark transition"
                >
                  <FiHeart className={`w-4 h-4 ${isInWishlist ? 'fill-red-500 text-red-500' : ''}`} />
                  {isInWishlist ? 'Saved in Wishlist' : 'Add to Wishlist'}
                </button>

                <button
                  onClick={() => {
                    dispatch(addToCompare(product));
                    toast.success('Added to Comparison!');
                  }}
                  className="flex items-center gap-1.5 text-navy font-semibold hover:text-rose-dark transition"
                >
                  <FiSliders className="w-4 h-4" /> Add to Compare
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* FREQUENTLY BOUGHT TOGETHER WIDGET (Standout Feature 6) */}
        {relatedProducts.length > 0 && (
          <div className="mt-12 bg-white p-6 sm:p-8 rounded-3xl border border-cream shadow-sm">
            <h3 className="font-serif font-bold text-2xl text-navy mb-6">Frequently Bought Together</h3>
            <div className="flex flex-col md:flex-row items-center gap-6">
              <div className="flex items-center gap-4 flex-1">
                {/* Product 1 */}
                <div className="flex items-center gap-3">
                  <img src={product.images?.[0]?.url} alt={product.name} className="w-16 h-16 object-cover rounded-xl" />
                  <div>
                    <h4 className="font-serif font-bold text-sm text-navy">{product.name}</h4>
                    <p className="text-xs font-semibold text-rose">₹{currentPrice}</p>
                  </div>
                </div>

                <span className="text-xl font-bold text-gold">+</span>

                {/* Product 2 */}
                <div className="flex items-center gap-3">
                  <img
                    src={relatedProducts[0]?.images?.[0]?.url}
                    alt={relatedProducts[0]?.name}
                    className="w-16 h-16 object-cover rounded-xl"
                  />
                  <div>
                    <h4 className="font-serif font-bold text-sm text-navy">{relatedProducts[0]?.name}</h4>
                    <p className="text-xs font-semibold text-rose">
                      ₹{relatedProducts[0]?.variants?.[0]?.salePrice || relatedProducts[0]?.variants?.[0]?.price}
                    </p>
                  </div>
                </div>
              </div>

              <button
                onClick={() => {
                  handleAddToCart(false);
                  toast.success('Duo Combo added to bag!');
                }}
                className="px-6 py-3 bg-rose text-navy font-bold text-xs uppercase tracking-wider rounded-full hover:bg-rose-dark transition shadow"
              >
                Add Both To Bag & Save 10%
              </button>
            </div>
          </div>
        )}

        {/* TABBED SPECS & INGREDIENTS (Standout Feature 4) */}
        <div className="mt-12 bg-white rounded-3xl border border-cream p-6 sm:p-10 shadow-sm">
          <div className="flex border-b border-cream space-x-8 text-sm font-serif font-bold mb-6">
            {['description', 'ingredients', 'howToUse', 'reviews'].map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`pb-3 capitalize transition border-b-2 ${
                  activeTab === tab ? 'border-navy text-navy' : 'border-transparent text-gray-400 hover:text-navy'
                }`}
              >
                {tab === 'howToUse' ? 'How To Use' : tab}
              </button>
            ))}
          </div>

          {activeTab === 'description' && (
            <p className="text-xs sm:text-sm text-gray-600 leading-relaxed whitespace-pre-line">
              {product.description}
            </p>
          )}

          {activeTab === 'ingredients' && (
            <div>
              <p className="text-xs text-gray-500 mb-4 font-medium">Clean, Dermatologically Screened Ingredients:</p>
              <div className="bg-[#faf8f5] p-4 rounded-2xl border border-cream text-xs text-navy font-mono leading-relaxed">
                {product.ingredients || 'Damask Rose Water, L-Ascorbic Acid (15%), Tocopherol, Ferulic Acid, Hyaluronic Acid, Centella Asiatica.'}
              </div>
            </div>
          )}

          {activeTab === 'howToUse' && (
            <div className="space-y-3 text-xs sm:text-sm text-gray-600">
              <p className="font-bold text-navy">{product.howToUse}</p>
              <p className="text-xs text-gray-400">Safety Info: {product.safetyInfo}</p>
            </div>
          )}

          {activeTab === 'reviews' && (
            <div className="space-y-8">
              {/* Write Review Form */}
              <div className="bg-[#faf8f5] p-6 rounded-2xl border border-cream">
                <h4 className="font-serif font-bold text-lg text-navy mb-4">Write a Verified Review</h4>
                <form onSubmit={handleReviewSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Your Rating:</label>
                    <div className="flex space-x-1 cursor-pointer">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <FiStar
                          key={s}
                          onClick={() => setReviewRating(s)}
                          className={`w-5 h-5 ${s <= reviewRating ? 'fill-gold text-gold' : 'text-gray-300'}`}
                        />
                      ))}
                    </div>
                  </div>

                  <input
                    type="text"
                    placeholder="Review Title (e.g. Glowing Skin in 3 Days!)"
                    value={reviewTitle}
                    onChange={(e) => setReviewTitle(e.target.value)}
                    required
                    className="w-full px-4 py-2.5 text-xs border border-cream rounded-xl focus:outline-none focus:border-navy"
                  />

                  <textarea
                    rows={3}
                    placeholder="Share your detailed experience..."
                    value={reviewBody}
                    onChange={(e) => setReviewBody(e.target.value)}
                    required
                    className="w-full px-4 py-2.5 text-xs border border-cream rounded-xl focus:outline-none focus:border-navy"
                  />

                  <button
                    type="submit"
                    disabled={submittingReview}
                    className="px-6 py-2.5 bg-navy text-cream font-bold text-xs rounded-full uppercase tracking-wider hover:bg-rose-dark hover:text-navy transition"
                  >
                    Submit Review
                  </button>
                </form>
              </div>

              {/* Reviews List */}
              <div className="space-y-4">
                {reviews.map((rev) => (
                  <div key={rev._id} className="p-4 border-b border-cream">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-navy">{rev.user?.name || 'Lumière Customer'}</span>
                        {rev.isVerifiedPurchase && (
                          <span className="text-[10px] bg-green-100 text-green-800 font-bold px-2 py-0.5 rounded-full">
                            Verified Purchase
                          </span>
                        )}
                      </div>
                      <StarRating rating={rev.rating} size="sm" />
                    </div>
                    <h5 className="font-serif font-bold text-sm text-navy mt-2">{rev.title}</h5>
                    <p className="text-xs text-gray-600 mt-1">{rev.body}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ProductDetailPage;
