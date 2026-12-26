const longest = 1600;
/** Shrinks a camera picture so that it uploads over a weak connection. */
export async function compress(file) {
  const image = await createImageBitmap(file, {
    imageOrientation: 'from-image',
  });
  const scale = Math.min(1, longest / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.8),
  );
  if (!blob) throw new Error('The photograph could not be read.');
  return blob;
}
