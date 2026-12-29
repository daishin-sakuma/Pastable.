/** 入力（ページごとの文字列片、または貼り付けたテキスト）から、コピーしやすい文章を作る。 */
import { stripHeaderFooter } from './headerFooter';
import { layoutPage } from './layout';
import { reflowLines } from './reflow';
import { linesFromText } from './textMode';
import type { Options, PageInput, ReflowResult, SourceKind } from './types';

export * from './types';

/** PDF や OCR から得たページを文章にする。 */
export function reflowPages(pages: PageInput[], options: Options, source: SourceKind): ReflowResult {
  let pageLines = pages.map((p, i) => ({ height: p.height, lines: layoutPage(p, i) }));
  let removed = 0;
  if (options.stripHeaderFooter) {
    const stripped = stripHeaderFooter(pageLines);
    pageLines = stripped.pages;
    removed = stripped.removed;
  }
  const result = reflowLines(
    pageLines.flatMap((p) => p.lines),
    options,
    source,
  );
  result.stats.removed = removed;
  return result;
}

/** 貼り付けたテキストを文章にする。 */
export function reflowText(raw: string, options: Options): ReflowResult {
  const { lines, removed } = linesFromText(raw, options);
  const result = reflowLines(lines, options, 'text');
  result.stats.removed = removed;
  return result;
}
