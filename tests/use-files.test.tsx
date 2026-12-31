// @vitest-environment happy-dom
/** ファイルの一覧：渡したらすぐ載り、1 つずつ順に読み込まれる。 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UnavailableError, UnsupportedFileError } from '../src/errors';
import type { LoadedFile, LoadStatus } from '../src/process';
import { useFiles } from '../src/use-files';

/** 読み込みを、テストの側から 1 つずつ進められるようにする。 */
function controlledLoader() {
  const jobs: { file: File; onStatus: (s: LoadStatus) => void; resolve: (f: LoadedFile) => void; reject: (e: unknown) => void }[] = [];
  const load = (file: File, onStatus: (s: LoadStatus) => void) =>
    new Promise<LoadedFile>((resolve, reject) => jobs.push({ file, onStatus, resolve, reject }));
  return { jobs, load };
}

const file = (name: string, type: string) => new File(['x'], name, { type });
const done = (name: string): LoadedFile => ({ name, kind: 'image', pages: [], ocrPages: 1 });
const flush = () => act(async () => {});

let created: string[];
let revoked: string[];
beforeEach(() => {
  created = [];
  revoked = [];
  vi.spyOn(console, 'error').mockImplementation(() => {});
  URL.createObjectURL = (f: Blob | MediaSource) => {
    const url = `blob:${(f as File).name}`;
    created.push(url);
    return url;
  };
  URL.revokeObjectURL = (url: string) => void revoked.push(url);
});
afterEach(() => vi.restoreAllMocks());

