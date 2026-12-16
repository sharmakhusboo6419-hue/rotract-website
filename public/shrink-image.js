// Makes a photo small enough to upload (Vercel refuses requests over about 4.5 MB).
async function shrinkImage(file, maxBytes) {
  const sendable = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type);
  if (sendable && file.size <= maxBytes) return file;

  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (error) {
    throw new Error(`"${file.name}" could not be opened. Please save it as a JPG or PNG and try again.`);
  }

  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  for (const [edge, quality] of [[1920, 0.85], [1600, 0.8], [1280, 0.75], [1024, 0.7], [800, 0.6]]) {
    const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (blob && blob.size <= maxBytes) {
      return new File([blob], file.name.replace(/\.[^.]*$/, '') + '.jpg', { type: 'image/jpeg' });
    }
  }
  throw new Error(`"${file.name}" is too large to upload.`);
}
