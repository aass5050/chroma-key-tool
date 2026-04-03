/**
 * Sprite sheet splitter.
 * Splits an ImageData into a grid of frames (cols × rows).
 * Each frame is a new ImageData cropped from the source.
 */

export function splitImageData(imageData, cols, rows) {
  const frameW = Math.floor(imageData.width / cols);
  const frameH = Math.floor(imageData.height / rows);
  const frames = [];

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const frame = extractFrame(imageData, col * frameW, row * frameH, frameW, frameH, imageData.width);
      frames.push({ row, col, imageData: frame });
    }
  }
  return frames;
}

function extractFrame(src, x, y, w, h, srcWidth) {
  const out = new ImageData(w, h);
  for (let fy = 0; fy < h; fy++) {
    for (let fx = 0; fx < w; fx++) {
      const si = ((y + fy) * srcWidth + (x + fx)) * 4;
      const di = (fy * w + fx) * 4;
      out.data[di]     = src.data[si];
      out.data[di + 1] = src.data[si + 1];
      out.data[di + 2] = src.data[si + 2];
      out.data[di + 3] = src.data[si + 3];
    }
  }
  return out;
}

/**
 * Convert a single ImageData frame to a PNG Blob via OffscreenCanvas.
 */
export function frameToBlob(imageData) {
  const canvas = new OffscreenCanvas(imageData.width, imageData.height);
  canvas.getContext('2d').putImageData(imageData, 0, 0);
  return canvas.convertToBlob({ type: 'image/png' });
}
