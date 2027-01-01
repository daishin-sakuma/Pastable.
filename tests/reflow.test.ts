import { describe, expect, it } from 'vitest';
import { defaultOptions, reflowPages, reflowText } from '../src/core';

/** 和文を n 文字ごとに折り返す（紙面の 1 行ごとに改行が入った状態を作る）。 */
function wrapJa(paragraph: string, n: number): string {
  const chars = Array.from(paragraph);
  const lines: string[] = [];
  for (let i = 0; i < chars.length; i += n) lines.push(chars.slice(i, i + n).join(''));
  return lines.join('\n');
}

/** 欧文を n 文字以内で単語の切れ目で折り返す。 */
function wrapEn(paragraph: string, n: number): string {
  const lines: string[] = [];
  let cur = '';
  for (const word of paragraph.split(' ')) {
    if (cur && (cur + ' ' + word).length > n) {
      lines.push(cur);
      cur = word;
    } else cur = cur ? cur + ' ' + word : word;
  }
  if (cur) lines.push(cur);
  return lines.join('\n');
}

const run = (raw: string, options = {}) => reflowText(raw, { ...defaultOptions, ...options }).text;

const P1 = '文書を紙面に収めるとき、行は版面の幅に合わせて折り返される。この折り返しは読み手のためのものであり、書き手が意図した改行ではない。貼り付けた先で直すのは手間である。';
const P2 = 'ところが、PDFから文章をコピーすると、折り返しの位置に改行や空白が残ってしまうことが多い。段落の切れ目は、行が右端に届かずに終わっているかどうかで見分けられる。';
const P3 = '行間が他より広く空いていれば、そこには意図的な空行があったと考えてよい。字下げは書き手の意図であるから、コピーした後にも残っているべきだ。これは和文でも欧文でも同じである。';

