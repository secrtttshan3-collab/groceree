import { PHOTO_MAX_BYTES, PHOTO_MAX_SIDE } from './config';

/** Never enlarges. */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  const fit = (n: number) => Math.max(1, Math.round(n * scale));
  return { width: fit(width), height: fit(height) };
}

/** Redraws any picture as a small JPEG, which also drops its hidden details, such as where it was taken. Rejects when it is not a picture. */
export async function shrink(file: Blob): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    // Unlike createImageBitmap on older phones, an <img> comes out the right way up.
    const img = new Image();
    await new Promise<void>((done, failed) => {
      img.onload = () => done();
      img.onerror = () => failed(new Error('not a picture'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    for (let max = PHOTO_MAX_SIDE; ; max /= 2) {
      const { width, height } = fitWithin(img.naturalWidth, img.naturalHeight, max);
      canvas.width = width;
      canvas.height = height;
      const pen = canvas.getContext('2d')!;
      pen.fillStyle = '#fff'; // a JPEG has no see-through parts
      pen.fillRect(0, 0, width, height);
      pen.drawImage(img, 0, 0, width, height);
      for (const quality of [0.8, 0.6, 0.4]) {
        const jpeg = canvas.toDataURL('image/jpeg', quality).split('data:image/jpeg;base64,')[1];
        if (!jpeg) throw new Error('the picture could not be drawn'); // out of memory
        if (atob(jpeg).length <= PHOTO_MAX_BYTES) return jpeg;
      }
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}
