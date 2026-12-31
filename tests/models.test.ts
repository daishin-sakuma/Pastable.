/** 文字認識のモデルの読み込み：ダウンロードしたものも、ブラウザに保存してあったものも、中身を確かめてから使う。 */
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchVerified, MODEL_BASE } from '../src/adapters/ndl/models';

const bytes = new TextEncoder().encode('the real model data');
const file = {
  path: 'model/test.onnx',
  size: bytes.length,
  sha256: createHash('sha256').update(bytes).digest('hex'),
};
const url = `${MODEL_BASE}/${file.path}`;
/** 大きさは同じで、中身が違うもの。 */
const altered = new TextEncoder().encode('the fake model data');

/** ブラウザの保存場所（Cache Storage）の代わり。 */
function stubCache(saved?: Uint8Array) {
  const store = new Map<string, Uint8Array>();
  if (saved) store.set(url, saved);
  vi.stubGlobal('caches', {
    open: async () => ({
      match: async (key: string) => (store.has(key) ? new Response(store.get(key) as BodyInit) : undefined),
      put: async (key: string, response: Response) => void store.set(key, new Uint8Array(await response.arrayBuffer())),
      delete: async (key: string) => store.delete(key),
    }),
  });
  return store;
}

const stubFetch = (body: Uint8Array) => {
  const fetch = vi.fn(async () => new Response(body as BodyInit));
  vi.stubGlobal('fetch', fetch);
  return fetch;
};

afterEach(() => vi.unstubAllGlobals());

describe('モデルの読み込み', () => {
  it('altered は、大きさが同じで中身が違う', () => {
    expect(altered.length).toBe(bytes.length);
    expect(altered).not.toEqual(bytes);
  });

  it('ダウンロードしたものは、中身を確かめてから保存する', async () => {
    const store = stubCache();
    const fetch = stubFetch(bytes);
    const progress: number[] = [];
    expect(await fetchVerified(file, (ratio) => progress.push(ratio))).toEqual(bytes);
    expect(fetch).toHaveBeenCalledWith(url);
    expect(progress.at(-1)).toBe(1);
    expect(store.get(url)).toEqual(bytes);
  });

  it('ダウンロードしたものの中身が違えば、使わず、保存もしない', async () => {
    const store = stubCache();
    stubFetch(altered);
    await expect(fetchVerified(file)).rejects.toThrow('Checksum mismatch');
    expect(store.size).toBe(0);
  });

  it('保存してあったものは、中身が合っていれば、ダウンロードせずに使う', async () => {
    stubCache(bytes);
    const fetch = stubFetch(bytes);
    expect(await fetchVerified(file)).toEqual(bytes);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('保存してあったものの中身が違えば（大きさが同じでも）、捨ててダウンロードし直す', async () => {
    const store = stubCache(altered);
    const fetch = stubFetch(bytes);
    expect(await fetchVerified(file)).toEqual(bytes);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(store.get(url)).toEqual(bytes);
  });

  it('保存してあったものの大きさが違えば、捨ててダウンロードし直す', async () => {
    const store = stubCache(bytes.slice(0, 5));
    const fetch = stubFetch(bytes);
    expect(await fetchVerified(file)).toEqual(bytes);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(store.get(url)).toEqual(bytes);
  });

  it('中身を確かめられない環境では、確かめずに使うことはしない', async () => {
    const store = stubCache(bytes);
    const fetch = stubFetch(bytes);
    vi.stubGlobal('crypto', {});
    await expect(fetchVerified(file)).rejects.toThrow('Cannot verify');
    expect(fetch).not.toHaveBeenCalled();
    store.clear();
    await expect(fetchVerified(file)).rejects.toThrow('Cannot verify');
    expect(store.size).toBe(0);
  });
});