describe('和文', () => {
  it('紙面の都合の改行をつなぎ、段落の切れ目は残す', () => {
    const raw = [wrapJa(P1, 30), wrapJa(P2, 30), wrapJa(P3, 30)].join('\n');
    expect(run(raw)).toBe([P1, P2, P3].join('\n'));
  });

  it('全角スペースの字下げと、意図的な空行を残す', () => {
    const raw = [wrapJa('\u3000' + P1, 30), wrapJa('\u3000' + P2, 30), '', wrapJa('\u3000' + P3, 30)].join('\n');
    expect(run(raw)).toBe(`\u3000${P1}\n\u3000${P2}\n\n\u3000${P3}`);
  });

  it('前の行が右端まで届いていても、字下げで始まる行は新しい段落にする', () => {
    const a = 'あ'.repeat(60) + '。';
    const b = 'い'.repeat(45) + '。';
    // a の最終行は 30 文字ちょうどになるようにして、右端まで届かせる
    const raw = wrapJa('\u3000' + 'あ'.repeat(58) + '。', 30) + '\n' + wrapJa('\u3000' + b, 30);
    expect(wrapJa('\u3000' + 'あ'.repeat(58) + '。', 30).split('\n').pop()!.length).toBe(30);
    expect(run(raw)).toBe(`\u3000${'あ'.repeat(58)}。\n\u3000${b}`);
    expect(a.length).toBe(61);
  });

  it('字下げを残さない設定では全角スペースを付けない', () => {
    const raw = [wrapJa('\u3000' + P1, 30), wrapJa('\u3000' + P2, 30)].join('\n');
    expect(run(raw, { keepIndent: false })).toBe(`${P1}\n${P2}`);
  });

  it('空行を残さない設定では改行 1 つにする', () => {
    const raw = [wrapJa(P1, 30), '', wrapJa(P2, 30)].join('\n');
    expect(run(raw)).toBe(`${P1}\n\n${P2}`);
    expect(run(raw, { keepBlankLines: false })).toBe(`${P1}\n${P2}`);
  });

  it('英数字が混ざる行でも、行をまたいでスペースを入れない', () => {
    const raw = 'このアプリはブラウザの中だけで動作し、読み込んだPDF\nファイルをサーバーへ送ることはない。2026年12月の時点で\nはChromeとSafariで動作を確かめている。';
    expect(run(raw)).toBe(
      'このアプリはブラウザの中だけで動作し、読み込んだPDFファイルをサーバーへ送ることはない。2026年12月の時点ではChromeとSafariで動作を確かめている。',
    );
  });

  it('箇条書きは 1 項目ずつ分け、項目の中の折り返しはつなぐ', () => {
    const raw = [
      '確認する点は次のとおりである。',
      '・行が右端まで届いているかどうか。届いていれば折り返しとみ',
      'なす。',
      '・行間が広く空いているかどうか。',
      '・次の行が字下げで始まっているかどうか。',
    ].join('\n');
    expect(run(raw)).toBe(
      [
        '確認する点は次のとおりである。',
        '・行が右端まで届いているかどうか。届いていれば折り返しとみなす。',
        '・行間が広く空いているかどうか。',
        '・次の行が字下げで始まっているかどうか。',
      ].join('\n'),
    );
  });

  it('文の途中に挟まったページ番号を取り除いてつなぐ', () => {
    const lines = wrapJa(P1 + P2 + P3, 30).split('\n');
    const raw = [...lines.slice(0, 3), '', '- 12 -', '', ...lines.slice(3)].join('\n');
    expect(run(raw)).toBe(P1 + P2 + P3);
  });

  it('両端揃えで文字間に入ったスペースを取り除く', () => {
    const raw = '文 書 を 紙 面 に 収 め る と き 、 行 は 版 面 の 幅 に\n合 わ せ て 折 り 返 さ れ る 。';
    expect(run(raw)).toBe('文書を紙面に収めるとき、行は版面の幅に合わせて折り返される。');
  });

  it('見出しや氏名にある意図的な半角スペースは残す', () => {
    expect(run('第1章 はじめに\n\n担当 山田 太郎')).toBe('第1章 はじめに\n\n担当 山田 太郎');
  });

  it('1 行にまとまった段落の、折り返し位置に入ったスペースを取り除く', () => {
    const flat = (p: string) => wrapJa(p, 30).split('\n').join(' ');
    expect(run([flat(P1), flat(P2)].join('\n'))).toBe(`${P1}\n${P2}`);
  });

  it('行末が英数字のところがあっても、その先の折り返しのスペースを取り除く', () => {
    // 2 行目の終わりが「PDF」。そこのスペースは、折り返しでできたものかどうか見分けられないので残る
    const a = 'あ'.repeat(30);
    const lines = [a, 'い'.repeat(27) + 'PDF', 'う'.repeat(30), 'え'.repeat(30), 'お'.repeat(30), 'か'.repeat(10) + '。'];
    const expected = `${lines[0]}${lines[1]} ${lines.slice(2).join('')}`;
    expect(run(lines.join(' '))).toBe(expected);
    // ほかの段落から 1 行の長さが分かっているときも同じ
    expect(run([wrapJa(P1, 30).split('\n').join(' '), lines.join(' ')].join('\n'))).toBe(`${P1}\n${expected}`);
  });

  it('康熙部首として入っている字を、ふつうの漢字に直す', () => {
    // U+2F00（一）・U+2F08（人）・U+2F47（日）
    expect(run('\u2f00\u2f08の\u2f47')).toBe('一人の日');
  });

  it('スペースを残す設定では何も取り除かない', () => {
    const raw = '文 書 を 紙 面 に 収 め る と き';
    expect(run(raw, { cjkSpaces: 'keep' })).toBe(raw);
    expect(run('担当 山田 太郎', { cjkSpaces: 'remove' })).toBe('担当山田太郎');
  });
});

describe('欧文', () => {
  const E1 =
    'When a document is laid out on a page, each line is broken to fit the width of the text block. These breaks exist for the reader and carry no meaning of their own.';
  const E2 =
    'Copying text out of a PDF, however, often preserves every one of them. The result is a paragraph chopped into short pieces that must be repaired by hand.';

  it('行をスペース 1 つでつなぎ、段落の切れ目は残す', () => {
    const raw = [wrapEn(E1, 60), wrapEn(E2, 60)].join('\n');
    expect(run(raw)).toBe(`${E1}\n${E2}`);
  });

  it('空行で区切られた段落を保つ', () => {
    const raw = [wrapEn(E1, 60), '', wrapEn(E2, 60)].join('\n');
    expect(run(raw)).toBe(`${E1}\n\n${E2}`);
  });

  it('行末のハイフンで分割された単語をつなぐ', () => {
    const raw = 'The quick brown fox jumps over the lazy dog and keeps on run-\nning through the forest until the evening comes around again.';
    expect(run(raw)).toBe(
      'The quick brown fox jumps over the lazy dog and keeps on running through the forest until the evening comes around again.',
    );
    expect(run(raw, { dehyphenate: false })).toBe(
      'The quick brown fox jumps over the lazy dog and keeps on run-ning through the forest until the evening comes around again.',
    );
  });

  it('複合語のハイフンは、行末にあっても残す', () => {
    const raw = 'This approach is widely regarded as the current state-of-the-\nArt method for the task and it is used throughout the industry.';
    expect(run(raw)).toContain('state-of-the-Art method');
  });

  it('余分な連続スペースを 1 つにまとめる', () => {
    expect(run('Hello    world,   this  is   fine.')).toBe('Hello world, this is fine.');
  });

  it('番号つきの項目は 1 項目ずつ分ける', () => {
    const raw = [
      'The procedure has three steps:',
      '1. Load the file and read every line together with its position on the',
      'page.',
      '2. Decide which line breaks are intentional.',
      '3. Join the rest.',
    ].join('\n');
    expect(run(raw)).toBe(
      [
        'The procedure has three steps:',
        '1. Load the file and read every line together with its position on the page.',
        '2. Decide which line breaks are intentional.',
        '3. Join the rest.',
      ].join('\n'),
    );
  });
});

