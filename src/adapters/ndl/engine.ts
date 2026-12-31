/** NDLOCR-Lite のモデルを ONNX Runtime で動かす。 */
import type * as Ort from 'onnxruntime-web';
import type { FileName } from './models';
import type { Detections, Engine, Tier } from './pipeline';
import { DET_SIZE, REC_HEIGHT, REC_WIDTH } from './pipeline';

type Runtime = Pick<typeof Ort, 'InferenceSession' | 'Tensor'>;

const READERS: Record<Tier, FileName> = { 30: 'reader30', 50: 'reader50', 100: 'reader100' };

/**
 * load はモデルのファイルを読み込む関数（ブラウザではダウンロード、テストではディスクから）。
 * モデルは使うときに初めて読み込む（短い行しかない画像なら、長い行のためのモデルは要らない）。
 */
export function createEngine(ort: Runtime, load: (name: FileName) => Promise<Uint8Array>, charset: string[]): Engine {
  const sessions = new Map<FileName, Promise<Ort.InferenceSession>>();
  const session = (name: FileName) => {
    let promise = sessions.get(name);
    if (!promise) {
      promise = load(name).then((bytes) =>
        ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }),
      );
      promise.catch(() => sessions.delete(name));
      sessions.set(name, promise);
    }
    return promise;
  };
  return {
    charset,
    async prepare() {
      await session('detector');
    },
    async detect(input) {
      const s = await session('detector');
      const out = await s.run({
        [s.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, DET_SIZE, DET_SIZE]),
        [s.inputNames[1]]: new ort.Tensor('int64', BigInt64Array.from([BigInt(DET_SIZE), BigInt(DET_SIZE)]), [1, 2]),
      });
      const [labels, boxes, scores, counts] = s.outputNames.map((n) => out[n]);
      return {
        labels: labels.data as Detections['labels'],
        boxes: boxes.data as Float32Array,
        scores: scores.data as Float32Array,
        counts: counts ? (counts.data as Detections['labels']) : null,
      };
    },
    async read(tier, input) {
      const s = await session(READERS[tier]);
      const out = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, REC_HEIGHT, REC_WIDTH[tier]]) });
      const logits = out[s.outputNames[0]];
      return { logits: logits.data as Float32Array, steps: logits.dims[1], vocab: logits.dims[2] };
    },
  };
}
