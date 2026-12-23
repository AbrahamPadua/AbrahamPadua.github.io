import { loadRelief } from './relief';
import type { LeafCuts } from './sections';

// The site cuts the paper in a worker, so the page keeps moving meanwhile.
// Nothing here needs Three.js, so it can start before that arrives.
export async function loadLeaves(compact: boolean) {
  const worker = new Worker(new URL('./leaves.worker.ts', import.meta.url), { type: 'module' });
  try {
    return await new Promise<LeafCuts>((resolve, reject) => {
      worker.onmessage = ({ data }) => resolve(data);
      worker.onerror = worker.onmessageerror = () => reject(Error('Paper sections unavailable'));
      loadRelief()
        .then((packed) => worker.postMessage({ packed, compact }, [packed]))
        .catch(reject);
    });
  } finally {
    worker.terminate();
  }
}
