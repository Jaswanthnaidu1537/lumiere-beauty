const mongoose = require('mongoose');
const dotenv = require('dotenv');
const path = require('path');
const User = require('../models/User');
const Category = require('../models/Category');
const Product = require('../models/Product');
const Coupon = require('../models/Coupon');

dotenv.config({ path: path.join(__dirname, '../../.env') });

const seedData = async () => {
  try {
    const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/lumiere';
    console.log(`Connecting to Mongo for seeding: ${mongoUri}`);
    await mongoose.connect(mongoUri);

    console.log('🧹 Clearing existing data...');
    await Promise.all([
      User.deleteMany(),
      Category.deleteMany(),
      Product.deleteMany(),
      Coupon.deleteMany()
    ]);

    console.log('👤 Creating default users...');
    const superadmin = await User.create({
      name: 'Super Admin',
      email: 'superadmin@beauty.com',
      password: 'SuperAdmin@2025!',
      role: 'superadmin',
      isEmailVerified: true,
      points: 1000
    });

    const admin = await User.create({
      name: 'Lumière Admin',
      email: 'admin@beauty.com',
      password: 'Admin@2025!',
      role: 'admin',
      isEmailVerified: true
    });

    const customer = await User.create({
      name: 'Sophia Loren',
      email: 'customer@beauty.com',
      password: 'Customer@2025!',
      role: 'customer',
      isEmailVerified: true,
      points: 500,
      addresses: [
        {
          label: 'Home',
          street: '42 Rose Blossom Boulevard',
          city: 'Mumbai',
          state: 'Maharashtra',
          pincode: '400001',
          isDefault: true
        }
      ]
    });

    console.log('🏷️ Creating Categories...');
    const catSkincare = await Category.create({
      name: 'Skincare',
      description: 'Luminous serums, hydrators, and restorative elixirs.',
      image: { url: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=800' },
      sortOrder: 1
    });

    const catMakeup = await Category.create({
      name: 'Makeup',
      description: 'High-pigment foundations, lip colors, and radiance powders.',
      image: { url: 'https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?w=800' },
      sortOrder: 2
    });

    const catHaircare = await Category.create({
      name: 'Haircare',
      description: 'Nourishing botanical oils, masques, and styling treatments.',
      image: { url: 'https://images.unsplash.com/photo-1527799820374-dcf8d9d4a388?w=800' },
      sortOrder: 3
    });

    const catFragrance = await Category.create({
      name: 'Fragrance',
      description: 'Artisanal eau de parfums infused with rare essential botanicals.',
      image: { url: 'https://images.unsplash.com/photo-1541643600914-78b084683601?w=800' },
      sortOrder: 4
    });

    const catBathBody = await Category.create({
      name: 'Bath & Body',
      description: 'Velvety body oils, exfoliating scrubs, and aromatic washes.',
      image: { url: 'https://images.unsplash.com/photo-1608248597263-00079e9658e4?w=800' },
      sortOrder: 5
    });

    console.log('💄 Creating Products...');
    const productsData = [
      {
        name: 'Radiance Elixir Vitamin C Serum',
        shortDescription: '15% L-Ascorbic Acid + Ferulic Acid Glow Booster',
        description: 'An advanced antioxidants-packed serum that brightens skin tone, reduces dark spots, and shields against urban environmental stressors.',
        ingredients: 'Water, L-Ascorbic Acid (15%), Tocopherol (Vitamin E), Ferulic Acid, Hyaluronic Acid, Rosehip Oil.',
        howToUse: 'Apply 4-5 drops onto cleansed face and neck morning and night before moisturizers.',
        safetyInfo: 'Patch test before use. Store in a cool dark place.',
        brand: 'Lumière Atelier',
        category: catSkincare._id,
        images: [
          { url: 'https://images.unsplash.com/photo-1620916566398-39f1143ab7be?w=800', isMain: true },
          { url: 'https://images.unsplash.com/photo-1608248597263-00079e9658e4?w=800', isMain: false }
        ],
        variants: [
          { name: '30ml', sku: 'RAD-ELX-30ML', price: 1499, salePrice: 1299, stock: 45, weight: '120g' },
          { name: '50ml', sku: 'RAD-ELX-50ML', price: 2299, salePrice: 1999, stock: 20, weight: '180g' }
        ],
        tags: ['Glow', 'Brightening', 'Vitamin C', 'Anti-Aging'],
        skinType: ['Oily', 'Combination', 'Normal', 'Dry'],
        averageRating: 4.9,
        reviewCount: 28,
        totalSold: 142,
        isFeatured: true,
        flashSaleEnd: new Date(Date.now() + 48 * 60 * 60 * 1000)
      },
      {
        name: 'Hydra-Plump Peptide Moisture Cream',
        shortDescription: 'Deep hydration barrier repair cream with 5 Ceramide complex',
        description: 'Velvety rich barrier repair cream that locks in 72-hour deep moisture, plumping fine lines and leaving a dewy silk touch finish.',
        ingredients: 'Ceramide NP, AP, EOP, Matrixyl 3000 Peptides, Squalane, Centella Asiatica Extract.',
        howToUse: 'Warm a pearl-sized amount between fingers and gently massage into clean skin.',
        safetyInfo: 'Hypoallergenic and non-comedogenic.',
        brand: 'Lumière Atelier',
        category: catSkincare._id,
        images: [
          { url: 'https://images.unsplash.com/photo-1598440947619-2c35fc9aa908?w=800', isMain: true }
        ],
        variants: [
          { name: '50g', sku: 'HYD-PLM-50G', price: 1899, salePrice: 1599, stock: 30, weight: '150g' }
        ],
        tags: ['Hydration', 'Barrier Repair', 'Peptides', 'Anti-Aging'],
        skinType: ['Dry', 'Sensitive', 'Normal', 'Combination'],
        averageRating: 4.8,
        reviewCount: 19,
        totalSold: 98,
        isFeatured: true
      },
      {
        name: 'Velvet Silk Matte Lipstick — Rose Cashmere',
        shortDescription: 'Weightless 12-Hour Hydrating Matte Lipstick',
        description: 'Infused with hydrating macadamia oil and vitamin E, this weightless matte formula glides smoothly for lush, feather-light lip color.',
        ingredients: 'Dimethicone, Macadamia Seed Oil, Tocopheryl Acetate, Pigments (CI 77891, CI 77491).',
        howToUse: 'Apply directly starting from the center of lips outwards.',
        safetyInfo: 'Dermatologically tested.',
        brand: 'Maison de Beauté',
        category: catMakeup._id,
        images: [
          { url: 'https://images.unsplash.com/photo-1586495777744-4413f21062fa?w=800', isMain: true }
        ],
        variants: [
          { name: '3.8g - Rose Cashmere', sku: 'LIP-VEL-ROSE', price: 999, salePrice: 849, stock: 50, weight: '30g' },
          { name: '3.8g - Crimson Royale', sku: 'LIP-VEL-CRIM', price: 999, salePrice: 849, stock: 12, weight: '30g' }
        ],
        tags: ['Lipstick', 'Matte', 'Hydrating', 'Makeup'],
        skinType: ['All'],
        averageRating: 4.7,
        reviewCount: 42,
        totalSold: 210,
        isFeatured: true
      },
      {
        name: 'Luminous Gold Glow Bronzing Powder',
        shortDescription: 'Ultra-fine shimmering baked bronze highlighter',
        description: 'Infused with real micro-fine gold particles to impart a sun-kissed luminous bronze filter across cheekbones and collarbones.',
        ingredients: 'Mica, Gold Leaf Flakes, Jojoba Oil, Silica, Vitamin E.',
        howToUse: 'Dust across high points of face using a fluffy powder brush.',
        safetyInfo: 'For external cosmetic use only.',
        brand: 'Maison de Beauté',
        category: catMakeup._id,
        images: [
          { url: 'https://images.unsplash.com/photo-1512496015851-a90fb38ba796?w=800', isMain: true }
        ],
        variants: [
          { name: '10g - Solar Glow', sku: 'BRZ-GLD-SOL', price: 1699, salePrice: 0, stock: 18, weight: '80g' }
        ],
        tags: ['Highlighter', 'Glow', 'Bronzer', 'Makeup'],
        skinType: ['All'],
        averageRating: 4.9,
        reviewCount: 15,
        totalSold: 75,
        isFeatured: true
      },
      {
        name: 'Botanical Repair Argan & Rose Hair Oil',
        shortDescription: 'Pre-Wash & Finishing Gloss Hair Treatment',
        description: 'Formulated with cold-pressed Moroccan Argan Oil and Damask Rose extract to tame frizz, seal split ends, and impart mirror shine.',
        ingredients: 'Argania Spinosa Kernel Oil, Rosa Damascena Flower Oil, Camellia Seed Oil, Vitamin E.',
        howToUse: 'Smooth 2-3 drops through towel-dried ends or apply overnight as an intensive oil mask.',
        safetyInfo: 'Silicone and paraben free.',
        brand: 'Botanique Rare',
        category: catHaircare._id,
        images: [
          { url: 'https://images.unsplash.com/photo-1535585209827-a15fcdbc4c2d?w=800', isMain: true }
        ],
        variants: [
          { name: '100ml', sku: 'HAR-BOT-100ML', price: 1299, salePrice: 1099, stock: 35, weight: '220g' }
        ],
        tags: ['Hair Oil', 'Frizz Control', 'Shine', 'Argan'],
        skinType: ['All'],
        averageRating: 4.6,
        reviewCount: 31,
        totalSold: 130,
        isFeatured: false
      },
      {
        name: 'Maison De Rose Eau De Parfum 100ml',
        shortDescription: 'Sensual Damask Rose, Amber & Patchouli Floral EDP',
        description: 'An enchanting bouquet of wild French Damask roses layered over warm golden amber and velvety white musk.',
        ingredients: 'Alcohol Denat., Parfum (Fragrance), Rosa Damascena Extract, Amber, Patchouli, Benzyl Salicylate.',
        howToUse: 'Spritz onto pulse points at wrists, neck, and behind ears.',
        safetyInfo: 'Flammable. Keep away from heat and direct flame.',
        brand: 'Maison de Beauté',
        category: catFragrance._id,
        images: [
          { url: 'https://images.unsplash.com/photo-1541643600914-78b084683601?w=800', isMain: true }
        ],
        variants: [
          { name: '100ml EDP', sku: 'FRG-ROS-100ML', price: 4999, salePrice: 4299, stock: 15, weight: '450g' }
        ],
        tags: ['Perfume', 'Rose', 'Luxury', 'Fragrance'],
        skinType: ['All'],
        averageRating: 5.0,
        reviewCount: 8,
        totalSold: 34,
        isFeatured: true
      },
      {
        name: 'French Lavender & Vanilla Sugar Body Scrub',
        shortDescription: 'Exfoliating organic cane sugar & shea butter polish',
        description: 'Gently sloughs away dead skin cells leaving your body silky smooth, moisturized, and delicately scented with organic lavender blossoms.',
        ingredients: 'Sucrose (Cane Sugar), Butyrospermum Parkii (Shea Butter), Lavandula Angustifolia Oil, Vanilla Planifolia Extract.',
        howToUse: 'Massage onto damp skin in circular motions during shower, then rinse warm.',
        safetyInfo: 'For body use only.',
        brand: 'Botanique Rare',
        category: catBathBody._id,
        images: [
          { url: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=800', isMain: true }
        ],
        variants: [
          { name: '250g', sku: 'BTH-SCR-250G', price: 899, salePrice: 749, stock: 40, weight: '300g' }
        ],
        tags: ['Body Scrub', 'Exfoliating', 'Lavender', 'Bath'],
        skinType: ['All'],
        averageRating: 4.8,
        reviewCount: 22,
        totalSold: 88,
        isFeatured: false
      }
    ];

    for (const prod of productsData) {
      await Product.create(prod);
    }

    console.log('🎟️ Creating Coupons...');
    await Coupon.create({
      code: 'WELCOME10',
      description: '10% discount on your first order',
      type: 'percentage',
      value: 10,
      minOrderValue: 500,
      maxDiscount: 300,
      expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000)
    });

    await Coupon.create({
      code: 'LUMIERE500',
      description: 'Flat ₹500 off on orders above ₹2500',
      type: 'fixed',
      value: 500,
      minOrderValue: 2500,
      expiresAt: new Date(Date.now() + 180 * 24 * 60 * 60 * 1000)
    });

    console.log('✅ SEEDING COMPLETE!');
    console.log('----------------------------------------------------');
    console.log('Superadmin: superadmin@beauty.com / SuperAdmin@2025!');
    console.log('Admin:      admin@beauty.com / Admin@2025!');
    console.log('Customer:   customer@beauty.com / Customer@2025!');
    console.log('----------------------------------------------------');
    process.exit(0);
  } catch (err) {
    console.error('❌ Seeding failed:', err);
    process.exit(1);
  }
};

seedData();
