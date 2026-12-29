/** NDLOCR-Lite を使うテストの共通部分。モデルは PASTABLE_NDL_MODELS（model と config のあるフォルダ）から読む。 */
import { createCanvas } from '@napi-rs/canvas';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createEngine } from '../src/adapters/ndl/engine';
import { FILES, parseCharset } from '../src/adapters/ndl/models';
import type { CreateSurface, Engine } from '../src/adapters/ndl/pipeline';

export const modelDir = process.env.PASTABLE_NDL_MODELS;

export const createSurface: CreateSurface = (width, height) => createCanvas(width, height) as never;

let engine: Promise<Engine> | null = null;

export function getEngine(): Promise<Engine> {
  engine ??= (async () => {
    const ort = await import('onnxruntime-web/wasm');
    // Node ではファイルを取りに行けないので、WASM の本体を直接渡す
    ort.env.wasm.wasmBinary = readFileSync('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm').buffer as ArrayBuffer;
    ort.env.wasm.numThreads = 1;
    const read = (name: keyof typeof FILES) => new Uint8Array(readFileSync(join(modelDir!, FILES[name].path)));
    return createEngine(ort, async (name) => read(name), parseCharset(new TextDecoder().decode(read('charset'))));
  })();
  return engine;
}
