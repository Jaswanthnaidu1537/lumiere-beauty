const mongoose = require('mongoose');
const slugify = require('slugify');

const variantSchema = new mongoose.Schema({
  name: { type: String, required: true }, // e.g. "50ml", "100ml", "Shade 01"
  sku: { type: String, required: true },
  price: { type: Number, required: true, min: 0 },
  salePrice: { type: Number, default: 0, min: 0 },
  stock: { type: Number, required: true, default: 0, min: 0 },
  weight: { type: String, default: '100g' },
  isActive: { type: Boolean, default: true }
});

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, unique: true, lowercase: true },
    description: { type: String, required: true },
    shortDescription: { type: String, default: '' },
    ingredients: { type: String, default: '' },
    howToUse: { type: String, default: '' },
    safetyInfo: { type: String, default: '' },
    brand: { type: String, required: true, trim: true },
    category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true },
    images: [
      {
        public_id: { type: String, default: '' },
        url: { type: String, required: true },
        isMain: { type: Boolean, default: false }
      }
    ],
    variants: [variantSchema],
    tags: [{ type: String, trim: true }],
    skinType: [{ type: String, trim: true }], // 'Oily', 'Dry', 'Combination', 'Sensitive', 'Normal', 'All'
    averageRating: { type: Number, default: 0, min: 0, max: 5 },
    reviewCount: { type: Number, default: 0 },
    totalSold: { type: Number, default: 0 },
    isFeatured: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    flashSaleEnd: { type: Date, default: null },
    bundleItems: [
      {
        product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
        discountPercent: { type: Number, default: 10 }
      }
    ],
    metaTitle: { type: String, default: '' },
    metaDescription: { type: String, default: '' }
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
  }
);

productSchema.index({ name: 'text', description: 'text', brand: 'text', tags: 'text' });
productSchema.index({ category: 1, isActive: 1, isFeatured: 1, totalSold: -1 });

productSchema.pre('save', function () {
  if (this.isModified('name') || !this.slug) {
    this.slug = slugify(this.name, { lower: true, strict: true }) + '-' + Math.floor(1000 + Math.random() * 9000);
  }
});

productSchema.virtual('effectivePrice').get(function () {
  if (this.variants && this.variants.length > 0) {
    const mainVar = this.variants[0];
    return mainVar.salePrice > 0 ? mainVar.salePrice : mainVar.price;
  }
  return 0;
});

module.exports = mongoose.model('Product', productSchema);
