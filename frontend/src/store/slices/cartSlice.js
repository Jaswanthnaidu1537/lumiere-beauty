import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { cartAPI } from '../../services/api';

const guestCartFromStorage = localStorage.getItem('guestCart') ? JSON.parse(localStorage.getItem('guestCart')) : [];

export const fetchCart = createAsyncThunk('cart/fetch', async (_, { rejectWithValue }) => {
  try {
    const { data } = await cartAPI.get();
    return data;
  } catch (err) {
    return rejectWithValue(err.response?.data?.message || 'Failed to fetch cart');
  }
});

export const addToCartServer = createAsyncThunk('cart/add', async (itemData, { rejectWithValue }) => {
  try {
    const { data } = await cartAPI.add(itemData);
    return data;
  } catch (err) {
    return rejectWithValue(err.response?.data?.message || 'Failed to add item');
  }
});

export const updateCartQtyServer = createAsyncThunk('cart/updateQty', async ({ itemId, quantity }, { rejectWithValue }) => {
  try {
    const { data } = await cartAPI.updateQty(itemId, quantity);
    return data;
  } catch (err) {
    return rejectWithValue(err.response?.data?.message || 'Failed to update quantity');
  }
});

export const removeFromCartServer = createAsyncThunk('cart/remove', async (itemId, { rejectWithValue }) => {
  try {
    const { data } = await cartAPI.remove(itemId);
    return data;
  } catch (err) {
    return rejectWithValue(err.response?.data?.message || 'Failed to remove item');
  }
});

export const applyCartCouponThunk = createAsyncThunk('cart/applyCoupon', async (code, { rejectWithValue }) => {
  try {
    const { data } = await cartAPI.applyCoupon(code);
    return data;
  } catch (err) {
    return rejectWithValue(err.response?.data?.message || 'Coupon application failed');
  }
});

export const removeCartCouponThunk = createAsyncThunk('cart/removeCoupon', async (_, { rejectWithValue }) => {
  try {
    const { data } = await cartAPI.removeCoupon();
    return data;
  } catch (err) {
    return rejectWithValue(err.response?.data?.message || 'Failed to remove coupon');
  }
});

const cartSlice = createSlice({
  name: 'cart',
  initialState: {
    items: guestCartFromStorage,
    coupon: null,
    pricing: {
      subtotal: 0,
      shippingFee: 0,
      taxAmount: 0,
      couponDiscount: 0,
      pointsRedeemed: 0,
      pointsDiscount: 0,
      discountAmount: 0,
      total: 0
    },
    loading: false,
    error: null
  },
  reducers: {
    clearCartState: (state) => {
      state.items = [];
      state.coupon = null;
      state.pricing = { subtotal: 0, shippingFee: 0, taxAmount: 0, discountAmount: 0, total: 0 };
      localStorage.removeItem('guestCart');
    },
    // Guest cart fallback logic
    addGuestItem: (state, action) => {
      const { product, variant, quantity } = action.payload;
      const existing = state.items.find((i) => i.product._id === product._id && i.variant.sku === variant.sku);
      if (existing) {
        existing.quantity += quantity;
        existing.subtotal = existing.unitPrice * existing.quantity;
      } else {
        const unitPrice = variant.salePrice > 0 ? variant.salePrice : variant.price;
        state.items.push({
          _id: `guest_${Date.now()}`,
          product: { _id: product._id, name: product.name, slug: product.slug, brand: product.brand, images: product.images },
          variant: { sku: variant.sku, name: variant.name, price: variant.price, salePrice: variant.salePrice, stock: variant.stock },
          quantity,
          unitPrice,
          subtotal: unitPrice * quantity
        });
      }
      localStorage.setItem('guestCart', JSON.stringify(state.items));
      cartSlice.caseReducers.recalculateGuestTotals(state);
    },
    recalculateGuestTotals: (state) => {
      let sub = 0;
      state.items.forEach((i) => (sub += i.unitPrice * i.quantity));
      const ship = sub >= 999 || sub === 0 ? 0 : 99;
      const tax = Number((sub * 0.18).toFixed(2));
      state.pricing = {
        subtotal: sub,
        shippingFee: ship,
        taxAmount: tax,
        couponDiscount: 0,
        pointsRedeemed: 0,
        pointsDiscount: 0,
        discountAmount: 0,
        total: sub + ship + tax
      };
    }
  },
  extraReducers: (builder) => {
    const handleCartFulfilled = (state, action) => {
      state.loading = false;
      state.items = action.payload.items || [];
      state.pricing = action.payload.pricing || state.pricing;
      state.coupon = action.payload.coupon || null;
    };

    builder
      .addCase(fetchCart.fulfilled, handleCartFulfilled)
      .addCase(addToCartServer.fulfilled, handleCartFulfilled)
      .addCase(updateCartQtyServer.fulfilled, handleCartFulfilled)
      .addCase(removeFromCartServer.fulfilled, handleCartFulfilled)
      .addCase(applyCartCouponThunk.fulfilled, handleCartFulfilled)
      .addCase(removeCartCouponThunk.fulfilled, handleCartFulfilled);
  }
});

export const { clearCartState, addGuestItem, recalculateGuestTotals } = cartSlice.actions;
export default cartSlice.reducer;
