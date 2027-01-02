/**
 * 端末（AI の CLI など）からコピーした文章：画面の幅で折り返された行を、もとの段落に戻す。
 *
 * 貼り付ける文章は、Ink（端末の画面を描くライブラリ）が使う wrap-ansi で実際に折り返して作った。
 * 行頭の 2 桁の字下げと、発言の頭の印（⏺）は、CLI の画面をまねたもの。
 */
import { describe, expect, it } from 'vitest';
import { defaultOptions, reflowText } from '../src/core';
import { charColumns, columns, preformattedRows, readTerminal } from '../src/core/terminal';

const reflow = (rows: string[], options = defaultOptions) => reflowText(rows.join('\n'), options).text;

describe('端末からコピーした和文', () => {
  it('空白のない和文：右端で切れた行をつなぎ、箇条書きの続きの行を項目に戻す', () => {
    // 「約1 / 8秒」のように、数字の途中で切れた行も、空白を入れずにつなぐ
    const pasted = [
      '⏺ レビューの21件のうち19件に対応し、1.20.0として本番に反映しました。残る2件のう',
      '  ち、Medium-7はscript-srcの指定だけを見送り、Low-3の後半（100字を超える縦の行）',
      '  はコードを入れたものの実際には直っていません。',
      '',
      '  型の検査とテスト（265件）は通り、新しく入れたCIも成功しています。本番でも、和',
      '  文・欧文の文字認識と縦書きPDFが、エラーなしで動くことを確かめました。',
      '',
      '  対応したもの',
      '',
      '  - High-1（Tesseractが止まったままになる）: 認識用データを取得できないとき、約1',
      '    8秒で「必要なデータを読み込めませんでした」と出るようになりました。',
      '  - High-2（手直しが消える）: 出力欄の手直しは、もとの文章が変わるまで残ります。',
      '    次のファイルが読み終わると、その文章は後ろに足されます。',
      '  - High-3（大きな画像）: 画像は1,600万画素までに縮めてから読みます。',
      '  - High-4（外部CDNのプログラム）: Tesseractのプログラムは、このサイトから配るよ',
      '    うにしました。認識用データ（言語データ）だけはjsDelivrのままです。',
      '',
      '  確かめていないこと',
      '',
      '  実機のSafari・iOS・Firefoxでは試していません（確認はEdgeのヘッドレスだけです）',
      '  。Safariはcredentiallessに対応していないはずで、その場合は従来どおり1スレッド',
      '  で動きます。',
    ];
    const restored = [
      'レビューの21件のうち19件に対応し、1.20.0として本番に反映しました。残る2件のうち、Medium-7はscript-srcの指定だけを見送り、Low-3の後半（100字を超える縦の行）はコードを入れたものの実際には直っていません。',
      '',
      '型の検査とテスト（265件）は通り、新しく入れたCIも成功しています。本番でも、和文・欧文の文字認識と縦書きPDFが、エラーなしで動くことを確かめました。',
      '',
      '対応したもの',
      '',
      '- High-1（Tesseractが止まったままになる）: 認識用データを取得できないとき、約18秒で「必要なデータを読み込めませんでした」と出るようになりました。',
      '- High-2（手直しが消える）: 出力欄の手直しは、もとの文章が変わるまで残ります。次のファイルが読み終わると、その文章は後ろに足されます。',
      '- High-3（大きな画像）: 画像は1,600万画素までに縮めてから読みます。',
      '- High-4（外部CDNのプログラム）: Tesseractのプログラムは、このサイトから配るようにしました。認識用データ（言語データ）だけはjsDelivrのままです。',
      '',
      '確かめていないこと',
      '',
      '実機のSafari・iOS・Firefoxでは試していません（確認はEdgeのヘッドレスだけです）。Safariはcredentiallessに対応していないはずで、その場合は従来どおり1スレッドで動きます。',
    ];
    expect(reflow(pasted)).toBe(restored.join('\n'));
  });

  it('英数字の前後に空白を置く和文：折り返しで消えた空白を戻し、URL とパスを 1 語として扱う', () => {
    // 「詳しくは」だけの短い行は、次の語（URL）が入らずに折り返したもの。URL の次の行の頭に残った空白は、
    // 前の行がちょうど右端まで埋まっていたしるし
    const pasted = [
      '⏺ 依存を入れ直すには、プロジェクトのフォルダで npm install を実行し、そのあと',
      '  npm run build で確かめてください。設定は vercel.json と package.json',
      '  にあります。Vite',
      '  の設定を変えたときは、開発サーバーを再起動しないと反映されません。',
      '',
      '  今回の変更では、React のコンポーネントを 3 つに分け、状態の管理を useReducer',
      '  に寄せました。テストは Vitest で 42 件を追加し、すべて通っています。CI は',
      '  GitHub Actions で動かしています。',
      '',
      '  1. ブランチを作り、変更をコミットします。コミットのメッセージは、何を直したか',
      '     が分かる 1 行にしてください。',
      '  2. プルリクエストを開き、CI が通るのを待ちます。',
      '  3. レビューを受けて、問題がなければ main にマージします。マージのあと、Vercel',
      '     が自動で本番に反映します。',
      '',
      '  詳しくは',
      '  https://example.com/docs/guides/getting-started/installation-and-configuration',
      '   を見てください。設定のファイルは',
      '  /Users/name/Documents/projects/example/config/settings.json です。',
    ];
    const restored = [
      '依存を入れ直すには、プロジェクトのフォルダで npm install を実行し、そのあと npm run build で確かめてください。設定は vercel.json と package.json にあります。Vite の設定を変えたときは、開発サーバーを再起動しないと反映されません。',
      '',
      '今回の変更では、React のコンポーネントを 3 つに分け、状態の管理を useReducer に寄せました。テストは Vitest で 42 件を追加し、すべて通っています。CI は GitHub Actions で動かしています。',
      '',
      '1. ブランチを作り、変更をコミットします。コミットのメッセージは、何を直したかが分かる 1 行にしてください。',
      '2. プルリクエストを開き、CI が通るのを待ちます。',
      '3. レビューを受けて、問題がなければ main にマージします。マージのあと、Vercel が自動で本番に反映します。',
      '',
      '詳しくは https://example.com/docs/guides/getting-started/installation-and-configuration を見てください。設定のファイルは /Users/name/Documents/projects/example/config/settings.json です。',
    ];
    expect(reflow(pasted)).toBe(restored.join('\n'));
  });

  it('和文の字のあいだでも折り返す道具（行が右端まで詰まる）', () => {
    const pasted = [
      '  依存を入れ直すには、プロジェクトのフォルダで npm install を',
      '  実行し、そのあと npm run build で確かめてください。設定は',
      '  vercel.json と package.json にあります。Vite の設定を変えた',
      '  ときは、開発サーバーを再起動しないと反映されません。',
      '',
      '  今回の変更では、React のコンポーネントを 3 つに分け、状態の',
      '  管理を useReducer に寄せました。テストは Vitest で 42 件を追',
      '  加し、すべて通っています。CI は GitHub Actions で動かしてい',
      '  ます。',
      '',
      '  1. ブランチを作り、変更をコミットします。コミットのメッセー',
      '     ジは、何を直したかが分かる 1 行にしてください。',
      '  2. プルリクエストを開き、CI が通るのを待ちます。',
      '  3. レビューを受けて、問題がなければ main にマージします。',
      '     マージのあと、Vercel が自動で本番に反映します。',
      '',
      '  詳しくは',
      '  https://example.com/docs/guides/getting-started/installation',
      '  -and-configuration を見てください。設定のファイルは',
      '  /Users/name/Documents/projects/example/config/settings.json',
      '  です。',
    ];
    const restored = [
      '依存を入れ直すには、プロジェクトのフォルダで npm install を実行し、そのあと npm run build で確かめてください。設定は vercel.json と package.json にあります。Vite の設定を変えたときは、開発サーバーを再起動しないと反映されません。',
      '',
      '今回の変更では、React のコンポーネントを 3 つに分け、状態の管理を useReducer に寄せました。テストは Vitest で 42 件を追加し、すべて通っています。CI は GitHub Actions で動かしています。',
      '',
      '1. ブランチを作り、変更をコミットします。コミットのメッセージは、何を直したかが分かる 1 行にしてください。',
      '2. プルリクエストを開き、CI が通るのを待ちます。',
      '3. レビューを受けて、問題がなければ main にマージします。マージのあと、Vercel が自動で本番に反映します。',
      '',
      '詳しくは https://example.com/docs/guides/getting-started/installation-and-configuration を見てください。設定のファイルは /Users/name/Documents/projects/example/config/settings.json です。',
    ];
    expect(reflow(pasted)).toBe(restored.join('\n'));
  });

  it('表・コード・入れ子の箇条書きは、形を変えない', () => {
    const pasted = [
      '⏺ 原因は、キャッシュのキーにロケールが入っていなかったことです。そのため、ある言',
      '  語で作った応答が、別の言語のリクエストに返されることがありました。',
      '',
      '  次の2点を直しました。',
      '',
      '  - キーにロケールを入れる（src/cache/key.ts）',
      '  - 英語と日本語の両方で同じページを描き、それぞれの言語で返ることを確かめるテス',
      '    トを足す（tests/cache.test.ts）',
      '    - テストでは時計を差し替えているので、キャッシュの保持時間には左右されません',
      '      。',
      '',
      '  npm ci',
      '  npm run typecheck',
      '  npm test -- --run tests/cache.test.ts',
      '',
      '  失敗したときは、出力の最後の20行ほどを貼ってください。原因の見当がつきやすくな',
      '  ります。',
      '',
      '  ┌──────────┬──────────┐',
      '  │ 項目     │ 結果     │',
      '  ├──────────┼──────────┤',
      '  │ テスト   │ 265件    │',
      '  │ ビルド   │ 成功     │',
      '  └──────────┴──────────┘',
      '',
      '  以上です。',
    ];
    const restored = [
      '原因は、キャッシュのキーにロケールが入っていなかったことです。そのため、ある言語で作った応答が、別の言語のリクエストに返されることがありました。',
      '',
      '次の2点を直しました。',
      '',
      '- キーにロケールを入れる（src/cache/key.ts）',
      '- 英語と日本語の両方で同じページを描き、それぞれの言語で返ることを確かめるテストを足す（tests/cache.test.ts）',
      '  - テストでは時計を差し替えているので、キャッシュの保持時間には左右されません。',
      '',
      'npm ci',
      'npm run typecheck',
      'npm test -- --run tests/cache.test.ts',
      '',
      '失敗したときは、出力の最後の20行ほどを貼ってください。原因の見当がつきやすくなります。',
      '',
      '| 項目 | 結果 |',
      '| --- | --- |',
      '| テスト | 265件 |',
      '| ビルド | 成功 |',
      '',
      '以上です。',
    ];
    expect(reflow(pasted)).toBe(restored.join('\n'));
  });
});

