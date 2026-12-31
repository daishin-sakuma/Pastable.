/** 処理の中断：待っている側はすぐ先へ進み、別のスレッドでの文字認識も、次の行に進む前に止まる。 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Engine } from '../src/adapters/ndl/pipeline';
import { readLines } from '../src/adapters/ndl/pipeline';
import type { Reply, Request } from '../src/adapters/ndl/worker';
import { extractPdf } from '../src/adapters/pdf';
import { abortable, required, UnavailableError } from '../src/errors';

afterEach(() => vi.unstubAllGlobals());

describe('abortable', () => {
  it('中断の知らせが来たら、結果を待たずにやめる。あとから届いた結果や失敗は捨てる', async () => {
    const controller = new AbortController();
    let fail!: (error: Error) => void;
    const slow = new Promise<string>((_, reject) => (fail = reject));
    const waiting = abortable(slow, controller.signal);
    controller.abort();
    await expect(waiting).rejects.toMatchObject({ name: 'AbortError' });
    // 捨てた失敗が、処理されない失敗として残らない
    fail(new Error('late'));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  it('知らせが来なければ、結果も失敗もそのまま伝える', async () => {
    const { signal } = new AbortController();
    expect(await abortable(Promise.resolve(1), signal)).toBe(1);
    await expect(abortable(Promise.reject(new Error('broken')), signal)).rejects.toThrow('broken');
    expect(await abortable(Promise.resolve(2))).toBe(2);
  });

  it('はじめから中断されていれば、すぐやめる', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(abortable(new Promise(() => {}), controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('required', () => {
  it('必要なものを取得できなかったら、その旨の例外にする（ファイルが壊れているのとは区別する）', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await required(Promise.resolve('module'))).toBe('module');
    await expect(required(Promise.reject(new TypeError('Failed to fetch')))).rejects.toBeInstanceOf(UnavailableError);
    vi.restoreAllMocks();
  });
});

describe('PDF の読み込みの中断', () => {
  it('ページを 1 つ読むごとに確かめて、知らせが来ていたらそこでやめる', async () => {
    const controller = new AbortController();
    const read: number[] = [];
    const doc = {
      numPages: 50,
      getPage: async (n: number) => {
        read.push(n);
        if (n === 3) controller.abort();
        return {
          getViewport: () => ({ width: 600, height: 800, transform: [1, 0, 0, 1, 0, 0] }),
          getTextContent: async () => ({ items: [] }),
        };
      },
    };
    await expect(extractPdf(doc, undefined, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(read).toEqual([1, 2, 3]);
  });
});

describe('文字認識の中断', () => {
  it('行を読む前の確かめで例外が出たら、行を探しにも読みにもいかない', async () => {
    const engine = { charset: [], detect: vi.fn(), read: vi.fn() } as unknown as Engine;
    const createSurface = vi.fn();
    await expect(
      readLines({}, 100, 100, engine, {
        createSurface,
        checkpoint: () => {
          throw new Error('Cancelled');
        },
      }),
    ).rejects.toThrow('Cancelled');
    expect(createSurface).not.toHaveBeenCalled();
    expect(engine.detect).not.toHaveBeenCalled();
  });

  it('中断すると、待たずにやめて、別のスレッドに取りやめを知らせる。あとから届いた結果は捨てる', async () => {
    const posted: Request[] = [];
    let reply!: (message: Reply) => void;
    class FakeWorker {
      onmessage: ((event: { data: Reply }) => void) | null = null;
      onerror = null;
      constructor() {
        reply = (data) => this.onmessage?.({ data });
      }
      postMessage(message: Request) {
        posted.push(message);
      }
      terminate() {}
    }
    vi.stubGlobal('Worker', FakeWorker);
    vi.stubGlobal('OffscreenCanvas', class {});
    vi.stubGlobal('createImageBitmap', async () => ({ close() {} }));
    const { readWithNdl } = await import('../src/adapters/ndl');
    const canvas = {} as HTMLCanvasElement;

    const controller = new AbortController();
    const progress = vi.fn();
    const reading = readWithNdl(canvas, progress, controller.signal);
    await vi.waitFor(() => expect(posted).toHaveLength(1));
    const { id } = posted[0];
    reply({ id, type: 'progress', phase: 'recognize', ratio: 0.5 });
    expect(progress).toHaveBeenCalledWith('recognize', 0.5);
    controller.abort();
    await expect(reading).rejects.toMatchObject({ name: 'AbortError' });
    expect(posted[1]).toEqual({ id, cancel: true });
    // 取りやめたあとに届いたものは、どこにも伝えない
    reply({ id, type: 'progress', phase: 'recognize', ratio: 0.9 });
    reply({ id, type: 'error', message: 'Cancelled' });
    expect(progress).toHaveBeenCalledTimes(1);

    // 次の依頼は、同じスレッドでそのまま受け付ける
    const next = readWithNdl(canvas);
    await vi.waitFor(() => expect(posted).toHaveLength(3));
    reply({ id: posted[2].id, type: 'done', lines: [] });
    expect(await next).toEqual([]);

    // はじめから中断されていれば、依頼しない
    await expect(readWithNdl(canvas, undefined, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(posted).toHaveLength(3);
  });
});
