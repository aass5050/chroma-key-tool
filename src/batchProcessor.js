/**
 * Batch processing queue with Web Worker offloading.
 */

export class BatchProcessor {
  constructor(workerUrl) {
    this.worker = new Worker(workerUrl, { type: 'module' });
    this.queue = [];       // { id, file, state: 'pending'|'processing'|'done', result: ImageData|null }
    this.results = {};     // id → processed ImageData
    this.pending = null;   // current Promise resolve/reject
    this._nextId = 0;

    this.worker.onmessage = ({ data }) => {
      const { imageData, fileId } = data;
      this.results[fileId] = imageData;
      const entry = this.queue.find(e => e.id === fileId);
      if (entry) entry.state = 'done';
      if (this.pending) {
        const resolve = this.pending;
        this.pending = null;
        resolve(imageData);
      }
    };

    this.worker.onerror = (err) => {
      console.error('Worker error:', err);
      if (this.pending) {
        this.pending = null;
      }
    };
  }

  addFiles(files) {
    const newEntries = [];
    for (const file of files) {
      const id = this._nextId++;
      const entry = { id, file, state: 'pending', result: null };
      this.queue.push(entry);
      newEntries.push(entry);
    }
    return newEntries;
  }

  clearAll() {
    this.queue = [];
    this.results = {};
  }

  async processFile(entry, options) {
    entry.state = 'processing';
    const imageData = await this._loadImageData(entry.file);

    return new Promise((resolve, reject) => {
      this.pending = resolve;
      this.worker.postMessage(
        { imageData, options, fileId: entry.id },
        [imageData.data.buffer]
      );
    });
  }

  async processAll(options, onProgress) {
    let done = 0;
    for (const entry of this.queue) {
      if (entry.state === 'done') {
        done++;
        onProgress?.(done, this.queue.length, entry);
        continue;
      }
      await this.processFile(entry, options);
      done++;
      onProgress?.(done, this.queue.length, entry);
    }
  }

  async reprocessEntry(entry, options) {
    entry.state = 'pending';
    return this.processFile(entry, options);
  }

  _loadImageData(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const canvas = new OffscreenCanvas(img.naturalWidth, img.naturalHeight);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        resolve(imageData);
      };
      img.onerror = reject;
      img.src = url;
    });
  }

  getResult(id) {
    return this.results[id] || null;
  }

  imageDataToBlob(imageData) {
    return new Promise((resolve) => {
      const canvas = new OffscreenCanvas(imageData.width, imageData.height);
      const ctx = canvas.getContext('2d');
      ctx.putImageData(imageData, 0, 0);
      canvas.convertToBlob({ type: 'image/png' }).then(resolve);
    });
  }
}
