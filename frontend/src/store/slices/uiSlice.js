import { createSlice } from '@reduxjs/toolkit';

const uiSlice = createSlice({
  name: 'ui',
  initialState: {
    cartDrawerOpen: false,
    searchOpen: false,
    mobileMenuOpen: false,
    compareList: JSON.parse(localStorage.getItem('compareList') || '[]'),
    compareDrawerOpen: false
  },
  reducers: {
    toggleCartDrawer: (state, action) => {
      state.cartDrawerOpen = action.payload !== undefined ? action.payload : !state.cartDrawerOpen;
    },
    toggleSearchModal: (state, action) => {
      state.searchOpen = action.payload !== undefined ? action.payload : !state.searchOpen;
    },
    toggleMobileMenu: (state, action) => {
      state.mobileMenuOpen = action.payload !== undefined ? action.payload : !state.mobileMenuOpen;
    },
    addToCompare: (state, action) => {
      const product = action.payload;
      if (!state.compareList.find((p) => p._id === product._id) && state.compareList.length < 3) {
        state.compareList.push(product);
        localStorage.setItem('compareList', JSON.stringify(state.compareList));
      }
    },
    removeFromCompare: (state, action) => {
      state.compareList = state.compareList.filter((p) => p._id !== action.payload);
      localStorage.setItem('compareList', JSON.stringify(state.compareList));
    },
    clearCompareList: (state) => {
      state.compareList = [];
      localStorage.removeItem('compareList');
    },
    toggleCompareDrawer: (state, action) => {
      state.compareDrawerOpen = action.payload !== undefined ? action.payload : !state.compareDrawerOpen;
    }
  }
});

export const {
  toggleCartDrawer,
  toggleSearchModal,
  toggleMobileMenu,
  addToCompare,
  removeFromCompare,
  clearCompareList,
  toggleCompareDrawer
} = uiSlice.actions;

export default uiSlice.reducer;
