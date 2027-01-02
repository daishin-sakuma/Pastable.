/** 出力の文章を Markdown として読み解く（プレビューのため）。 */
import { describe, expect, it } from 'vitest';
import { parseInline, parseMarkdown } from '../src/core/markdown';

const parse = (...lines: string[]) => parseMarkdown(lines.join('\n'));
const paragraph = (...lines: string[]) => ({ type: 'paragraph', lines });
const text = (value: string) => ({ type: 'text', text: value });

describe('段落', () => {
  it('空行で段落を分ける。段落の中の改行と、行頭の空白は、そのまま残す', () => {
    expect(parse('\u3000一つめの段落。', '改行を残した行。', '', '', '二つめの段落。')).toEqual([
      paragraph('\u3000一つめの段落。', '改行を残した行。'),
      paragraph('二つめの段落。'),
    ]);
  });

  it('「・」で始まる行は、Markdown の箇条書きではないので、文章のまま', () => {
    expect(parse('・一つめ', '・二つめ')).toEqual([paragraph('・一つめ', '・二つめ')]);
  });

  it('何もなければ、まとまりもない', () => {
    expect(parseMarkdown('')).toEqual([]);
    expect(parseMarkdown(' \n\u3000\n')).toEqual([]);
  });
});

describe('表', () => {
  it('見出しの行と区切りの行があれば、表にする。\\| は、セルの中の縦線', () => {
    expect(parse('| 変更 | 確認 |', '| --- | --- |', '| 削除 | 10件すべて |', '| a \\| b | |')).toEqual([
      {
        type: 'table',
        head: ['変更', '確認'],
        align: [null, null],
        rows: [
          ['削除', '10件すべて'],
          ['a | b', ''],
        ],
      },
    ]);
  });

  it('区切りの行のコロンから、列の寄せ方を読む。列の足りない行は、空のセルで埋める', () => {
    expect(parse('| 左 | 中 | 右 |', '|:---|:-:|--:|', '| 1 |')).toEqual([
      { type: 'table', head: ['左', '中', '右'], align: ['left', 'center', 'right'], rows: [['1', '', '']] },
    ]);
  });

  it('区切りの行がないもの、列の数が合わないものは、表にしない', () => {
    expect(parse('| a | b |', '| c | d |')).toEqual([paragraph('| a | b |', '| c | d |')]);
    expect(parse('| a | b |', '| --- |')).toEqual([paragraph('| a | b |', '| --- |')]);
  });

  it('段落のすぐあとに続く表も、表にする', () => {
    const blocks = parse('結果は次のとおり。', '| a |', '| - |', '| 1 |', '以上。');
    expect(blocks.map((b) => b.type)).toEqual(['paragraph', 'table', 'paragraph']);
  });
});

describe('箇条書き', () => {
  it('-、*、+ と番号で始まる行は、項目。番号が 1 からでなければ、始まりの番号を持つ', () => {
    expect(parse('- 一つめ', '- 二つめ')).toEqual([
      {
        type: 'list',
        ordered: false,
        items: [{ children: [paragraph('一つめ')] }, { children: [paragraph('二つめ')] }],
      },
    ]);
    expect(parse('3. 三つめ', '4) 四つめ')).toMatchObject([{ type: 'list', ordered: true, start: 3 }]);
    expect(parse('1. 一つめ')).toEqual([{ type: 'list', ordered: true, items: [{ children: [paragraph('一つめ')] }] }]);
  });

  it('字下げされた項目は入れ子にし、字下げされた続きの行は、改行を残して項目に入れる', () => {
    expect(parse('- 親', '  - 子', '    - 孫', '- 消したページ：', '\u300012件', '続きではない行')).toEqual([
      {
        type: 'list',
        ordered: false,
        items: [
          {
            children: [
              paragraph('親'),
              {
                type: 'list',
                ordered: false,
                items: [
                  {
                    children: [
                      paragraph('子'),
                      { type: 'list', ordered: false, items: [{ children: [paragraph('孫')] }] },
                    ],
                  },
                ],
              },
            ],
          },
          { children: [paragraph('消したページ：', '12件')] },
        ],
      },
      paragraph('続きではない行'),
    ]);
  });

  it('空行のあとも、項目が続けば同じ箇条書き。ふつうの行が来たら、そこで終わる', () => {
    expect(parse('- a', '', '- b', '', '\u3000字下げした段落').map((b) => b.type)).toEqual(['list', 'paragraph']);
    expect(parse('- a', '', '- b')).toMatchObject([{ items: [{}, {}] }]);
  });

  it('記号の項目と番号の項目は、別の箇条書き', () => {
    expect(parse('- a', '1. b').map((b) => b.type)).toEqual(['list', 'list']);
  });

  it('項目の中の、``` で囲んだコードを読む', () => {
    expect(parse('1. 次を実行する', '   ```sh', '   npm test', '   ```', '2. 結果を見る')).toEqual([
      {
        type: 'list',
        ordered: true,
        items: [
          { children: [paragraph('次を実行する'), { type: 'code', text: 'npm test', lang: 'sh' }] },
          { children: [paragraph('結果を見る')] },
        ],
      },
    ]);
  });

  it('チェックボックスのある項目', () => {
    expect(parse('- [ ] まだ', '- [x] 済み')).toEqual([
      {
        type: 'list',
        ordered: false,
        items: [
          { checked: false, children: [paragraph('まだ')] },
          { checked: true, children: [paragraph('済み')] },
        ],
      },
    ]);
  });

  it('文の途中の番号（2 以上）や、空白の続かない記号は、項目にしない', () => {
    expect(parse('発売は', '2024. 春の予定')).toEqual([paragraph('発売は', '2024. 春の予定')]);
    expect(parse('-5度', '*注')).toEqual([paragraph('-5度', '*注')]);
  });
});

