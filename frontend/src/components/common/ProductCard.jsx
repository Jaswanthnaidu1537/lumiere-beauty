import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { motion } from 'framer-motion';
import { LazyLoadImage } from 'react-lazy-load-image-component';
import 'react-lazy-load-image-component/src/effects/blur.css';
import toast from 'react-hot-toast';
import { FiHeart, FiShoppingBag, FiEye, FiSliders, FiClock } from 'react-icons/fi';
import StarRating from './StarRating';
import { toggleWishlistThunk } from '../../store/slices/wishlistSlice';
import { addToCartServer, addGuestItem } from '../../store/slices/cartSlice';
import { addToCompare, toggleCartDrawer } from '../../store/slices/uiSlice';

const ProductCard = ({ product }) => {
  const [timeLeft, setTimeLeft] = useState('');
  const dispatch = useDispatch();

  const { items: wishlistItems } = useSelector((state) => state.wishlist);
  const { user } = useSelector((state) => state.auth);

  const isInWishlist = wishlistItems.some((id) => (typeof id === 'string' ? id === product._id : id._id === product._id));

  const mainVariant = product.variants?.[0] || { price: 0, salePrice: 0, stock: 0, sku: 'default' };
  const hasSale = mainVariant.salePrice > 0;
  const currentPrice = hasSale ? mainVariant.salePrice : mainVariant.price;

  // Flash sale countdown timer logic
  useEffect(() => {
    if (!product.flashSaleEnd) return;
    const timer = setInterval(() => {
      const diff = new Date(product.flashSaleEnd) - new Date();
      if (diff <= 0) {
        setTimeLeft('');
        clearInterval(timer);
      } else {
        const hours = Math.floor(diff / (1000 * 60 * 60));
        const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
        const secs = Math.floor((diff % (1000 * 60)) / 1000);
        setTimeLeft(`${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [product.flashSaleEnd]);

  const handleWishlistToggle = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user) {
      toast.error('Please sign in to add to your wishlist');
      return;
    }
    dispatch(toggleWishlistThunk(product._id));
  };

  const handleAddToCart = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (user) {
      dispatch(addToCartServer({ productId: product._id, variantSku: mainVariant.sku, quantity: 1 }))
        .unwrap()
        .then(() => {
          toast.success(`Added ${product.name} to cart! ✨`);
          dispatch(toggleCartDrawer(true));
        })
        .catch((err) => toast.error(err));
    } else {
      dispatch(addGuestItem({ product, variant: mainVariant, quantity: 1 }));
      toast.success(`Added ${product.name} to cart! ✨`);
      dispatch(toggleCartDrawer(true));
    }
  };

  const handleCompare = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dispatch(addToCompare(product));
    toast.success('Added to Comparison Tool!');
  };

  return (
    <motion.div
      whileHover={{ y: -6 }}
      transition={{ type: 'spring', stiffness: 300, damping: 20 }}
      className="group bg-white rounded-2xl border border-cream shadow-sm hover:shadow-xl transition-all duration-300 flex flex-col overflow-hidden relative"
    >
      {/* Image Container */}
      <div className="relative aspect-square overflow-hidden bg-[#f7e7ce]/20">
        <Link to={`/products/${product.slug}`}>
          <LazyLoadImage
            src={product.images?.[0]?.url || 'https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?w=800'}
            alt={product.name}
            effect="blur"
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          />
          {product.images?.[1] && (
            <LazyLoadImage
              src={product.images[1].url}
              alt={product.name}
              effect="blur"
              className="absolute inset-0 w-full h-full object-cover opacity-0 group-hover:opacity-100 transition-opacity duration-500"
            />
          )}
        </Link>

        {/* Badges */}
        <div className="absolute top-3 left-3 flex flex-col gap-1 z-10">
          {hasSale && (
            <span className="px-2.5 py-1 bg-rose text-navy text-[10px] font-bold uppercase tracking-wider rounded-full shadow-sm">
              Sale
            </span>
          )}
          {product.isFeatured && (
            <span className="px-2.5 py-1 bg-navy text-gold text-[10px] font-bold uppercase tracking-wider rounded-full shadow-sm">
              Featured
            </span>
          )}
        </div>

        {/* Wishlist Button */}
        <button
          onClick={handleWishlistToggle}
          className="absolute top-3 right-3 p-2 bg-white/80 backdrop-blur-md rounded-full text-navy hover:text-red-500 transition shadow-sm z-10"
        >
          <FiHeart className={`w-4 h-4 ${isInWishlist ? 'fill-red-500 text-red-500' : ''}`} />
        </button>

        {/* Flash Sale Timer Strip */}
        {timeLeft && (
          <div className="absolute bottom-0 inset-x-0 bg-navy/85 backdrop-blur-md text-cream py-1 px-3 flex items-center justify-between text-[11px] font-mono font-bold z-10">
            <span className="flex items-center gap-1 text-rose">
              <FiClock className="w-3 h-3 animate-spin" /> Flash Sale
            </span>
            <span>{timeLeft}</span>
          </div>
        )}

        {/* Hover Quick Actions */}
        <div className="absolute inset-x-0 bottom-3 flex justify-center gap-2 opacity-0 group-hover:opacity-100 transition-all duration-300 transform translate-y-2 group-hover:translate-y-0 z-10 px-4">
          <Link
            to={`/products/${product.slug}`}
            className="flex-1 py-2 bg-white/95 text-navy font-bold text-xs rounded-lg flex items-center justify-center gap-1 hover:bg-navy hover:text-cream transition shadow-md"
          >
            <FiEye className="w-3.5 h-3.5" /> View
          </Link>
          <button
            onClick={handleCompare}
            className="p-2 bg-white/95 text-navy hover:bg-gold hover:text-navy rounded-lg transition shadow-md"
            title="Compare Product"
          >
            <FiSliders className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="p-4 flex-1 flex flex-col justify-between">
        <div>
          <span className="text-[10px] uppercase font-bold tracking-widest text-gold">
            {product.brand}
          </span>
          <Link to={`/products/${product.slug}`} className="block">
            <h3 className="font-serif font-bold text-navy text-base leading-tight mt-0.5 line-clamp-1 group-hover:text-rose-dark transition">
              {product.name}
            </h3>
          </Link>

          {/* Rating */}
          <div className="flex items-center gap-1.5 mt-1.5">
            <StarRating rating={product.averageRating || 4.8} size="sm" />
            <span className="text-[11px] text-gray-500">({product.reviewCount || 12})</span>
          </div>
        </div>

        {/* Price & Add to Cart */}
        <div className="mt-4 pt-3 border-t border-cream/50 flex items-center justify-between">
          <div>
            <div className="flex items-baseline gap-1.5">
              <span className="font-serif font-bold text-navy text-lg">
                ₹{currentPrice.toFixed(0)}
              </span>
              {hasSale && (
                <span className="text-xs text-gray-400 line-through font-normal">
                  ₹{mainVariant.price.toFixed(0)}
                </span>
              )}
            </div>
          </div>

          <button
            onClick={handleAddToCart}
            className="p-2.5 bg-cream text-navy rounded-full hover:bg-rose-dark hover:text-navy transition shadow-sm"
            title="Add to Cart"
          >
            <FiShoppingBag className="w-4 h-4" />
          </button>
        </div>
      </div>
    </motion.div>
  );
};

export default ProductCard;
