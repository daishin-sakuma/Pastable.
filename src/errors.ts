/** パスワードで保護された PDF */
export class PdfPasswordError extends Error {}

/** 対応していない形式（format）、または画像として開けないファイル（image）。 */
export class UnsupportedFileError extends Error {
  constructor(readonly reason: 'image' | 'format') {
    super(reason);
  }
}
