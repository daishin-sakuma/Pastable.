/** 「サンプル」を押したときに入力へ入れる文章。 */
import type { Topic } from './urls';

/**
 * サンプル。紙面の 1 行の長さで折り返し、途中にページの切れ目（ページ番号）をはさんだ文章。
 * 和文の折り返し、字下げ、ページをまたぐ文、意図した空行、行末のハイフンで分かれた英単語を含む。
 */
const SAMPLE = [
  '　PDFの文章をコピーするとき、紙面の都合で挿入され',
  'た行の折り返しが「改行」として解釈されてしまうこと',
  'があります。そのため、ただ行が変わっただけなのに改',
  '行や空白が入り込み、ひと続きの文章がこま切れになっ',
  'てしまいます。',
  '　Pastable.は、こうした紙面の都合による改行を見分け',
  'て、文章をもとのなめらかな形に戻します。ページ番号',
  'やヘッダーのように、PDF上でしか意味を持たないもの',
  '',
  '- 12 -',
  '',
  'も取り除くことができます。',
  '',
  'When text is set on a page, each line breaks where',
  'the column ends. Those breaks help the eye; the',
  'writer never put them there. Pastable. joins the',
  'lines again, mends words split by a hyphen, and',
  'leaves out page numbers and running headers. Every',
  'paragraph, indent and blank line the writer in-',
  'tended stays in place.',
].join('\n');

/**
 * 端末からコピーした文章のページのサンプル。AI の CLI の回答を 76 桁で折り返したもの
 * （Ink と同じ折り返し方で作った）。和文と英文の段落、番号つきの項目、罫線で描いた表を含む。
 * 表は、Claude Code が描く形（件と件のあいだにも罫線を引く）にしてある。
 */
const TERMINAL_SAMPLE = [
  '⏺ テストが落ちていた原因は、キャッシュのキーにロケールが入っていなかったこと',
  '  です。そのため、ある言語で作った応答が、別の言語のリクエストに返されること',
  '  がありました。',
  '',
  '  The fix is small: the key now starts with the locale, and a regression',
  '  test renders the same page in English and Japanese to make sure each',
  '  request gets its own language back.',
  '',
  '  1. キーの先頭にロケールを足しました（src/cache/key.ts）。古いキャッシュは',
  '     読まれなくなり、期限が来ると消えます。',
  '  2. 英語と日本語で同じページを描き、それぞれの言語で返ることを確かめるテス',
  '     トを足しました。',
  '',
  '  ┌────────────┬──────────┐',
  '  │ テスト     │ 結果     │',
  '  ├────────────┼──────────┤',
  '  │ 変更の前   │ 失敗     │',
  '  ├────────────┼──────────┤',
  '  │ 変更のあと │ 成功     │',
  '  └────────────┴──────────┘',
  '',
  '  確かめるには、npm testを実行してください。',
].join('\n');

/** 「サンプル」を押したときに入れる文章。そのページの主題に合ったものを入れる（画像のサンプルはないので、文字認識のページでは PDF のものを入れる）。 */
export const samples: Record<Topic, string> = { pdf: SAMPLE, terminal: TERMINAL_SAMPLE, ocr: SAMPLE };
