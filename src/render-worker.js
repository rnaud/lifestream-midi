import { renderWithBestEngine } from './render-engine.js';
self.onmessage = async ({ data }) => {
  try {
    const result = await renderWithBestEngine(data.song, data.options,
      value => self.postMessage({ type: 'progress', ...value }));
    self.postMessage({ type: 'complete', ...result }, [result.left.buffer, result.right.buffer]);
  } catch (error) { self.postMessage({ type: 'error', message: error.message }); }
};
