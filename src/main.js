import { BatchProcessor } from './batchProcessor.js';
import {
  initDropZone,
  renderFileList,
  updateFileStatus,
  setActiveFileItem,
  renderBeforeAfter,
  setProgress,
  showProgress,
  hideProgress,
  debounce,
  renderGridOverlay,
  renderFrameStrip,
} from './ui.js';
import { splitImageData, frameToBlob } from './spriteSplitter.js';

// ── DOM refs ──────────────────────────────────────────────────────────────────
const dropZone        = document.getElementById('drop-zone');
const fileList        = document.getElementById('file-list');
const beforeCanvas    = document.getElementById('canvas-before');
const afterCanvas     = document.getElementById('canvas-after');
const overlayCanvas   = document.getElementById('canvas-overlay');
const progressWrap    = document.getElementById('progress-wrap');
const progressBar     = document.getElementById('progress-bar');
const progressText    = document.getElementById('progress-text');
const btnDownload     = document.getElementById('btn-download');
const btnDownloadAll  = document.getElementById('btn-download-all');
const frameStripWrap  = document.getElementById('frame-strip-wrap');
const frameStrip      = document.getElementById('frame-strip');
const frameStripCount = document.getElementById('frame-strip-count');
const splitInfo       = document.getElementById('split-info');

// Chroma key controls
const colorPicker   = document.getElementById('param-color');
const hueSlider     = document.getElementById('param-hue');
const hueVal        = document.getElementById('val-hue');
const satSlider     = document.getElementById('param-sat');
const satVal        = document.getElementById('val-sat');
const featherSlider = document.getElementById('param-feather');
const featherVal    = document.getElementById('val-feather');
const erodeToggle   = document.getElementById('param-erode');

// Sprite split controls
const splitToggle   = document.getElementById('param-split');
const colsSlider    = document.getElementById('param-cols');
const colsVal       = document.getElementById('val-cols');
const rowsSlider    = document.getElementById('param-rows');
const rowsVal       = document.getElementById('val-rows');
const splitControls = document.getElementById('split-controls');

// ── State ─────────────────────────────────────────────────────────────────────
const processor = new BatchProcessor(new URL('./worker.js', import.meta.url));
let activeId = null;
let originalImages = {};
let isProcessing = false;
let currentFrames = [];   // frames for active image (if split enabled)

function getChromaOptions() {
  return {
    targetColor: colorPicker.value,
    hueTolerance: Number(hueSlider.value),
    satThreshold: Number(satSlider.value),
    featherRadius: Number(featherSlider.value),
    erodeEdge: erodeToggle.checked,
  };
}

function getSplitOptions() {
  return {
    enabled: splitToggle.checked,
    cols: Number(colsSlider.value),
    rows: Number(rowsSlider.value),
  };
}

// ── Load original image ───────────────────────────────────────────────────────
async function loadOriginalImage(entry) {
  if (originalImages[entry.id]) return originalImages[entry.id];
  return new Promise((resolve) => {
    const url = URL.createObjectURL(entry.file);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.getContext('2d').drawImage(img, 0, 0);
      const imageData = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      originalImages[entry.id] = imageData;
      resolve(imageData);
    };
    img.src = url;
  });
}

// ── Update split info label ───────────────────────────────────────────────────
function updateSplitInfo() {
  const { cols, rows } = getSplitOptions();
  const result = processor.getResult(activeId);
  if (result) {
    const fw = Math.floor(result.width / cols);
    const fh = Math.floor(result.height / rows);
    splitInfo.textContent = `${cols}×${rows} grid  ·  ${fw}×${fh}px / frame`;
  } else {
    splitInfo.textContent = `${cols} cols × ${rows} rows`;
  }
}

// ── Update overlay and frame strip ───────────────────────────────────────────
function refreshSplitUI() {
  const { enabled, cols, rows } = getSplitOptions();

  // Grid overlay
  renderGridOverlay(overlayCanvas, afterCanvas, cols, rows, enabled);

  // Frame strip
  if (enabled && currentFrames.length > 0) {
    frameStripWrap.classList.remove('hidden');
    renderFrameStrip(frameStrip, frameStripCount, currentFrames, 80);
  } else {
    frameStripWrap.classList.add('hidden');
  }

  updateSplitInfo();
}

// ── Preview current active entry ──────────────────────────────────────────────
async function updatePreview() {
  if (activeId === null) return;
  const entry = processor.queue.find(e => e.id === activeId);
  if (!entry) return;

  const original = await loadOriginalImage(entry);
  const result = processor.getResult(activeId);
  renderBeforeAfter(beforeCanvas, afterCanvas, original, result);

  // Compute frames for strip
  const { enabled, cols, rows } = getSplitOptions();
  if (enabled && result) {
    currentFrames = splitImageData(result, cols, rows);
  } else {
    currentFrames = [];
  }

  // Defer overlay render until after canvas has painted
  requestAnimationFrame(() => refreshSplitUI());
}

