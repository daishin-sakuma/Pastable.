/** 位置つきの文字列片（PDF のテキスト項目や OCR の単語）。座標は左上原点・下向きが正。 */
export interface Run {
  str: string;
  /** 左端 */
  x: number;
  /** ベースラインの y */
  y: number;
  /** 幅 */
  w: number;
  /** 文字サイズ（1em の長さ） */
  size: number;
}

export interface PageInput {
  width: number;
  height: number;
  runs: Run[];
  /** 文字認識（OCR）で読み取ったページ */
  ocr?: boolean;
}

/** 紙面上の 1 行。 */
export interface Line {
  text: string;
  x0: number;
  x1: number;
  y: number;
  size: number;
  page: number;
  /** ページ内の段（カラム）番号。読む順に並ぶ。 */
  col: number;
  /** 折り返されていない、それだけで 1 つの段落になっている行 */
  solo?: boolean;
  /** 文字認識（OCR）で読み取った行 */
  ocr?: boolean;
}

export type CjkSpaceMode = 'smart' | 'remove' | 'keep';

export type SourceKind = 'pdf' | 'ocr' | 'text';

export interface Options {
  /** 紙面の都合で折り返された行をつなぐ。切ると、行ごとの改行をそのまま残す。 */
  joinLines: boolean;
  /** 段落頭の字下げ（全角スペース）を残す */
  keepIndent: boolean;
  /** 意図的な空行を残す */
  keepBlankLines: boolean;
  /** ヘッダー・フッター・ページ番号を取り除く */
  stripHeaderFooter: boolean;
  /** 行末のハイフンで分割された英単語をつなぐ */
  dehyphenate: boolean;
  /** 日本語の文字間に入った半角スペースの扱い */
  cjkSpaces: CjkSpaceMode;
  /**
   * 画像から読み取った和文の括弧や記号を、全角にする。
   * 文字認識は全角と半角を見分けられず、( ) : などを半角で返すため。
   */
  wideSymbols: boolean;
}

export const defaultOptions: Options = {
  joinLines: true,
  keepIndent: true,
  keepBlankLines: true,
  stripHeaderFooter: true,
  dehyphenate: true,
  cjkSpaces: 'smart',
  wideSymbols: true,
};

export interface ReflowStats {
  /** 入力の行数 */
  lines: number;
  /** 出力の段落数 */
  paragraphs: number;
  /** つないだ改行の数 */
  joined: number;
  /** 取り除いたヘッダー・フッター行の数 */
  removed: number;
}

export interface ReflowResult {
  text: string;
  stats: ReflowStats;
}