describe('端末からコピーした英文', () => {
  it('語のあいだに空白を入れてつなぎ、入れ子の箇条書きの字下げを残す', () => {
    const pasted = [
      "⏺ I've fixed the failing test. The root cause was that the cache key did",
      '   not include the locale, so a request made in one language could be',
      '  served a response rendered in another. I added the locale to the key',
      '  and a regression test that covers both languages.',
      '',
      '  Nothing else in the module depends on the old key format, so no',
      '  migration is needed.',
      '',
      '  What changed',
      '',
      '  - The cache key now includes the locale, which means entries written',
      '    before this change are never read again and simply expire on their',
      '    own.',
      '  - A regression test renders the same page in English and Japanese and',
      '    checks that each response comes back in the language that was asked',
      '    for.',
      '    - The test uses a fake clock, so it does not depend on how long the',
      '      cache keeps an entry.',
      '  - The README explains the new key format.',
      '',
      '  See https://example.com/docs/guides/caching/keys-and-invalidation-stra',
      '  tegies-for-multilingual-sites for the background. You can run the',
      '  tests with npm test and the build with npm run build.',
    ];
    const restored = [
      "I've fixed the failing test. The root cause was that the cache key did not include the locale, so a request made in one language could be served a response rendered in another. I added the locale to the key and a regression test that covers both languages.",
      '',
      'Nothing else in the module depends on the old key format, so no migration is needed.',
      '',
      'What changed',
      '',
      '- The cache key now includes the locale, which means entries written before this change are never read again and simply expire on their own.',
      '- A regression test renders the same page in English and Japanese and checks that each response comes back in the language that was asked for.',
      '  - The test uses a fake clock, so it does not depend on how long the cache keeps an entry.',
      '- The README explains the new key format.',
      '',
      'See https://example.com/docs/guides/caching/keys-and-invalidation-strategies-for-multilingual-sites for the background. You can run the tests with npm test and the build with npm run build.',
    ];
    expect(reflow(pasted)).toBe(restored.join('\n'));
  });

  it('空行なしで並ぶ短い行（ファイルの一覧など）は、つながない', () => {
    const pasted = [
      '⏺ The flaky test turned out to be a real bug, not a',
      '  timing problem in the test itself. When two workers',
      '  pick up the same job within a few milliseconds of each',
      '   other, both of them pass the "is this job already',
      '  running?" check before either one has written its',
      '  lock.',
      '',
      '  Summary',
      '',
      '  Files changed:',
      '  lib/queue/worker.ts',
      '  lib/queue/lock.ts',
      '  test/queue/worker.test.ts',
      '',
      '  Details',
      '',
      '  1. The lock is now taken with a single atomic',
      '     compare-and-set, so only one worker can win.',
      '  2. A worker that loses the race logs the event at',
      '     debug level and moves on to the next job instead of',
      '      retrying.',
      '  3. The test starts 20 workers against one job and',
      '     asserts that the handler runs exactly once.',
      '  - Well-known caveat: the lock has a time-to-live of 30',
      '     seconds, so a job that runs longer than that must',
      '    renew it.',
      '    - Renewal happens every 10 seconds - see the',
      '      heartbeat option in lib/queue/worker.ts for',
      '      details.',
      '',
      '  I ran the whole suite 200 times in a loop and saw no',
      '  failures. Before the change it failed roughly once in',
      '  every 40 runs.',
    ];
    const restored = [
      'The flaky test turned out to be a real bug, not a timing problem in the test itself. When two workers pick up the same job within a few milliseconds of each other, both of them pass the "is this job already running?" check before either one has written its lock.',
      '',
      'Summary',
      '',
      'Files changed:',
      'lib/queue/worker.ts',
      'lib/queue/lock.ts',
      'test/queue/worker.test.ts',
      '',
      'Details',
      '',
      '1. The lock is now taken with a single atomic compare-and-set, so only one worker can win.',
      '2. A worker that loses the race logs the event at debug level and moves on to the next job instead of retrying.',
      '3. The test starts 20 workers against one job and asserts that the handler runs exactly once.',
      '- Well-known caveat: the lock has a time-to-live of 30 seconds, so a job that runs longer than that must renew it.',
      '  - Renewal happens every 10 seconds - see the heartbeat option in lib/queue/worker.ts for details.',
      '',
      'I ran the whole suite 200 times in a loop and saw no failures. Before the change it failed roughly once in every 40 runs.',
    ];
    expect(reflow(pasted)).toBe(restored.join('\n'));
  });
});