describe('ページ番号', () => {
  it('紙面の上にある大きな字の番号（章の番号）は、ページ番号として取り除かない', () => {
    const body = ['文書を紙面に収めるとき、行は版面の幅に', '合わせて折り返される。'];
    const page = (size: number) => ({
      width: 600,
      height: 800,
      runs: [
        { str: '1', x: 60, y: 70, w: size * 0.55, size },
        ...body.map((str, i) => ({ str, x: 60, y: 160 + i * 18, w: Array.from(str).length * 10, size: 10 })),
      ],
    });
    const text = (size: number) => reflowPages([page(size)], defaultOptions, 'pdf').text;
    expect(text(24)).toBe(`1\n\n${body.join('')}`);
    // 本文と同じ大きさなら、ページ番号
    expect(text(10)).toBe(body.join(''));
  });

  it('ふつうの単語をローマ数字のページ番号と取り違えない', () => {
    const raw = 'The following word stands alone on its line:\ncivil\nAnd the text goes on after that single word here.';
    expect(run(raw)).toContain('civil');
  });

  it('連番になっているページ番号をまとめて取り除く', () => {
    const body = wrapJa(P1 + P2, 30).split('\n');
    const raw = [...body.slice(0, 2), '1', ...body.slice(2, 4), '2', ...body.slice(4)].join('\n');
    expect(run(raw)).toBe(P1 + P2);
  });

  it('数字だけが並んでいるところは、ページ番号として取り除かない', () => {
    // 番号のあいだに本文がない並びは、本文に書かれた数字
    const numbers = reflowText('1\n2\n3', defaultOptions);
    expect(numbers.text).toBe('1 2 3');
    expect(numbers.stats.removed).toBe(0);
    const body = wrapJa(P1, 30).split('\n');
    expect(run([...body, '', '10', '20', '30'].join('\n'))).toBe(`${P1}\n\n10\n20\n30`);
  });

  it('取り除くと何も残らないときは、取り除かない', () => {
    expect(reflowText('- 3 -\nPage 4', defaultOptions)).toMatchObject({ text: '- 3 - Page 4', stats: { removed: 0 } });
    expect(reflowText('12', defaultOptions).text).toBe('12');
  });
});

describe('改ページで区切られた、座標のない文章', () => {
  const removed = (raw: string) => reflowText(raw, defaultOptions).stats.removed;

  it('どのページにも同じ行しかないときは、取り除かない', () => {
    expect(run('A\fA')).toBe('A A');
    expect(removed('A\fA')).toBe(0);
  });

  it('数字だけが違う先頭の行は、本文が少ないページでは、見出しとして残す', () => {
    const raw = 'Title 1\nAlpha\fTitle 2\nBeta';
    expect(run(raw)).toBe('Title 1 Alpha Title 2 Beta');
    expect(removed(raw)).toBe(0);
  });

  it('1 字も違わない先頭の行は、あとに本文が続いていれば、柱として取り除く', () => {
    const body = wrapJa(P1, 30).split('\n');
    const raw = ['年次報告書', ...body.slice(0, 2)].join('\n') + '\f' + ['年次報告書', ...body.slice(2)].join('\n');
    expect(run(raw)).toBe(P1);
    expect(removed(raw)).toBe(2);
  });

  it('数字だけが違う先頭の行は、どのページにも本文が 3 行以上続いていれば、柱として取り除く', () => {
    const body = wrapJa(P1 + P2, 30).split('\n');
    const raw =
      ['年次報告書 12', ...body.slice(0, 3)].join('\n') + '\f' + ['年次報告書 13', ...body.slice(3)].join('\n');
    expect(body.length).toBeGreaterThanOrEqual(6);
    expect(run(raw)).toBe(P1 + P2);
    expect(removed(raw)).toBe(2);
  });

  it('その行しかないページでは、取り除かない', () => {
    const body = wrapJa(P1, 30).split('\n');
    const raw = ['年次報告書', ...body].join('\n') + '\f年次報告書';
    expect(removed(raw)).toBe(1);
    expect(run(raw)).toContain('年次報告書');
  });
});
