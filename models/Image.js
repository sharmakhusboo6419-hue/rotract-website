const mongoose = require('mongoose');

// The picture files themselves. Photos and achievements point here with /api/images/<id>.
const imageSchema = new mongoose.Schema({
  data: { type: Buffer, required: true },
  contentType: { type: String, required: true },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.models.Image || mongoose.model('Image', imageSchema);
