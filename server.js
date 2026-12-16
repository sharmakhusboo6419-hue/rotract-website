require('dotenv').config();

const crypto = require('crypto');
const express = require('express');
const path = require('path');
const multer = require('multer');
const mongoose = require('mongoose');

const Photo = require('./models/Photo');
const Achievement = require('./models/Achievement');
const Image = require('./models/Image');
const TeamMember = require('./models/TeamMember');
const Member = require('./models/Member');

const app = express();

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Uploads are kept in MongoDB, never on the server's disk: Vercel wipes its disk,
// so files saved there disappear and other visitors never see them.
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

let connecting = null;

async function connectDB() {
  if (mongoose.connection.readyState === 1) return;
  if (!connecting) {
    if (!process.env.MONGO_URI) {
      throw Object.assign(new Error('MONGO_URI is not set'), { databaseDown: true });
    }
    connecting = mongoose
      .connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 8000 })
      .catch(error => { throw Object.assign(error, { databaseDown: true }); })
      .finally(() => { connecting = null; });
  }
  await connecting;
}

const needsDatabase = (req, res, next) => connectDB().then(() => next(), next);

// Adding and deleting needs the shared club password (CLUB_PASSWORD in .env and on Vercel).
// With no password set, everything is refused rather than left open.
const digest = text => crypto.createHash('sha256').update(text).digest();

function requireClub(req, res, next) {
  const expected = (process.env.CLUB_PASSWORD || '').trim();
  if (!expected) {
    return res.status(503).json({ error: 'The club password has not been set up on the server yet.' });
  }
  let given = '';
  try {
    given = decodeURIComponent(req.get('X-Club-Password') || '');
  } catch (error) { /* a malformed password is a wrong password */ }
  if (!crypto.timingSafeEqual(digest(given), digest(expected))) {
    return res.status(401).json({ error: 'Wrong club password. Please sign in again.' });
  }
  next();
}

const imageUpload = (files, megabytes) => multer({
  storage: multer.memoryStorage(),
  fileFilter: (req, file, callback) => callback(null, IMAGE_TYPES.includes(file.mimetype)),
  limits: { files, fileSize: megabytes * 1024 * 1024 }
});
const galleryUpload = imageUpload(20, 15);
const achievementUpload = imageUpload(10, 10);

async function saveImages(files) {
  const images = await Image.insertMany(
    files.map(file => ({ data: file.buffer, contentType: file.mimetype }))
  );
  return images.map(image => `/api/images/${image._id}`);
}

// Deletes one entry together with its picture files.
const deleteEntry = (Model, imageUrlsOf) => async (req, res) => {
  const entry = mongoose.isValidObjectId(req.params.id) && await Model.findByIdAndDelete(req.params.id);
  if (!entry) return res.status(404).json({ error: 'This entry was already deleted.' });
  const imageIds = imageUrlsOf(entry)
    .map(url => /^\/api\/images\/([a-f0-9]{24})$/.exec(url))
    .filter(Boolean)
    .map(match => match[1]);
  await Image.deleteMany({ _id: { $in: imageIds } });
  res.json({ message: 'Deleted.' });
};

function sendImage(res, contentType, data) {
  res.set('Content-Type', contentType);
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Cache-Control', 'public, max-age=31536000, immutable');
  res.send(data);
}

app.get('/api/health', async (req, res) => {
  const connected = await connectDB().then(() => true, () => false);
  res.json({ status: 'ok', database: connected ? 'connected' : 'disconnected' });
});

app.post('/api/club-login', requireClub, (req, res) => res.json({ message: 'Signed in.' }));

app.delete('/api/photos/:id', requireClub, needsDatabase, deleteEntry(Photo, photo => [photo.imageUrl]));
app.delete('/api/achievements/:id', requireClub, needsDatabase, deleteEntry(Achievement, item => item.achPhotos));
app.delete('/api/members/:id', requireClub, needsDatabase, deleteEntry(TeamMember, member => [member.photoUrl]));

app.get('/api/images/:id', needsDatabase, async (req, res) => {
  const image = mongoose.isValidObjectId(req.params.id) && await Image.findById(req.params.id);
  if (!image) return res.status(404).json({ error: 'Image not found' });
  sendImage(res, image.contentType, image.data);
});

// Older photos hold the whole picture as text inside imageUrl; this serves them as normal images.
app.get('/api/photos/:id/image', needsDatabase, async (req, res) => {
  const photo = mongoose.isValidObjectId(req.params.id) && await Photo.findById(req.params.id);
  const match = photo && /^data:(image\/[a-z]+);base64,/.exec(photo.imageUrl);
  if (!match || !IMAGE_TYPES.includes(match[1])) return res.status(404).json({ error: 'Image not found' });
  sendImage(res, match[1], Buffer.from(photo.imageUrl.slice(match[0].length), 'base64'));
});