describe('意図した改行', () => {
  it('空行なしで並ぶ文、見出しのすぐ下の本文は、そのままにする', () => {
    const pasted = [
      '⏺ 確認しました。',
      '  問題は見つかりませんでした。',
      '  次の作業に進みます。',
      '',
      '  原因',
      '  キャッシュのキーにロケールが入っていなかったため、ある言語で作った応答が、別の言語のリクエストに返',
      '  されることがありました。',
      '',
      '  Done.',
      '  All 42 tests pass.',
      '  Nothing else needed changing.',
      '',
      '  結論: 今回の変更で直ります。',
      '  理由: ロックを取る前に在庫を読んでいたことが原因で、その順番を入れ替えたためです。',
      '  影響: 注文の処理が、1件あたり数ミリ秒だけ遅くなります。',
    ];
    const restored = [
      '確認しました。',
      '問題は見つかりませんでした。',
      '次の作業に進みます。',
      '',
      '原因',
      'キャッシュのキーにロケールが入っていなかったため、ある言語で作った応答が、別の言語のリクエストに返されることがありました。',
      '',
      'Done.',
      'All 42 tests pass.',
      'Nothing else needed changing.',
      '',
      '結論: 今回の変更で直ります。',
      '理由: ロックを取る前に在庫を読んでいたことが原因で、その順番を入れ替えたためです。',
      '影響: 注文の処理が、1件あたり数ミリ秒だけ遅くなります。',
    ];
    expect(reflow(pasted)).toBe(restored.join('\n'));
  });
});

