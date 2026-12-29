const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

dotenv.config({ path: path.join(__dirname, '../../.env') });

const Product = require('../models/Product');
const { cloudinary, isCloudinaryConfigured, LOCAL_UPLOAD_DIR } = require('../config/cloudinary');

const includeExternal = process.argv.includes('--include-external');

const migrate = async () => {
  if (!isCloudinaryConfigured) {
    console.error(
      '❌ Cloudinary credentials are not configured in backend/.env.\n' +
        'Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET first, then re-run this script.'
    );
    process.exit(1);
  }

  if (!process.env.MONGO_URI) {
    console.error('❌ MONGO_URI is missing in backend/.env');
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGO_URI);
  console.log('✅ Connected to MongoDB');

  const products = await Product.find({});
  let migratedCount = 0;
  let skippedCount = 0;
  const failed = [];

  for (const product of products) {
    let changed = false;

    for (const img of product.images) {
      if (img.url && img.url.includes('res.cloudinary.com')) {
        skippedCount++;
        continue;
      }

      try {
        if (img.public_id && img.public_id.startsWith('local:')) {
          const filename = path.basename(img.public_id.slice('local:'.length));
          const filePath = path.join(LOCAL_UPLOAD_DIR, filename);
          if (!fs.existsSync(filePath)) {
            console.warn(`⚠️ Local file missing, skipping: ${filename}`);
            skippedCount++;
            continue;
          }
          const uploaded = await cloudinary.uploader.upload(filePath, {
            folder: 'lumiere/products',
            transformation: [{ width: 800, height: 800, crop: 'limit', quality: 'auto' }]
          });
          img.public_id = uploaded.public_id;
          img.url = uploaded.secure_url;
          changed = true;
          migratedCount++;
          console.log(`☁️ Uploaded local image for "${product.name}"`);
        } else if (includeExternal && img.url && /^https?:\/\//.test(img.url)) {
          const uploaded = await cloudinary.uploader.upload(img.url, {
            folder: 'lumiere/products',
            transformation: [{ width: 800, height: 800, crop: 'limit', quality: 'auto' }]
          });
          img.public_id = uploaded.public_id;
          img.url = uploaded.secure_url;
          changed = true;
          migratedCount++;
          console.log(`☁️ Uploaded external image for "${product.name}"`);
        } else {
          skippedCount++;
        }
      } catch (uploadErr) {
        failed.push({ product: product.name, url: img.url, error: uploadErr.message });
        console.warn(`⚠️ Failed to upload image for "${product.name}": ${uploadErr.message}`);
      }
    }

    if (changed) {
      await product.save();
    }
  }

  console.log(`\n✅ Migration complete! Uploaded: ${migratedCount} | Skipped: ${skippedCount} | Failed: ${failed.length}`);
  if (failed.length > 0) {
    console.log('Failed URLs:', failed);
  }
  await mongoose.connection.close();
};

migrate().catch((err) => {
  console.error('❌ Migration failed:', err.message);
  process.exit(1);
});