app.get('/api/photos', needsDatabase, async (req, res) => {
  // Leave embedded pictures in the database: together they are too big for one response.
  const photos = await Photo.aggregate([
    { $sort: { _id: -1 } },
    { $set: { imageUrl: { $cond: [
      { $eq: [{ $substrCP: ['$imageUrl', 0, 5] }, 'data:'] },
      { $concat: ['/api/photos/', { $toString: '$_id' }, '/image'] },
      '$imageUrl'
    ] } } }
  ]);
  res.json(photos);
});

app.post('/api/photos', requireClub, galleryUpload.array('photoImage', 20), needsDatabase, async (req, res) => {
  const { title, caption, imageUrl } = req.body || {};
  const files = req.files || [];
  const linkedImage = /^https?:\/\//i.test(imageUrl || '') ? imageUrl : '';
  if (!title || (!linkedImage && files.length === 0)) {
    return res.status(400).json({ error: 'A title and a JPG, PNG, WebP or GIF image are required.' });
  }
  const imageUrls = files.length > 0 ? await saveImages(files) : [linkedImage];
  const photos = await Photo.insertMany(
    imageUrls.map(url => ({ title, caption: caption || '', imageUrl: url }))
  );
  res.status(201).json({ message: 'Photo uploaded!', photos });
});

app.get('/api/achievements', needsDatabase, async (req, res) => {
  res.json(await Achievement.find().sort({ _id: -1 }));
});

app.post('/api/achievements', requireClub, achievementUpload.array('achPhotos', 10), needsDatabase, async (req, res) => {
  const { title, description, category } = req.body || {};
  if (!title || !description) {
    return res.status(400).json({ error: 'Title and description required' });
  }
  const achievement = await Achievement.create({
    title,
    description,
    category: category || 'General',
    achPhotos: await saveImages(req.files || [])
  });
  res.status(201).json({ message: 'Achievement submitted!', achievement });
});

// Team members added from the Meet Us page. Join applications live in the separate "members"
// collection with private emails and phone numbers: never return those here.
app.get('/api/members', needsDatabase, async (req, res) => {
  res.json(await TeamMember.find().select('name role email photoUrl bio year').sort({ _id: 1 }));
});

app.post('/api/members', requireClub, galleryUpload.single('memberPhoto'), needsDatabase, async (req, res) => {
  const { name, role, email, bio, year } = req.body || {};
  if (!name || !role || !req.file) {
    return res.status(400).json({ error: 'Name, role and a JPG, PNG, WebP or GIF photo are required.' });
  }
  const [photoUrl] = await saveImages([req.file]);
  const member = await TeamMember.create({ name, role, email, bio, year: year || undefined, photoUrl });
  res.status(201).json({ message: 'Member added!', member });
});

// Join Us applications. They hold private contact details, so nothing here sends them back.
app.post('/api/join', needsDatabase, async (req, res) => {
  const body = req.body || {};
  const [name, email, phone, interests, reason] = ['name', 'email', 'phone', 'interests', 'reason']
    .map(key => String(body[key] || '').trim().slice(0, 3000));
  if (!name || !email || !phone) {
    return res.status(400).json({ error: 'Name, email and phone number are required.' });
  }
  const alreadyApplied = { error: 'An application with this email address has already been submitted.' };
  if (await Member.exists({ email }).collation({ locale: 'en', strength: 2 })) {
    return res.status(409).json(alreadyApplied);
  }
  try {
    await Member.create({ name, email, phone, interests, reason });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json(alreadyApplied);
    throw error;
  }
  res.status(201).json({ message: 'Application submitted! Thank you for applying to join us.' });
});

app.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    const messages = {
      LIMIT_FILE_SIZE: req.path === '/api/achievements' ? 'Each achievement image must be 10 MB or smaller.' : 'Each image must be 15 MB or smaller.',
      LIMIT_FILE_COUNT: 'You can upload up to 20 images at a time.',
      LIMIT_UNEXPECTED_FILE: 'Please choose image files only.'
    };
    return res.status(400).json({ error: messages[error.code] || 'The selected files could not be uploaded.' });
  }

  if (error && error.databaseDown) {
    console.error('Database error:', error.message);
    return res.status(503).json({ error: 'The photo storage is not reachable right now. Please try again later.' });
  }

  if (error) {
    console.error('Upload error:', error);
    return res.status(500).json({ error: 'The upload server encountered an unexpected error.' });
  }

  next();
});

if (require.main === module) {
  const port = process.env.PORT || 5000;
  app.listen(port, () => console.log(`Server running on port ${port}`));
}

module.exports = app;