describe('発言の頭の印', () => {
  it('⏺ は取り除く（1 行だけでも）', () => {
    expect(reflow(['⏺ 確認しました。'])).toBe('確認しました。');
  });

  it('いくつもの発言をまとめてコピーしたときは、それぞれの印を取り除く', () => {
    const pasted = [
      '⏺ テストはすべて通りました。型の検査も通っています。次に、本番と同じ応答ヘッダーを付け',
      '  たサーバーで、実際のブラウザから動きを確かめます。',
      '',
      '⏺ 確かめました。問題はありません。',
    ];
    expect(reflow(pasted)).toBe(
      'テストはすべて通りました。型の検査も通っています。次に、本番と同じ応答ヘッダーを付けたサーバーで、実際のブラウザから動きを確かめます。\n\n確かめました。問題はありません。',
    );
  });

  it('● や • は、ほかの行がどれも字下げされているときだけ、発言の頭とみなす', () => {
    const pasted = [
      '• 原因は、キャッシュのキーにロケールが入っていなかったことです。そのため、ある言語',
      '  で作った応答が、別の言語のリクエストに返されることがありました。',
      '',
      '  • キーにロケールを入れる',
      '  • 英語と日本語の両方で同じページを描き、それぞれの言語で返ることを確かめるテスト',
      '    を足す',
    ];
    expect(reflow(pasted)).toBe(
      [
        '原因は、キャッシュのキーにロケールが入っていなかったことです。そのため、ある言語で作った応答が、別の言語のリクエストに返されることがありました。',
        '',
        '• キーにロケールを入れる',
        '• 英語と日本語の両方で同じページを描き、それぞれの言語で返ることを確かめるテストを足す',
      ].join('\n'),
    );
  });

  it('ふつうの箇条書きの ● は、そのまま残す', () => {
    const list = ['● 最初の項目です', '● 二つめの項目です', '● 三つめの項目です'];
    expect(reflow(list)).toBe(list.join('\n'));
    expect(reflow(['● 項目が 1 つだけ'])).toBe('● 項目が 1 つだけ');
  });
});

