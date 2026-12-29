/** NDLOCR-Lite による文字認識の窓口。認識そのものは別のスレッド（worker.ts）で行う。 */
import type { ReadLine } from './pipeline';
import type { Reply, Request } from './worker';

export type { ReadLine } from './pipeline';

interface Pending {
  resolve(lines: ReadLine[] | null): void;
  reject(error: Error): void;
  onProgress?: (phase: 'download' | 'recognize', ratio: number) => void;
}

let worker: Worker | null = null;
let sequence = 0;
const pending = new Map<number, Pending>();

function failAll(error: Error) {
  for (const p of pending.values()) p.reject(error);
  pending.clear();
  worker?.terminate();
  worker = null;
}

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (event: MessageEvent<Reply>) => {
    const reply = event.data;
    const p = pending.get(reply.id);
    if (!p) return;
    if (reply.type === 'progress') {
      p.onProgress?.(reply.phase, reply.ratio);
      return;
    }
    pending.delete(reply.id);
    if (reply.type === 'done') p.resolve(reply.lines);
    else p.reject(new Error(reply.message));
  };
  worker.onerror = (event) => failAll(new Error(event.message || 'The recognition worker failed'));
  return worker;
}

/** この環境で動かせるか */
export const isSupported = () =>
  typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap !== 'undefined';

/**
 * 画像の行を読む。欧文だけの紙面だと分かったときは null を返す（欧文に向いた認識に任せるため）。
 */
export async function readWithNdl(
  canvas: HTMLCanvasElement,
  onProgress?: (phase: 'download' | 'recognize', ratio: number) => void,
): Promise<ReadLine[] | null> {
  if (!isSupported()) throw new Error('Not supported in this browser');
  const bitmap = await createImageBitmap(canvas);
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, onProgress });
    try {
      getWorker().postMessage({ id, bitmap } satisfies Request, [bitmap]);
    } catch (error) {
      pending.delete(id);
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}
