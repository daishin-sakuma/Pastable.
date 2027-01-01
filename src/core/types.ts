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
  /** それだけで 1 行になり、そのまま残すもの（画像から読み取った表の 1 行。str は Markdown の表の形） */
  pre?: boolean;
  /** 表の 1 行の、セルごとの文字列 */
  cells?: string[];
  /** 表の見出しの行 */
  head?: boolean;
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
  /** 端末（等幅の画面）からコピーした行。x0・x1 は桁数 ÷ 2（全角 1 字 = 1）で、行頭の空白は x0 に含めてある */
  mono?: boolean;
  /** そのまま残す行（コードや表）。ほかの行とつながず、空白も詰めない */
  pre?: boolean;
  /** コードの中で、前の行とのあいだにあった空行の数。その数のまま書き出す */
  gap?: number;
  /** 画像から読み取った表の 1 行の、セルごとの文字列（書き出す形は、設定に合わせて最後に決める） */
  cells?: string[];
  /** 表の見出しの行 */
  head?: boolean;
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
  /**
   * 罫線で描いた表を、Markdown の表に書き直す（セルの中の折り返しもつなぐ）。
   * 切ると、画面に描かれた形のまま残す。
   */
  markdownTables: boolean;
}

export const defaultOptions: Options = {
  joinLines: true,
  keepIndent: true,
  keepBlankLines: true,
  stripHeaderFooter: true,
  dehyphenate: true,
  cjkSpaces: 'smart',
  wideSymbols: true,
  markdownTables: true,
};

const CJK_SPACE_MODES: readonly unknown[] = ['smart', 'remove', 'keep'] satisfies CjkSpaceMode[];

/**
 * 保存してあった設定を読む。型の合う値だけを使い、ほかは既定の値にする
 * （壊れた値や、古い版が保存した値で、画面がおかしくならないように）。
 */
export function readOptions(saved: unknown): Options {
  const options = { ...defaultOptions };
  if (!saved || typeof saved !== 'object') return options;
  const record = saved as Record<string, unknown>;
  for (const key of Object.keys(defaultOptions) as (keyof Options)[]) {
    const value = record[key];
    if (key === 'cjkSpaces') {
      if (CJK_SPACE_MODES.includes(value)) options.cjkSpaces = value as CjkSpaceMode;
    } else if (typeof value === 'boolean') {
      options[key] = value;
    }
  }
  return options;
}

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