describe('端末からのコピーの見分け', () => {
  it('2 行目からのすべての行が字下げされていれば、端末からのコピー', () => {
    expect(readTerminal(['  一行目', '  二行目']).mono).toBe(true);
    expect(readTerminal(['一行目', '  二行目', '', '  三行目']).mono).toBe(true);
    expect(readTerminal(['一行目', '二行目']).mono).toBe(false);
    expect(readTerminal(['  一行目', '二行目']).mono).toBe(false);
    expect(readTerminal(['  一行だけ']).mono).toBe(false);
  });

  it('共通の字下げを取り除く。1 行目を字下げなしで選んでコピーしても、同じ結果になる', () => {
    const rest = [
      '  ち、Medium-7はscript-srcの指定だけを見送り、Low-3の後半（100字を超える縦の行）',
      '  はコードを入れたものの実際には直っていません。',
    ];
    const first = 'レビューの21件のうち19件に対応し、1.20.0として本番に反映しました。残る2件のう';
    const restored =
      'レビューの21件のうち19件に対応し、1.20.0として本番に反映しました。残る2件のうち、Medium-7はscript-srcの指定だけを見送り、Low-3の後半（100字を超える縦の行）はコードを入れたものの実際には直っていません。';
    expect(reflow([first, ...rest])).toBe(restored);
    expect(reflow([`  ${first}`, ...rest])).toBe(restored);
    expect(reflow([`⏺ ${first}`, ...rest])).toBe(restored);
  });

  it('行末に詰められた空白は、ないものとして扱う', () => {
    const pasted = [
      '  この変更で、一覧のページの表示は約2.3秒から0.4秒になりました。画像の変換を、表示の      ',
      '  たびにではなく、アップロードのときに済ませるようにしたためです。                      ',
    ];
    expect(reflow(pasted)).toBe(
      'この変更で、一覧のページの表示は約2.3秒から0.4秒になりました。画像の変換を、表示のたびにではなく、アップロードのときに済ませるようにしたためです。',
    );
  });

  it('短い行しかないときは、折り返しとみなさない（画面の右端がどこか分からない）', () => {
    expect(reflow(['  確認しました。', '  問題ありません。'])).toBe('確認しました。\n問題ありません。');
    expect(reflow(['  Done.', '  All 42 tests pass.'])).toBe('Done.\nAll 42 tests pass.');
  });

  it('数字だけの行を、ページ番号として取り除かない', () => {
    const pasted = ['  テストの件数は次のとおりです。', '  265', '  すべて通っています。'];
    expect(reflow(pasted)).toBe('テストの件数は次のとおりです。\n265\nすべて通っています。');
  });

  it('字下げされたコードは、行ごとに残し、字下げも残す', () => {
    const pasted = [
      '  次のように書き換えます。',
      '',
      '    function key(locale: string, path: string) {',
      '      return locale + path;',
      '    }',
      '',
      '  呼び出す側は変えなくてかまいません。',
    ];
    expect(reflow(pasted)).toBe(
      [
        '次のように書き換えます。',
        '',
        '  function key(locale: string, path: string) {',
        '    return locale + path;',
        '  }',
        '',
        '呼び出す側は変えなくてかまいません。',
      ].join('\n'),
    );
  });

  it('行をつながない設定では、折り返しの改行も残す', () => {
    const pasted = [
      '  この変更で、一覧のページの表示は約2.3秒から0.4秒になりました。画像の変換を、表示の',
      '  たびにではなく、アップロードのときに済ませるようにしたためです。',
    ];
    expect(reflow(pasted, { ...defaultOptions, joinLines: false })).toBe(pasted.map((row) => row.trim()).join('\n'));
  });
});

describe('そのまま残す行', () => {
  it('``` で囲んだコードは、長い行でもつながない（端末からのコピーでなくても）', () => {
    const pasted = [
      '次のコマンドを実行してください。これは紙面の都合で折り返された文章で、',
      '行の終わりは意図した改行ではありません。',
      '```',
      'npm ci && npm run build && npm test -- --run tests/cache.test.ts --reporter verbose',
      '  npm run preview',
      '```',
      '以上です。',
    ];
    expect(reflow(pasted)).toBe(
      [
        '次のコマンドを実行してください。これは紙面の都合で折り返された文章で、行の終わりは意図した改行ではありません。',
        '```',
        'npm ci && npm run build && npm test -- --run tests/cache.test.ts --reporter verbose',
        '  npm run preview',
        '```',
        '以上です。',
      ].join('\n'),
    );
  });

  it('閉じていない ``` は、囲みとして扱わない', () => {
    expect([...preformattedRows(['```', 'a', '```', 'b', '```', 'c'])]).toEqual([]);
    expect([...preformattedRows(['```sh', 'a', '', 'b', '```', 'c'])]).toEqual([0, 1, 3, 4]);
  });

  it('罫線の枠と、| で区切った表は、行ごとに残す', () => {
    const box = ['┌──────┬──────┐', '│ 項目 │ 結果 │', '└──────┴──────┘'];
    expect(reflow(box)).toBe(box.join('\n'));
    const pipes = ['| 項目   | 結果 |', '| ------ | ---- |', '| テスト | 成功 |'];
    expect(reflow(pipes)).toBe(pipes.join('\n'));
  });
});

