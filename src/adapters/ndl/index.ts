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
 * signal で中断を知らせると、結果を待たずにやめ、別のスレッドでの認識も次の行に進む前に止める。
 * 読み込んだモデルと、ダウンロードの途中のデータは、そのまま次の依頼に使う。
 */
export async function readWithNdl(
  canvas: HTMLCanvasElement,
  onProgress?: (phase: 'download' | 'recognize', ratio: number) => void,
  signal?: AbortSignal,
): Promise<ReadLine[] | null> {
  if (!isSupported()) throw new Error('Not supported in this browser');
  signal?.throwIfAborted();
  const bitmap = await createImageBitmap(canvas);
  if (signal?.aborted) {
    bitmap.close();
    throw signal.reason;
  }
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    const stop = () => {
      if (!pending.delete(id)) return;
      worker?.postMessage({ id, cancel: true } satisfies Request);
      reject(signal?.reason);
    };
    signal?.addEventListener('abort', stop, { once: true });
    const settled = () => signal?.removeEventListener('abort', stop);
    pending.set(id, {
      resolve: (lines) => (settled(), resolve(lines)),
      reject: (error) => (settled(), reject(error)),
      onProgress,
    });
    try {
      getWorker().postMessage({ id, bitmap } satisfies Request, [bitmap]);
    } catch (error) {
      pending.delete(id);
      settled();
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}
