import { processImageData } from './chromaKey.js';

self.onmessage = ({ data }) => {
  const { imageData, options, fileId } = data;
  const result = processImageData(imageData, options);
  self.postMessage({ imageData: result, fileId }, [result.data.buffer]);
};