describe('端末での桁数', () => {
  it('全角は 2 桁、半角は 1 桁', () => {
    expect(columns('abc')).toBe(3);
    expect(columns('和文')).toBe(4);
    expect(columns('（ア）ＡＢ')).toBe(10);
    expect(columns('ｶﾅ')).toBe(2);
    expect(columns('⏺ ─│')).toBe(4);
    expect(columns('𠮷')).toBe(2);
  });

  it('結合文字と字形の選択は、桁を取らない', () => {
    expect(charColumns('\u0301')).toBe(0);
    expect(columns('e\u0301')).toBe(1);
    expect(columns('✅')).toBe(2);
    expect(columns('\u200b')).toBe(0);
  });
});

describe('端末からコピーしたコード', () => {
  /** 共通の字下げ（2 桁）を付けて貼り付け、字下げを除いたものがそのまま出ることを確かめる */
  const kept = (rows: string[]) =>
    expect(reflow(rows.map((row) => (row === '' ? '' : `  ${row}`)))).toBe(rows.join('\n'));

  it('字下げの深さを、1 行目がいちばん浅くても、そのまま残す', () => {
    kept([
      'def resize(photo, widths=(320, 960)):',
      '    """Create resized copies of a photo."""',
      '    for width in widths:',
      '        if photo.width <= width:   # already small enough',
      '            continue',
      '        save(photo.scaled(width))  # keeps the aspect ratio',
      '',
      '    return photo',
    ]);
  });

  it('入れ子の設定（- で始まる行を含む）', () => {
    kept([
      'jobs:',
      '  check:',
      '    runs-on: ubuntu-latest',
      '    steps:',
      '      - uses: actions/checkout@v4',
      '      - run: npm ci',
    ]);
  });

  it('右端の近くまで届く行が続いても、; { } で終わる行の多いまとまりは、つながない', () => {
    kept([
      "import { createOrder, cancelOrder, listOrders } from '../services/order-service';",
      "import { InsufficientStockError, OrderNotFoundError } from '../services/errors';",
      "import { requireUser, requireAdmin, rateLimit } from '../middleware/authentication';",
    ]);
  });

  it('差分：行頭の 1 桁の空白と、記号のあとの空白を残す', () => {
    kept([
      '@@ -12,7 +12,7 @@',
      ' export function cacheKey(locale: string, path: string) {',
      '-  return path;',
      "+  return locale + ':' + path;",
      ' }',
    ]);
  });

  it('行末の \\ で続くコマンド', () => {
    kept(['docker run --rm \\', '  --name preview \\', '  -p 4173:4173 \\', '  node:22 npx serve dist']);
  });

  it('; を含む文章は、コードとみなさずにつなぐ', () => {
    const pasted = [
      '  The lock is taken with a single compare-and-set; only one worker can win the race;',
      '  the others log the event and move on. A worker that holds the lock renews it every',
      '  ten seconds, so a job that runs longer than the time-to-live keeps it.',
    ];
    expect(reflow(pasted)).toBe(pasted.map((row) => row.trim()).join(' '));
  });

  it('文章とコードが空行で分かれていれば、文章はつなぎ、コードは残す', () => {
    const pasted = [
      '⏺ キーを作る関数を、次のように書き換えます。ロケールを先頭に付けるだけなので、呼び出す',
      '  側は変えなくてかまいません。',
      '',
      '  export function cacheKey(locale: string, path: string): string {',
      "    const normalized = path.replace(/\\/+$/, '');",
      "    return locale + ':' + normalized;",
      '  }',
    ];
    expect(reflow(pasted)).toBe(
      [
        'キーを作る関数を、次のように書き換えます。ロケールを先頭に付けるだけなので、呼び出す側は変えなくてかまいません。',
        '',
        'export function cacheKey(locale: string, path: string): string {',
        "  const normalized = path.replace(/\\/+$/, '');",
        "  return locale + ':' + normalized;",
        '}',
      ].join('\n'),
    );
  });
});

/**
 * 公開されている不具合の報告に貼られていた、実際に Claude Code からコピーされた文章と同じ形
 * （文面は書き換えてある）。項目の続きの行は、字下げされずに、印と同じ位置から始まる。
 * 画面の右端まで空白で埋まった行があり、ちょうど右端で折り返した行の次は、空白が 1 つ多い。
 */
