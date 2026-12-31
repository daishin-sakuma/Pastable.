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

/** 認識の依頼と、その取りやめ。 */
export type Request = { id: number; bitmap: ImageBitmap } | { id: number; cancel: true };
export type Reply =
  | { id: number; type: 'progress'; phase: 'download' | 'recognize'; ratio: number }
  | { id: number; type: 'done'; lines: ReadLine[] | null }
  | { id: number; type: 'error'; message: string };

const scope = self as unknown as {
  name?: string;
  crossOriginIsolated?: boolean;
  onmessage: ((event: MessageEvent<Request>) => void) | null;
  postMessage(message: Reply): void;
};

/** 1 つのスレッドだけで動かすときに、このスレッドに付ける名前（index.ts が、複数のスレッドで動かせなかったときに使う）。 */
export const SINGLE_THREAD = 'ndl-single-thread';

/**
 * ONNX Runtime が、計算を分担させるために起こしたスレッドか。
 * そのスレッドは、このファイルをもういちど読み込んで作られる（名前で見分ける）。中で動くのは ONNX Runtime だけで、
 * ここでは依頼を受け取らない（受け取ると、ONNX Runtime どうしの連絡を、認識の依頼と取り違える）。
 */
const isComputeThread = !!scope.name?.startsWith('em-pthread');

ort.env.wasm.wasmPaths = { wasm: wasmUrl };
// 複数のスレッドを使えるのは、ページが他のサイトから隔離されているときだけ
const cores = typeof navigator === 'undefined' ? 1 : (navigator.hardwareConcurrency ?? 1);
ort.env.wasm.numThreads =
  scope.crossOriginIsolated && scope.name !== SINGLE_THREAD ? Math.max(1, Math.min(4, cores)) : 1;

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
/** 取りやめになった依頼の番号 */
const cancelled = new Set<number>();

/** 届いているメッセージ（取りやめの知らせ）を受け取れるように、いちど手を止める。 */
const pause = () =>
  new Promise<void>((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });

if (!isComputeThread) scope.onmessage = receive;

function receive(event: MessageEvent<Request>) {
  const request = event.data;
  if ('cancel' in request) {
    cancelled.add(request.id);
    return;
  }
  const { id, bitmap } = request;
  queue = queue.then(async () => {
    current = id;
    // 取りやめになっていたら、そこでやめる（行を 1 つ読むごとに確かめる）
    const checkpoint = async () => {
      await pause();
      if (cancelled.has(id)) throw new Error('Cancelled');
    };
    try {
      await checkpoint();
      const lines = await readLines(bitmap, bitmap.width, bitmap.height, await getEngine(), {
        createSurface: (width, height) => new OffscreenCanvas(width, height),
        onProgress: (done, total) =>
          scope.postMessage({ id, type: 'progress', phase: 'recognize', ratio: total ? done / total : 1 }),
        // 欧文だけの紙面は、欧文に向いた認識に任せる
        proceed: (sample) => !mostlyLatin(sample),
        checkpoint,
      });
      scope.postMessage({ id, type: 'done', lines });
    } catch (error) {
      scope.postMessage({ id, type: 'error', message: error instanceof Error ? error.message : String(error) });
    } finally {
      bitmap.close();
      cancelled.delete(id);
    }
  });
}
