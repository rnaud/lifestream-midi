import { renderAudio } from './synth.js';
self.onmessage = ({ data }) => {
  try {
    const started = performance.now();
    const result = renderAudio(data.song, data.options, value => self.postMessage({ type: 'progress', ...value }));
    result.stats.renderSeconds = (performance.now() - started) / 1000;
    self.postMessage({ type: 'complete', ...result }, [result.left.buffer, result.right.buffer]);
  } catch (error) { self.postMessage({ type: 'error', message: error.message }); }
};
