/**
 * HSV-based chroma key algorithm.
 * Runs in both main thread (preview) and Web Worker (batch).
 */

export function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  const s = max === 0 ? 0 : d / max;
  const v = max;

  if (d !== 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }

  return [h * 360, s, v];
}

export function hexToHsv(hex) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return rgbToHsv(r, g, b);
}

function isChromaKey(r, g, b, targetH, hueTol, satThreshold) {
  const [h, s] = rgbToHsv(r, g, b);
  const hueDiff = Math.min(Math.abs(h - targetH), 360 - Math.abs(h - targetH));
  return hueDiff <= hueTol && s >= satThreshold / 100;
}

/**
 * Process ImageData in-place applying chroma key removal.
 * Returns a new ImageData with transparent pixels where chroma key matched.
 */
export function processImageData(imageData, options) {
  const { targetColor = '#00ff00', hueTolerance = 40, satThreshold = 30, featherRadius = 1, erodeEdge = true } = options;

  const [targetH] = hexToHsv(targetColor);
  const width = imageData.width;
  const height = imageData.height;

  // Work on a copy
  const src = new Uint8ClampedArray(imageData.data);
  const out = new Uint8ClampedArray(src);

  const idx = (x, y) => (y * width + x) * 4;

  // Pass 1: Mark chroma key pixels as fully transparent
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y);
      const r = src[i], g = src[i + 1], b = src[i + 2];
      if (isChromaKey(r, g, b, targetH, hueTolerance, satThreshold)) {
        out[i + 3] = 0;
      }
    }
  }

  // Pass 2: Erode — remove 1px green fringe adjacent to transparent
  if (erodeEdge) {
    const eroded = new Uint8ClampedArray(out);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = idx(x, y);
        if (out[i + 3] === 0) continue; // already transparent

        // Check 4-connected neighbours
        const neighbors = [
          x > 0          && out[idx(x - 1, y) + 3] === 0,
          x < width - 1  && out[idx(x + 1, y) + 3] === 0,
          y > 0          && out[idx(x, y - 1) + 3] === 0,
          y < height - 1 && out[idx(x, y + 1) + 3] === 0,
        ];
        if (neighbors.some(Boolean)) {
          eroded[i + 3] = 0;
        }
      }
    }
    out.set(eroded);
  }

  // Pass 3: Feather — smooth edges within featherRadius
  if (featherRadius > 0) {
    const feathered = new Uint8ClampedArray(out);
    const r = Math.round(featherRadius);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = idx(x, y);
        const alpha = out[i + 3];
        // Only apply feathering to edge pixels (opaque pixels adjacent to transparent)
        if (alpha !== 255) continue;

        let hasTransparentNeighbor = false;
        for (let dy = -r; dy <= r && !hasTransparentNeighbor; dy++) {
          for (let dx = -r; dx <= r && !hasTransparentNeighbor; dx++) {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
            if (out[idx(nx, ny) + 3] === 0) hasTransparentNeighbor = true;
          }
        }

        if (hasTransparentNeighbor) {
          // Average alpha of neighbours within radius
          let sum = 0, count = 0;
          for (let dy = -r; dy <= r; dy++) {
            for (let dx = -r; dx <= r; dx++) {
              const nx = x + dx, ny = y + dy;
              if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
              sum += out[idx(nx, ny) + 3];
              count++;
            }
          }
          feathered[i + 3] = Math.round(sum / count);
        }
      }
    }
    out.set(feathered);
  }

  return new ImageData(out, width, height);
}