describe('実際にコピーされた形', () => {
  it('項目の続きの行が、印と同じ位置から始まっていても、その項目につなぐ', () => {
    const pasted = [
      '  1. Open the project in a terminal about sixty columns',
      '   wide',
      '  2. Ask for a short summary of the changes made to the   ',
      '  parser this week                                        ',
      '  3. Wait for the answer                                ',
      '  4. Select the answer and copy it                      ',
      '  5. Paste it into a note (or an email, or a chat)      ',
      '  6. Result: a line break appears at every wrap point, ',
      '  breaking each sentence into pieces  ',
    ];
    expect(reflow(pasted)).toBe(
      [
        '1. Open the project in a terminal about sixty columns wide',
        '2. Ask for a short summary of the changes made to the parser this week',
        '3. Wait for the answer',
        '4. Select the answer and copy it',
        '5. Paste it into a note (or an email, or a chat)',
        '6. Result: a line break appears at every wrap point, breaking each sentence into pieces',
      ].join('\n'),
    );
  });

  it('記号の項目でも同じ。短い項目は、次の行とつながない', () => {
    const pasted = [
      '  ## Environment',
      '',
      '  - OS: Windows 11',
      '  - Terminals: the default terminal and the one built into the editor',
      '  - Tested: setting the width by hand before starting has no effect, the',
      '  tool reads the real width of the window and ignores the variable',
      '',
      '  Closing line after the list.',
    ];
    expect(reflow(pasted)).toBe(
      [
        '## Environment',
        '',
        '- OS: Windows 11',
        '- Terminals: the default terminal and the one built into the editor',
        '- Tested: setting the width by hand before starting has no effect, the tool reads the real width of the window and ignores the variable',
        '',
        'Closing line after the list.',
      ].join('\n'),
    );
  });

  it('1 行目の字下げが選択から外れ、行末に空白が残っている段落', () => {
    const pasted = [
      'When the tool prints plain text (for example a paragraph',
      '   for the user to paste into an email or a document),   ',
      '  copying it from the terminal inserts a line break at    ',
      '  every wrap. A single paragraph becomes many lines with ',
      '  breaks at arbitrary points.',
      '',
      '  The workaround is to write the text to a file and copy  ',
      '  it from there instead.  ',
    ];
    expect(reflow(pasted)).toBe(
      [
        'When the tool prints plain text (for example a paragraph for the user to paste into an email or a document), copying it from the terminal inserts a line break at every wrap. A single paragraph becomes many lines with breaks at arbitrary points.',
        '',
        'The workaround is to write the text to a file and copy it from there instead.',
      ].join('\n'),
    );
  });

  it('途中で折り返された長いコマンド', () => {
    const pasted = [
      'echo "this is a long command that should wrap around the terminal window to see whether',
      '  copying and pasting works correctly with the new clipboard settings enabled"',
    ];
    expect(reflow(pasted)).toBe(
      'echo "this is a long command that should wrap around the terminal window to see whether copying and pasting works correctly with the new clipboard settings enabled"',
    );
  });
});

describe('幅の狭い画面（40 桁に満たない）', () => {
  // 39 桁の画面。全角の字は 2 桁なので、1 桁余って折り返す行がある
  const pasted = [
    '● 変更を三つとも公開し、公開先で結果を',
    '  確かめました。これで、公開を待ってい',
    '  るものは、もうどこにも残っていません',
    '  。',
    '',
    '  確かめたこと',
    '',
    '  - 残したページ:',
    '    すべて開けます。top.html',
    '    だけ、試しの1回目に一時的なエラー(5',
    '    03)が返り、続けて試すと正常でした。',
    '  - 設定: 消した old.html',
    '    の行が外れています。',
  ];

  it('句点だけの行は前の行に付け、数字の途中で折り返したところは、空白を入れずにつなぐ', () => {
    expect(reflow(pasted)).toBe(
      [
        '変更を三つとも公開し、公開先で結果を確かめました。これで、公開を待っているものは、もうどこにも残っていません。',
        '',
        '確かめたこと',
        '',
        '- 残したページ: すべて開けます。top.htmlだけ、試しの1回目に一時的なエラー(503)が返り、続けて試すと正常でした。',
        '- 設定: 消した old.htmlの行が外れています。',
      ].join('\n'),
    );
  });

  it('同じ長さの短い行が並んでいるだけでは、折り返しとみなさない', () => {
    // 句点で終わる文が、行ごとに並んでいる（かな・漢字のあいだで次の行へ続いているところがない）
    const verse = [
      '  今日は朝から雨が降っていました。',
      '  明日は晴れると予報で聞きました。',
      '  週末は友人と出かける予定でした。',
    ];
    expect(reflow(verse)).toBe(verse.map((row) => row.trim()).join('\n'));
  });
});

describe('``` で囲んだコードは、1 字も変えない', () => {
  const same = (rows: string[]) => expect(reflow(rows)).toBe(rows.join('\n'));

  it('中に罫線の表があっても、Markdown の表に書き直さない', () => {
    same(['Before', '', '```', '┌───┬───┐', '│ a │ b │', '├───┼───┤', '│ 1 │ 2 │', '└───┴───┘', '```', '', 'After']);
    // 囲みの外の表は、これまでどおり書き直す
    expect(
      reflow([
        '```',
        '┌───┐',
        '│ a │',
        '└───┘',
        '```',
        '',
        '┌───┬───┐',
        '│ a │ b │',
        '├───┼───┤',
        '│ 1 │ 2 │',
        '└───┴───┘',
      ]),
    ).toBe(['```', '┌───┐', '│ a │', '└───┘', '```', '', '| a | b |', '| --- | --- |', '| 1 | 2 |'].join('\n'));
  });

  it('続けて入っている空行は、その数のまま残す（空行を残さない設定でも）', () => {
    const rows = ['```', 'a = 1', '', '', 'b = 2', '', 'c = 3', '```'];
    same(rows);
    expect(reflow(rows, { ...defaultOptions, keepBlankLines: false })).toBe(rows.join('\n'));
    // 囲みの外の空行は、これまでどおり 1 行にまとめる
    expect(reflow(['```', 'a', '```', '', '', '', 'After.'])).toBe('```\na\n```\n\nAfter.');
  });

  it('発言の頭の印と同じ字、字下げ、字のあいだの空白、タブも残す', () => {
    same(['```', '⏺ x', '  y', '✦ z', '```']);
    same(['```', '日本 語 の 文 字 の あ い だ の 空 白', '\tindented\twith tabs', '12', '```']);
  });

  it('端末からコピーしたものは、画面の余白だけを取り除く', () => {
    const pasted = ['⏺ 次のように直します。', '', '  ```', '  if (a) {', '', '', '    b();', '  }', '  ```'];
    expect(reflow(pasted)).toBe(
      ['次のように直します。', '', '```', 'if (a) {', '', '', '  b();', '}', '```'].join('\n'),
    );
  });
});

