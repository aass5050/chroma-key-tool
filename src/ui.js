/**
 * UI helpers and DOM event wiring.
 */

export function initDropZone(dropZone, onFiles) {
  dropZone.addEventListener('click', () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = 'image/png,image/jpeg,image/webp';
    input.onchange = () => onFiles(Array.from(input.files));
    input.click();
  });

  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('drag-over');
  });

  dropZone.addEventListener('dragleave', () => {
    dropZone.classList.remove('drag-over');
  });

  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    const files = Array.from(e.dataTransfer.files).filter(f =>
      f.type.startsWith('image/')
    );
    if (files.length) onFiles(files);
  });
}

export function renderFileList(container, queue, activeId, onSelect) {
  container.innerHTML = '';

  if (queue.length === 0) {
    container.innerHTML = '<div class="empty-list">No files uploaded</div>';
    return;
  }

  for (const entry of queue) {
    const item = document.createElement('div');
    item.className = 'file-item' + (entry.id === activeId ? ' active' : '');
    item.dataset.id = entry.id;

    const thumb = document.createElement('div');
    thumb.className = 'file-thumb';
    const thumbImg = document.createElement('img');
    thumbImg.src = URL.createObjectURL(entry.file);
    thumbImg.onload = () => URL.revokeObjectURL(thumbImg.src);
    thumb.appendChild(thumbImg);

    const info = document.createElement('div');
    info.className = 'file-info';

    const name = document.createElement('div');
    name.className = 'file-name';
    name.textContent = entry.file.name;
    name.title = entry.file.name;

    const status = document.createElement('div');
    status.className = `file-status status-${entry.state}`;
    status.textContent = entry.state === 'pending' ? 'PENDING'
      : entry.state === 'processing' ? 'PROCESSING'
      : 'DONE';

    info.append(name, status);
    item.append(thumb, info);
    item.addEventListener('click', () => onSelect(entry.id));
    container.appendChild(item);
  }
}

export function updateFileStatus(container, id, state) {
  const item = container.querySelector(`[data-id="${id}"]`);
  if (!item) return;
  const status = item.querySelector('.file-status');
  status.className = `file-status status-${state}`;
  status.textContent = state === 'pending' ? 'PENDING'
    : state === 'processing' ? 'PROCESSING'
    : 'DONE';
}

export function setActiveFileItem(container, id) {
  container.querySelectorAll('.file-item').forEach(el => {
    el.classList.toggle('active', el.dataset.id == id);
  });
}

export function renderBeforeAfter(beforeCanvas, afterCanvas, originalImageData, processedImageData) {
  if (!originalImageData) return;

  [beforeCanvas, afterCanvas].forEach(canvas => {
    canvas.width = originalImageData.width;
    canvas.height = originalImageData.height;
  });

  const beforeCtx = beforeCanvas.getContext('2d');
  beforeCtx.putImageData(originalImageData, 0, 0);

  if (processedImageData) {
    const afterCtx = afterCanvas.getContext('2d');
    afterCtx.clearRect(0, 0, afterCanvas.width, afterCanvas.height);
    afterCtx.putImageData(processedImageData, 0, 0);
  }
}

export function setProgress(progressBar, progressText, current, total) {
  const pct = total > 0 ? Math.round((current / total) * 100) : 0;
  progressBar.style.width = pct + '%';
  progressText.textContent = total > 0 ? `${current} / ${total}` : '';
}

export function showProgress(progressWrap) {
  progressWrap.classList.remove('hidden');
}

export function hideProgress(progressWrap) {
  progressWrap.classList.add('hidden');
}

export function debounce(fn, delay) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

/**
 * Draw grid overlay lines on the overlay canvas,
 * sized/positioned to match the displayed after-canvas.
 */
export function renderGridOverlay(overlayCanvas, afterCanvas, cols, rows, visible) {
  const ctx = overlayCanvas.getContext('2d');
  overlayCanvas.width = afterCanvas.offsetWidth || afterCanvas.width;
  overlayCanvas.height = afterCanvas.offsetHeight || afterCanvas.height;
  ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);

  if (!visible || cols <= 1 && rows <= 1) return;

  const w = overlayCanvas.width;
  const h = overlayCanvas.height;

  ctx.strokeStyle = 'rgba(0, 255, 136, 0.7)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 3]);

  // Vertical lines
  for (let c = 1; c < cols; c++) {
    const x = Math.round((c / cols) * w);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }

  // Horizontal lines
  for (let r = 1; r < rows; r++) {
    const y = Math.round((r / rows) * h);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Cell labels (row, col)
  ctx.setLineDash([]);
  ctx.font = '500 9px "JetBrains Mono", monospace';
  ctx.fillStyle = 'rgba(0, 255, 136, 0.6)';
  const cellW = w / cols;
  const cellH = h / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const label = `R${r}C${c}`;
      ctx.fillText(label, c * cellW + 4, r * cellH + 12);
    }
  }
}

/**
 * Render the frame strip with thumbnail canvases.
 * frames: Array of { row, col, imageData }
 */
export function renderFrameStrip(stripEl, countEl, frames, thumbSize = 80) {
  stripEl.innerHTML = '';
  if (!frames || frames.length === 0) {
    countEl.textContent = '';
    return;
  }

  countEl.textContent = `${frames.length} frames`;

  for (const frame of frames) {
    const wrap = document.createElement('div');
    wrap.className = 'frame-thumb';

    const canvas = document.createElement('canvas');
    const scale = Math.min(thumbSize / frame.imageData.width, thumbSize / frame.imageData.height, 1);
    canvas.width  = Math.round(frame.imageData.width  * scale);
    canvas.height = Math.round(frame.imageData.height * scale);
    canvas.style.width  = canvas.width  + 'px';
    canvas.style.height = canvas.height + 'px';

    const ctx = canvas.getContext('2d');
    // Draw scaled frame
    const tmp = new OffscreenCanvas(frame.imageData.width, frame.imageData.height);
    tmp.getContext('2d').putImageData(frame.imageData, 0, 0);
    ctx.drawImage(tmp, 0, 0, canvas.width, canvas.height);

    const label = document.createElement('div');
    label.className = 'frame-thumb-label';
    label.textContent = `R${frame.row} C${frame.col}`;

    wrap.append(canvas, label);
    stripEl.appendChild(wrap);
  }
}
