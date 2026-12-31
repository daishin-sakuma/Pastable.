/**
 * NDLOCR-Lite のモデルと文字の一覧。国立国会図書館が公開しているものを、版を固定して読み込む。
 * 初回だけダウンロードし、以後はブラウザに保存したものを使う。
 */

/** 読み込むファイルの版（ndl-lab/ndlocr-lite のコミット） */
const REVISION = '339d8e458774f8f63b833135df16ccae500eb04a';

/** 置き場所。VITE_NDLOCR_BASE で差し替えられる（自分の配信元に置く場合など）。 */
export const MODEL_BASE: string =
  (import.meta.env?.VITE_NDLOCR_BASE as string | undefined) ??
  `https://raw.githubusercontent.com/ndl-lab/ndlocr-lite/${REVISION}/src`;

export interface ModelFile {
  path: string;
  size: number;
  sha256: string;
}

export const FILES = {
  /** 行の検出（DEIMv2） */
  detector: {
    path: 'model/deim-s-1024x1024-261124.onnx',
    size: 40280965,
    sha256: 'f9a41c8453dd687f370bee199fd6d47ecf583cc14f1d839a0b416db39b356e8c',
  },
  /** 文字認識（PARSeq）。30 字・50 字・100 字までの行に、それぞれ別のモデルを使う。 */
  reader30: {
    path: 'model/parseq-ndl-24x256-30-tiny-499epoch-261124.onnx',
    size: 36738502,
    sha256: '063ec5b3201bce79d56c3ad73b5726cf76ec6a82f42e11a89466ae683755296c',
  },
  reader50: {
    path: 'model/parseq-ndl-24x384-50-tiny-278epoch-261124.onnx',
    size: 37808553,
    sha256: 'd3dd9e7733aeff5c9f50687c7da6e8d01915a0bf07cfbefe1d9ac58241c61471',
  },
  reader100: {
    path: 'model/parseq-ndl-24x768-100-tiny-153epoch-261124.onnx',
    size: 42588187,
    sha256: '06462b0dbd5b0b8508545c8c3d485cf20dbf4ffa652fe145e69c9e7457080602',
  },
  /** 文字認識モデルが出力する文字の一覧 */
  charset: {
    path: 'config/NDLmoji.yaml',
    size: 42434,
    sha256: 'f6ad5a2de444b495155866af811cf1a98309dcae3225db802767ea531a2dc529',
  },
} satisfies Record<string, ModelFile>;

export type FileName = keyof typeof FILES;

/** NDLmoji.yaml から、文字の一覧（charset_train）を取り出す。 */
export function parseCharset(yaml: string): string[] {
  const line = yaml.split('\n').find((l) => l.trimStart().startsWith('charset_train:'));
  if (!line) throw new Error('charset_train not found');
  // 値は二重引用符で囲まれた文字列。使われている書き方（\" と \\）は JSON と同じ。
  return Array.from(JSON.parse(line.slice(line.indexOf(':') + 1).trim()) as string);
}

const CACHE_NAME = `pastable-ndlocr-${REVISION.slice(0, 12)}`;

async function sha256(bytes: Uint8Array): Promise<string> {
  // 中身を確かめられない環境（https でないページなど）では、確かめずに使うことはしない
  if (typeof crypto === 'undefined' || !crypto.subtle) throw new Error('Cannot verify files in this browser');
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function openCache(): Promise<Cache | null> {
  try {
    return typeof caches === 'undefined' ? null : await caches.open(CACHE_NAME);
  } catch {
    return null;
  }
}

/** 配られているものと同じ中身か。大きさと、中身のハッシュ（SHA-256）の両方を確かめる。 */
async function matches(file: ModelFile, bytes: Uint8Array): Promise<boolean> {
  return bytes.length === file.size && (await sha256(bytes)) === file.sha256;
}

/**
 * ファイルを読み込む。ブラウザに保存してあればそれを使い、なければダウンロードして保存する。
 * onProgress には、ダウンロードの進み（0〜1）を渡す。
 */
export function fetchFile(name: FileName, onProgress?: (ratio: number) => void): Promise<Uint8Array> {
  return fetchVerified(FILES[name], onProgress);
}

/**
 * ダウンロードしたものも、ブラウザに保存してあったものも、中身を確かめてから返す。
 * 保存してあったものが違っていたら（壊れた、書き換えられた）、捨ててダウンロードし直す。
 */
export async function fetchVerified(file: ModelFile, onProgress?: (ratio: number) => void): Promise<Uint8Array> {
  const url = `${MODEL_BASE}/${file.path}`;
  const cache = await openCache();
  const saved = await cache?.match(url).catch(() => undefined);
  if (saved) {
    const bytes = new Uint8Array(await saved.arrayBuffer());
    if (await matches(file, bytes)) return bytes;
    await cache?.delete(url).catch(() => false);
  }

  const response = await fetch(url);
  if (!response.ok) throw new Error(`Failed to download ${file.path}: ${response.status}`);
  let bytes: Uint8Array;
  if (response.body) {
    // 進みぐあいを出すために、少しずつ受け取る
    const reader = response.body.getReader();
    const buffer = new Uint8Array(file.size);
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (received + value.length > buffer.length) throw new Error(`Unexpected size: ${file.path}`);
      buffer.set(value, received);
      received += value.length;
      onProgress?.(received / file.size);
    }
    if (received !== file.size) throw new Error(`Unexpected size: ${file.path}`);
    bytes = buffer;
  } else {
    bytes = new Uint8Array(await response.arrayBuffer());
  }
  if (!(await matches(file, bytes))) throw new Error(`Checksum mismatch: ${file.path}`);
  try {
    await cache?.put(url, new Response(bytes as BodyInit, { headers: { 'content-length': String(bytes.length) } }));
  } catch {
    // 保存できなくても（容量の不足など）、認識は続けられる
  }
  return bytes;
}
