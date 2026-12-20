// Recolour at the same size as a plain skin, even when the browser ignores
// the bitmap resize options. Never make a full-size palette canvas first.
import { bake } from './palette-bake.js';
import { decodeScaledBitmap } from './gpu.js';

let line = Promise.resolve();
self.onmessage = (e) => { line = line.then(() => bakeOne(e.data)); };

async function bakeOne({ id, blob, scale, pal, cap, step }) {
  let bmp, cv, out;
  try {
    bmp = await decodeScaledBitmap(blob, scale, cap, step);
    cv = new OffscreenCanvas(bmp.width, bmp.height);
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.drawImage(bmp, 0, 0);
    bmp.close();
    bmp = null;
    const img = cx.getImageData(0, 0, cv.width, cv.height);
    bake(img.data, pal);
    cx.putImageData(img, 0, 0);
    out = cv.transferToImageBitmap();
    self.postMessage({ id, bmp: out }, [out]);
    out = null;
  } catch (err) {
    self.postMessage({ id, error: String(err) });
  } finally {
    bmp?.close();
    out?.close();
    if (cv) cv.width = cv.height = 0;
  }
}