describe('ファイルの一覧', () => {
  it('渡したファイルは、読み込みを待たずにすべて一覧に載る', async () => {
    const { jobs, load } = controlledLoader();
    const { result } = renderHook(() => useFiles(load));
    act(() => void result.current.add([file('a.png', 'image/png'), file('b.pdf', 'application/pdf'), file('c.txt', 'text/plain')]));
    expect(result.current.entries.map((e) => [e.name, e.kind, e.preview, !!e.loaded])).toEqual([
      ['a.png', 'image', 'blob:a.png', false],
      ['b.pdf', 'pdf', undefined, false],
      ['c.txt', 'text', undefined, false],
    ]);
    // 読み込むのは 1 つずつ
    expect(jobs.map((j) => j.file.name)).toEqual(['a.png']);

    const first = result.current.entries[0].id;
    act(() => jobs[0].onStatus({ kind: 'ocr', name: 'a.png', ratio: 0.5 }));
    expect(result.current.statuses[first]).toEqual({ kind: 'ocr', name: 'a.png', ratio: 0.5 });

    jobs[0].resolve(done('a.png'));
    await flush();
    expect(result.current.entries.map((e) => !!e.loaded)).toEqual([true, false, false]);
    expect(result.current.statuses[first]).toBeUndefined();
    expect(jobs.map((j) => j.file.name)).toEqual(['a.png', 'b.pdf']);
  });

  it('足してすぐ外した画像や、画面から外れるときに残っている画像の、表示用の URL を破棄する', () => {
    const { load } = controlledLoader();
    const { result, unmount } = renderHook(() => useFiles(load));
    // 足したのと同じ更新のなかで外す（一覧に載る前に外れる）
    act(() => {
      result.current.add([file('a.png', 'image/png')]);
      result.current.clear();
    });
    expect(revoked).toEqual(['blob:a.png']);
    act(() => void result.current.add([file('b.png', 'image/png')]));
    unmount();
    expect(revoked).toEqual(['blob:a.png', 'blob:b.png']);
  });

  it('読み込んでいる途中で足したファイルも、すぐ載って順に読み込まれる', async () => {
    const { jobs, load } = controlledLoader();
    const { result } = renderHook(() => useFiles(load));
    act(() => void result.current.add([file('a.png', 'image/png')]));
    act(() => void result.current.add([file('b.png', 'image/png')]));
    expect(result.current.entries.map((e) => e.name)).toEqual(['a.png', 'b.png']);
    expect(jobs).toHaveLength(1);
    jobs[0].resolve(done('a.png'));
    await flush();
    jobs[1].resolve(done('b.png'));
    await flush();
    expect(result.current.entries.map((e) => e.loaded?.name)).toEqual(['a.png', 'b.png']);
  });

  it('読めなかったファイルは理由を付けて一覧に残し、残りは続けて読み込む', async () => {
    const { jobs, load } = controlledLoader();
    const { result } = renderHook(() => useFiles(load));
    act(() => void result.current.add([file('broken.png', 'image/png'), file('ok.png', 'image/png')]));
    jobs[0].reject(new UnsupportedFileError('image'));
    await flush();
    // 開けない画像は、プレビューも出さない
    expect(result.current.entries.map((e) => [e.name, e.error, e.preview])).toEqual([
      ['broken.png', 'image', undefined],
      ['ok.png', undefined, 'blob:ok.png'],
    ]);
    expect(revoked).toEqual(['blob:broken.png']);
    expect(result.current.statuses).toEqual({});
    jobs[1].resolve(done('ok.png'));
    await flush();
    expect(result.current.entries.map((e) => [e.name, e.loaded?.name, e.error])).toEqual([
      ['broken.png', undefined, 'image'],
      ['ok.png', 'ok.png', undefined],
    ]);
    expect(result.current.activeId).toBeNull();
    // 残した行は、× で外せる
    act(() => result.current.remove(result.current.entries[0].id));
    expect(result.current.entries.map((e) => e.name)).toEqual(['ok.png']);
  });

  it('順番待ちのファイルを外すと読み込まない。読み込み中に外したものは、結果を捨てる', async () => {
    const { jobs, load } = controlledLoader();
    const { result } = renderHook(() => useFiles(load));
    act(() => void result.current.add([file('a.png', 'image/png'), file('b.png', 'image/png'), file('c.png', 'image/png')]));
    const [a, b] = result.current.entries.map((e) => e.id);
    act(() => result.current.remove(b));
    act(() => result.current.remove(a));
    expect(result.current.entries.map((e) => e.name)).toEqual(['c.png']);
    expect(revoked.sort()).toEqual(['blob:a.png', 'blob:b.png']);
    jobs[0].resolve(done('a.png'));
    await flush();
    expect(jobs.map((j) => j.file.name)).toEqual(['a.png', 'c.png']);
    expect(result.current.entries.map((e) => [e.name, !!e.loaded])).toEqual([['c.png', false]]);
  });

  it('読み込み中に外すと、その読み込みを中断して、終わるのを待たずに次へ進む', async () => {
    const signals: AbortSignal[] = [];
    const { jobs, load } = controlledLoader();
    const { result } = renderHook(() => useFiles((f, onStatus, signal) => (signals.push(signal!), load(f, onStatus))));
    act(() => void result.current.add([file('a.png', 'image/png'), file('b.png', 'image/png')]));
    const [a, b] = result.current.entries.map((e) => e.id);
    act(() => jobs[0].onStatus({ kind: 'ocr', name: 'a.png', ratio: 0.3 }));
    expect(signals[0].aborted).toBe(false);
    act(() => result.current.remove(a));
    await flush();
    expect(signals[0].aborted).toBe(true);
    // a の読み込みはまだ終わっていないが、b が始まっている
    expect(jobs.map((j) => j.file.name)).toEqual(['a.png', 'b.png']);
    expect(result.current.activeId).toBe(b);
    expect(signals[1].aborted).toBe(false);
    expect(result.current.statuses[a]).toBeUndefined();
    // 中断したものは、読めなかったものには数えない。あとから失敗が届いても、何も起きない
    jobs[0].reject(new Error('stopped'));
    await flush();
    expect(console.error).not.toHaveBeenCalled();
    expect(result.current.entries.map((e) => [e.name, e.error])).toEqual([['b.png', undefined]]);
    jobs[1].resolve(done('b.png'));
    await flush();
    expect(result.current.entries.map((e) => [e.name, !!e.loaded])).toEqual([['b.png', true]]);
    expect(result.current.activeId).toBeNull();
  });

  it('順番待ちのものを外しても、読み込み中のものは中断しない', async () => {
    const signals: AbortSignal[] = [];
    const { jobs, load } = controlledLoader();
    const { result } = renderHook(() => useFiles((f, onStatus, signal) => (signals.push(signal!), load(f, onStatus))));
    act(() => void result.current.add([file('a.png', 'image/png'), file('b.png', 'image/png')]));
    act(() => result.current.remove(result.current.entries[1].id));
    await flush();
    expect(signals.map((s) => s.aborted)).toEqual([false]);
    jobs[0].resolve(done('a.png'));
    await flush();
    expect(result.current.entries.map((e) => [e.name, !!e.loaded])).toEqual([['a.png', true]]);
  });

  it('クリアすると、読み込み中のものを中断する。そのあと足したファイルは、すぐ読み込みが始まる', async () => {
    const signals: AbortSignal[] = [];
    const { jobs, load } = controlledLoader();
    const { result } = renderHook(() => useFiles((f, onStatus, signal) => (signals.push(signal!), load(f, onStatus))));
    act(() => void result.current.add([file('a.png', 'image/png'), file('b.png', 'image/png')]));
    act(() => result.current.clear());
    await flush();
    expect(signals.map((s) => s.aborted)).toEqual([true]);
    expect(result.current.activeId).toBeNull();
    act(() => void result.current.add([file('c.png', 'image/png')]));
    await flush();
    expect(jobs.map((j) => j.file.name)).toEqual(['a.png', 'c.png']);
    expect(signals[1].aborted).toBe(false);
  });

  it('読み込みに必要なものを取得できなかったときは、ファイルが壊れているとは言わず、その旨を出す', async () => {
    const { jobs, load } = controlledLoader();
    const { result } = renderHook(() => useFiles(load));
    act(() => void result.current.add([file('scan.png', 'image/png')]));
    jobs[0].reject(new UnavailableError());
    await flush();
    expect(result.current.entries.map((e) => [e.name, e.error])).toEqual([['scan.png', 'unavailable']]);
  });

  it('クリアすると空になり、読み込み中だったものの結果も出てこない', async () => {
    const { jobs, load } = controlledLoader();
    const { result } = renderHook(() => useFiles(load));
    act(() => void result.current.add([file('a.png', 'image/png'), file('b.png', 'image/png')]));
    act(() => result.current.clear());
    jobs[0].resolve(done('a.png'));
    await flush();
    expect(result.current.entries).toEqual([]);
    expect(jobs).toHaveLength(1);
    expect(revoked.sort()).toEqual(['blob:a.png', 'blob:b.png']);
  });

  it('対応していない形式のファイルも、その旨を付けて一覧に載せる。読み込みはしない', async () => {
    const { jobs, load } = controlledLoader();
    const { result } = renderHook(() => useFiles(load));
    let accepted = true;
    act(() => void (accepted = result.current.add([file('movie.mp4', 'video/mp4')])));
    // 読み込めるものが 1 つもない
    expect(accepted).toBe(false);
    expect(result.current.entries.map((e) => [e.name, e.error])).toEqual([['movie.mp4', 'format']]);
    expect(jobs).toHaveLength(0);
    expect(result.current.activeId).toBeNull();

    // 読み込めるものと混ぜて渡しても、対応していないものが黙って捨てられることはない
    act(() => void (accepted = result.current.add([file('a.zip', 'application/zip'), file('ok.png', 'image/png')])));
    expect(accepted).toBe(true);
    expect(result.current.entries.map((e) => [e.name, e.error])).toEqual([
      ['movie.mp4', 'format'],
      ['a.zip', 'format'],
      ['ok.png', undefined],
    ]);
    expect(jobs.map((j) => j.file.name)).toEqual(['ok.png']);
    jobs[0].resolve(done('ok.png'));
    await flush();
    expect(result.current.entries.map((e) => !!e.loaded)).toEqual([false, false, true]);
  });

  it('並べ替えると一覧の順が変わり、待っているものは新しい並びの上から読み込まれる', async () => {
    const { jobs, load } = controlledLoader();
    const { result } = renderHook(() => useFiles(load));
    act(() => void result.current.add([file('a.png', 'image/png'), file('b.png', 'image/png'), file('c.png', 'image/png')]));
    const [a, b, c] = result.current.entries.map((e) => e.id);
    // 読み込んでいるのは a
    expect(result.current.activeId).toBe(a);

    // c を b の位置（2 番目）へ
    act(() => result.current.move(c, b));
    expect(result.current.entries.map((e) => e.name)).toEqual(['a.png', 'c.png', 'b.png']);
    // 読み込んでいる a を一番下へ動かしても、読み込みは続く
    act(() => result.current.move(a, b));
    expect(result.current.entries.map((e) => e.name)).toEqual(['c.png', 'b.png', 'a.png']);
    expect(result.current.activeId).toBe(a);

    jobs[0].resolve(done('a.png'));
    await flush();
    // 次は、いまの並びでいちばん上の c
    expect(jobs.map((j) => j.file.name)).toEqual(['a.png', 'c.png']);
    expect(result.current.activeId).toBe(c);
    expect(result.current.entries.map((e) => [e.name, !!e.loaded])).toEqual([
      ['c.png', false],
      ['b.png', false],
      ['a.png', true],
    ]);

    jobs[1].resolve(done('c.png'));
    await flush();
    jobs[2].resolve(done('b.png'));
    await flush();
    expect(jobs.map((j) => j.file.name)).toEqual(['a.png', 'c.png', 'b.png']);
    expect(result.current.entries.every((e) => e.loaded)).toBe(true);
    expect(result.current.activeId).toBeNull();
    expect(revoked).toEqual([]);
  });

  it('一覧にないものや、同じ行どうしを指定しても、並びは変わらない', () => {
    const { load } = controlledLoader();
    const { result } = renderHook(() => useFiles(load));
    act(() => void result.current.add([file('a.png', 'image/png'), file('b.png', 'image/png')]));
    const before = result.current.entries;
    const [a] = before.map((e) => e.id);
    act(() => result.current.move(a, a));
    act(() => result.current.move(a, 999));
    expect(result.current.entries).toBe(before);
  });
});