describe('見出し・コード・引用・線', () => {
  it('# のあとに空白のある行は見出し。空白がなければ、文章のまま', () => {
    expect(parse('# 大見出し', '### 小見出し ###', '#タグ')).toEqual([
      { type: 'heading', level: 1, text: '大見出し' },
      { type: 'heading', level: 3, text: '小見出し' },
      paragraph('#タグ'),
    ]);
  });

  it('``` や ~~~ で囲んだところは、中を読み解かずにコードとする。閉じていなければ、終わりまで', () => {
    expect(parse('```ts', 'const a = 1;', '', '| a | b |', '```', 'あと')).toEqual([
      { type: 'code', text: 'const a = 1;\n\n| a | b |', lang: 'ts' },
      paragraph('あと'),
    ]);
    expect(parse('~~~', '- a')).toEqual([{ type: 'code', text: '- a' }]);
  });

  it('空行のあとの、4 桁以上字下げされた行は、コード。段落に続く字下げは、段落の一部', () => {
    expect(parse('説明。', '', '    x = 1', '', '    y = 2', '', '終わり。')).toEqual([
      paragraph('説明。'),
      { type: 'code', text: 'x = 1\n\ny = 2' },
      paragraph('終わり。'),
    ]);
    expect(parse('def f():', '    return 1')).toEqual([paragraph('def f():', '    return 1')]);
  });

  it('> で始まる行は引用。中も同じように読み解く', () => {
    expect(parse('> 引用した文', '> - 項目', '外の文')).toEqual([
      {
        type: 'quote',
        children: [
          paragraph('引用した文'),
          { type: 'list', ordered: false, items: [{ children: [paragraph('項目')] }] },
        ],
      },
      paragraph('外の文'),
    ]);
  });

  it('--- や * * * だけの行は、区切りの線', () => {
    expect(parse('前', '---', '* * *', '後').map((b) => b.type)).toEqual(['paragraph', 'rule', 'rule', 'paragraph']);
  });
});

describe('行の中の書き方', () => {
  it('太字・斜体・打ち消し・コード', () => {
    expect(parseInline('これは**太字**と*斜体*と~~取り消し~~と`code`')).toEqual([
      text('これは'),
      { type: 'strong', children: [text('太字')] },
      text('と'),
      { type: 'em', children: [text('斜体')] },
      text('と'),
      { type: 'del', children: [text('取り消し')] },
      text('と'),
      { type: 'code', text: 'code' },
    ]);
  });

  it('入れ子の強調', () => {
    expect(parseInline('***両方***')).toEqual([
      { type: 'strong', children: [{ type: 'em', children: [text('両方')] }] },
    ]);
    expect(parseInline('*外 **中** 外*')).toEqual([
      { type: 'em', children: [text('外 '), { type: 'strong', children: [text('中')] }, text(' 外')] },
    ]);
  });

  it('印にならない記号は、そのまま出す', () => {
    for (const plain of ['2 * 3 * 4', '*.txt と *.md', 'snake_case_name と a_b', '~/.config', 'f(*args, **kwargs)']) {
      expect(parseInline(plain)).toEqual([text(plain)]);
    }
  });

  it('コードの中は読み解かない。\\ で打ち消した記号は、記号のまま', () => {
    expect(parseInline('`**a**` と \\*b\\*')).toEqual([{ type: 'code', text: '**a**' }, text(' と *b*')]);
    expect(parseInline('`` a`b ``')).toEqual([{ type: 'code', text: 'a`b' }]);
    expect(parseInline('閉じていない `code')).toEqual([text('閉じていない `code')]);
  });

  it('リンクは、http・https・mailto の行き先だけを開けるようにする', () => {
    expect(parseInline('[公式](https://example.com/a_(b) "題")を見る')).toEqual([
      { type: 'link', href: 'https://example.com/a_(b)', children: [text('公式')] },
      text('を見る'),
    ]);
    expect(parseInline('<https://example.com>')).toEqual([
      { type: 'link', href: 'https://example.com', children: [text('https://example.com')] },
    ]);
    // 相対パスや、スクリプトを動かす行き先は、開けないリンクにする
    expect(parseInline('[手引き](./guide.md)')).toEqual([{ type: 'link', children: [text('手引き')] }]);
    expect(parseInline('[x](javascript:alert(1))')).toEqual([{ type: 'link', children: [text('x')] }]);
  });

  it('画像と HTML のタグは、書かれたとおりに出す。<br> だけは改行にする', () => {
    expect(parseInline('![図](https://example.com/a.png)')).toEqual([text('![図](https://example.com/a.png)')]);
    expect(parseInline('<b>太字</b><script>')).toEqual([text('<b>太字</b><script>')]);
    expect(parseInline('一行目<br>二行目<BR />三行目')).toEqual([
      text('一行目'),
      { type: 'break' },
      text('二行目'),
      { type: 'break' },
      text('三行目'),
    ]);
  });
});
