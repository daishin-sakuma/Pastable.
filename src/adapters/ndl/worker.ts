/**
 * NDLOCR-Lite による文字認識を、画面とは別のスレッドで実行する。
 * 推論には数秒かかるので、画面のスレッドで動かすと、そのあいだ操作も表示も止まってしまう。
 */
import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { createEngine } from './engine';
import { fetchFile, parseCharset } from './models';
import type { Engine, ReadLine } from './pipeline';
import { mostlyLatin, readLines } from './pipeline';

export interface Request {
  id: number;
  bitmap: ImageBitmap;
}
export type Reply =
  | { id: number; type: 'progress'; phase: 'download' | 'recognize'; ratio: number }
  | { id: number; type: 'done'; lines: ReadLine[] | null }
  | { id: number; type: 'error'; message: string };

const scope = self as unknown as {
  crossOriginIsolated?: boolean;
  onmessage: ((event: MessageEvent<Request>) => void) | null;
  postMessage(message: Reply): void;
};

ort.env.wasm.wasmPaths = { wasm: wasmUrl };
// 複数のスレッドを使えるのは、ページが他のサイトから隔離されているときだけ
const cores = typeof navigator === 'undefined' ? 1 : (navigator.hardwareConcurrency ?? 1);
ort.env.wasm.numThreads = scope.crossOriginIsolated ? Math.max(1, Math.min(4, cores)) : 1;

let engine: Promise<Engine> | null = null;
/** いま進みぐあいを知らせる相手（依頼の番号） */
let current = 0;

function getEngine(): Promise<Engine> {
  if (!engine) {
    const load = (name: Parameters<typeof fetchFile>[0]) =>
      fetchFile(name, (ratio) => scope.postMessage({ id: current, type: 'progress', phase: 'download', ratio }));
    engine = load('charset').then((bytes) => createEngine(ort, load, parseCharset(new TextDecoder().decode(bytes))));
    engine.catch(() => (engine = null));
  }
  return engine;
}

/** 依頼は 1 つずつ順に処理する */
let queue: Promise<unknown> = Promise.resolve();

scope.onmessage = (event) => {
  const { id, bitmap } = event.data;
  queue = queue.then(async () => {
    current = id;
    try {
      const lines = await readLines(bitmap, bitmap.width, bitmap.height, await getEngine(), {
        createSurface: (width, height) => new OffscreenCanvas(width, height),
        onProgress: (done, total) =>
          scope.postMessage({ id, type: 'progress', phase: 'recognize', ratio: total ? done / total : 1 }),
        // 欧文だけの紙面は、欧文に向いた認識に任せる
        proceed: (sample) => !mostlyLatin(sample),
      });
      scope.postMessage({ id, type: 'done', lines });
    } catch (error) {
      scope.postMessage({ id, type: 'error', message: error instanceof Error ? error.message : String(error) });
    } finally {
      bitmap.close();
    }
  });
};