describe('囲まれていないコード', () => {
  const same = (rows: string[]) => expect(reflow(rows)).toBe(rows.join('\n'));

  it('1 行目だけが字下げされていないコードを、端末からのコピーと取り違えない（字下げを残す）', () => {
    same(['def hello():', '    print("ok")', '    return 1']);
    same(['class A:', '    def f(self):', '        return 1', '', '', '    def g(self):', '        return 2']);
    same(['const options = {', '  a: 1,', '  b: 2,']);
  });

  it('字下げされたブロックのあるところは、行をつながず、字下げも残す', () => {
    same(['function f() {', '  return 1;', '}']);
    same(['if x:', '    a()', 'else:', '    b()']);
    same(['for i in range(3):', '    print(i)', 'print("done")']);
    // 数字だけの行も、ページ番号として取り除かない
    same(['{', '  "a": 1,', '  "b": [', '    1,', '    2', '  ]', '}']);
  });

  it('文章にもある形（if so: など）は、次の行が 4 桁以上深いときだけ、コードとみなす', () => {
    same(['if x > 0:', '    return x', 'return 0']);
    same(['while True:', '    step()']);
    // 端末からコピーした文章（1 行目を字下げなしで選んだもの）は、これまでどおり整える
    expect(reflow(['if so:', '  the next step is to rebuild the index.'])).toBe(
      'if so:\nthe next step is to rebuild the index.',
    );
    expect(reflow(['for example:', '  the next step is to rebuild the index.'])).toBe(
      'for example:\nthe next step is to rebuild the index.',
    );
  });

  it('どの行も ; { } で終わっているところは、行をつながない', () => {
    same(['const a = 1;', 'const b = 2;']);
  });

  it('文章は、これまでどおり整える', () => {
    // コロンで終わる行のあとに箇条書きが続くのは、文章
    expect(reflow(['Here is what I changed:', '  - fixed the cache key', '  - added a test'])).toBe(
      'Here is what I changed:\n- fixed the cache key\n- added a test',
    );
    // セミコロンで終わる行があっても、ほかの行があれば文章
    expect(
      reflow([
        '(a) the party shall do X and',
        'something else;',
        '(b) the party shall do Y;',
        '(c) the party shall do Z.',
      ]),
    ).toBe('(a) the party shall do X and something else;\n(b) the party shall do Y;\n(c) the party shall do Z.');
  });
});

describe('発言の頭の印 ✦', () => {
  it('続きの行が字下げされているときだけ、取り除く', () => {
    const pasted = [
      '✦ I fixed the failing test. The root cause was that the cache key did',
      '  not include the locale.',
      '',
      '✦ Done.',
    ];
    expect(reflow(pasted)).toBe(
      'I fixed the failing test. The root cause was that the cache key did not include the locale.\n\nDone.',
    );
  });

  it('それだけでは端末からのコピーと分からないときは、残す', () => {
    expect(reflow(['✦ Important'])).toBe('✦ Important');
    expect(reflow(['✦ One', '✦ Two'])).toBe('✦ One\n✦ Two');
  });
});

describe('タブで区切った表', () => {
  it('タブの数が同じ行が続くところは、行をつながず、タブも残す', () => {
    expect(reflow(['a\tb', 'c\td'])).toBe('a\tb\nc\td');
    expect(reflow(['Name\tQty\tNote', 'Pen\t2\t', 'Ink\t10\tblack'])).toBe('Name\tQty\tNote\nPen\t2\t\nInk\t10\tblack');
  });

  it('タブのある行が 1 行だけのときは、ふつうの行として扱う', () => {
    expect(preformattedRows(['a\tb', 'plain']).size).toBe(0);
    expect(preformattedRows(['a\tb', 'c\td\te']).size).toBe(0);
    // 行頭のタブ（段落の字下げ）は、区切りに数えない
    expect(preformattedRows(['\tFirst paragraph.', '\tSecond paragraph.']).size).toBe(0);
  });
});
