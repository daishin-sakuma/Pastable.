/** パスワードで保護された PDF */
export class PdfPasswordError extends Error {}

/** 対応していない形式（format）、または画像として開けないファイル（image）。 */
export class UnsupportedFileError extends Error {
  constructor(readonly reason: 'image' | 'format') {
    super(reason);
  }
}

/**
 * 読み込みに必要なもの（アプリの一部、文字認識用のデータ）を取得できなかった。
 * 接続が切れているときや、開いたままのページが古くなったときに起きる。ファイルの側の問題ではない。
 */
export class UnavailableError extends Error {}

/** 必要なものを取りにいく処理を包む。取得できなかったら、その旨の例外にする。 */
export function required<T>(loading: Promise<T>): Promise<T> {
  return loading.catch((error) => {
    console.error(error);
    throw new UnavailableError();
  });
}

/**
 * 中断の知らせ（signal）が来たら、promise の結果を待たずに、そこでやめる。
 * 途中で止められない処理（別のスレッドでの認識など）を、待っている側だけ先へ進めるために使う。
 */
export function abortable<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  return new Promise<T>((resolve, reject) => {
    const stop = () => reject(signal.reason);
    if (signal.aborted) stop();
    else signal.addEventListener('abort', stop, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', stop);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener('abort', stop);
        reject(error);
      },
    );
  });
}