// ── Reprocess (debounced) ─────────────────────────────────────────────────────
const reprocessActive = debounce(async () => {
  if (activeId === null || isProcessing) return;
  const entry = processor.queue.find(e => e.id === activeId);
  if (!entry) return;

  entry.state = 'processing';
  updateFileStatus(fileList, activeId, 'processing');

  const result = await processor.reprocessEntry(entry, getChromaOptions());
  renderBeforeAfter(beforeCanvas, afterCanvas, originalImages[activeId], result);

  const { enabled, cols, rows } = getSplitOptions();
  currentFrames = (enabled && result) ? splitImageData(result, cols, rows) : [];

  requestAnimationFrame(() => refreshSplitUI());
  updateFileStatus(fileList, activeId, 'done');
}, 300);

// ── Add files ─────────────────────────────────────────────────────────────────
async function handleFiles(files) {
  const newEntries = processor.addFiles(files);
  if (newEntries.length === 0) return;

  if (activeId === null) activeId = newEntries[0].id;

  renderFileList(fileList, processor.queue, activeId, selectFile);
  setActiveFileItem(fileList, activeId);

  isProcessing = true;
  showProgress(progressWrap);
  setProgress(progressBar, progressText, 0, processor.queue.length);

  await processor.processAll(getChromaOptions(), (done, total, entry) => {
    setProgress(progressBar, progressText, done, total);
    updateFileStatus(fileList, entry.id, entry.state);
    if (entry.id === activeId) updatePreview();
  });

  isProcessing = false;
  hideProgress(progressWrap);
  await updatePreview();
  renderFileList(fileList, processor.queue, activeId, selectFile);
}

// ── Select file ───────────────────────────────────────────────────────────────
async function selectFile(id) {
  activeId = id;
  setActiveFileItem(fileList, id);
  await updatePreview();
}

// ── Download single ───────────────────────────────────────────────────────────
btnDownload.addEventListener('click', async () => {
  if (activeId === null) return;
  const entry = processor.queue.find(e => e.id === activeId);
  if (!entry) return;
  const result = processor.getResult(activeId);
  if (!result) return;
  const baseName = entry.file.name.replace(/\.[^.]+$/, '');
  const { enabled, cols, rows } = getSplitOptions();

  if (enabled) {
    // Download as ZIP of frames for this image
    if (!window.JSZip) { alert('JSZip not loaded'); return; }
    const zip = new window.JSZip();
    const frames = splitImageData(result, cols, rows);
    for (const f of frames) {
      const blob = await frameToBlob(f.imageData);
      zip.file(`${baseName}_r${f.row}_c${f.col}_nobg.png`, blob);
    }
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    downloadBlob(zipBlob, `${baseName}_frames.zip`);
  } else {
    const blob = await processor.imageDataToBlob(result);
    downloadBlob(blob, `${baseName}_nobg.png`);
  }
});

// ── Download all ──────────────────────────────────────────────────────────────
btnDownloadAll.addEventListener('click', async () => {
  if (!window.JSZip) { alert('JSZip not loaded'); return; }
  const zip = new window.JSZip();
  let hasAny = false;
  const { enabled, cols, rows } = getSplitOptions();

  for (const entry of processor.queue) {
    const result = processor.getResult(entry.id);
    if (!result) continue;
    const baseName = entry.file.name.replace(/\.[^.]+$/, '');
    hasAny = true;

    if (enabled) {
      const frames = splitImageData(result, cols, rows);
      const folder = zip.folder(baseName);
      for (const f of frames) {
        const blob = await frameToBlob(f.imageData);
        folder.file(`r${f.row}_c${f.col}_nobg.png`, blob);
      }
    } else {
      const blob = await processor.imageDataToBlob(result);
      zip.file(`${baseName}_nobg.png`, blob);
    }
  }

  if (!hasAny) { alert('No processed images to download.'); return; }
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  downloadBlob(zipBlob, 'chroma-key-export.zip');
});

function downloadBlob(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// ── Chroma key param changes ──────────────────────────────────────────────────
[colorPicker, hueSlider, satSlider, featherSlider, erodeToggle].forEach(el => {
  el.addEventListener('input', () => {
    hueVal.textContent     = hueSlider.value;
    satVal.textContent     = satSlider.value;
    featherVal.textContent = featherSlider.value;
    reprocessActive();
  });
});

// ── Split param changes ───────────────────────────────────────────────────────
splitToggle.addEventListener('change', () => {
  splitControls.classList.toggle('disabled', !splitToggle.checked);
  updatePreview();
});

[colsSlider, rowsSlider].forEach(el => {
  el.addEventListener('input', () => {
    colsVal.textContent = colsSlider.value;
    rowsVal.textContent = rowsSlider.value;
    updateSplitInfo();

    const { enabled, cols, rows } = getSplitOptions();
    const result = processor.getResult(activeId);
    if (enabled && result) {
      currentFrames = splitImageData(result, cols, rows);
    }
    requestAnimationFrame(() => refreshSplitUI());
  });
});

// Recompute overlay on window resize
window.addEventListener('resize', debounce(() => {
  requestAnimationFrame(() => refreshSplitUI());
}, 100));

// ── Init ──────────────────────────────────────────────────────────────────────
hueVal.textContent     = hueSlider.value;
satVal.textContent     = satSlider.value;
featherVal.textContent = featherSlider.value;
colsVal.textContent    = colsSlider.value;
rowsVal.textContent    = rowsSlider.value;

initDropZone(dropZone, handleFiles);
