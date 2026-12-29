/** パスワードで保護された PDF */
export class PdfPasswordError extends Error {}

/** 対応していない形式、または開けないファイル。message は利用者にそのまま見せる文面。 */
export class UnsupportedFileError extends Error {}
