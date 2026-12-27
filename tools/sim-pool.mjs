// Runs simulateLayer jobs on a few worker threads. Every job has its own seed, so the
// numbers are the same as running them one after another.
import os from 'node:os';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { simulateLayer } from './sim.mjs';

if (!isMainThread) {
  parentPort.on('message', ({ id, job }) => parentPort.postMessage({ id, result: simulateLayer(job) }));
}

// Leaves at least half of the processor free
export function simulateLayers(jobs) {
  const size = Math.min(jobs.length, 6, Math.max(1, Math.floor(os.cpus().length / 2)));
  // Longest jobs first, so none is left running alone at the end
  const queue = jobs.map((job, id) => ({ id, job })).sort((a, b) => (b.job.runs || 4) - (a.job.runs || 4) || b.job.zi - a.job.zi);
  const results = new Array(jobs.length);
  return Promise.all(Array.from({ length: size }, () => new Promise((resolve, reject) => {
    const worker = new Worker(fileURLToPath(import.meta.url));
    const next = () => {
      const task = queue.shift();
      if (task) worker.postMessage(task);
      else worker.terminate().then(resolve);
    };
    worker.on('message', ({ id, result }) => { results[id] = result; next(); });
    worker.on('error', reject);
    next();
  }))).then(() => results);
}
