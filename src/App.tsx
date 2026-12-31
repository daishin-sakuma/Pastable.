import {
  ArrowDownTrayIcon,
  ArrowUpTrayIcon,
  CheckIcon,
  ClipboardDocumentIcon,
  SparklesIcon,
  TrashIcon,
} from '@heroicons/react/16/solid';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { About } from '@/components/about';
import { ConsentBanner } from '@/components/consent-banner';
import { FileItem } from '@/components/file-item';
import { FileList } from '@/components/file-list';
import { Logo } from '@/components/logo';
import { Wordmark } from '@/components/wordmark';
import { SettingsMenu } from '@/components/settings-menu';
import { ThemeProvider } from '@/components/theme-provider';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Textarea } from '@/components/ui/textarea';
import { track } from './analytics';
import { defaultOptions, reflowPages, reflowText } from './core';
import type { Options, ReflowStats } from './core';
import { I18nProvider, useI18n } from './i18n';
import type { Lang } from './i18n';
import { isSupported, kindOf, progressOf, shareOf } from './process';
import type { LoadStatus } from './process';
import { TOOL_ID } from './urls';
import { useFiles } from './use-files';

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

const OPTIONS_KEY = 'pastable:options';

function loadOptions(): Options {
  try {
    const saved = JSON.parse(localStorage.getItem(OPTIONS_KEY) ?? 'null');
    return saved ? { ...defaultOptions, ...saved } : defaultOptions;
  } catch {
    return defaultOptions;
  }
}

/** いまの工程の名前。読み込み・認識用データの準備・文字認識（PDF ではページごと）で分ける。 */
function phaseOf(status: LoadStatus | undefined): string {
  if (!status) return 'waiting';
  if (status.kind === 'reading') return 'reading';
  return status.preparing ? 'preparing' : 'ocr';
}

const paneClass = 'flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border bg-card text-card-foreground';
const textClass =
  'min-h-64 flex-1 field-sizing-fixed resize-none rounded-none border-0 bg-transparent px-4 py-3 text-[15px] leading-7 focus-visible:ring-2 focus-visible:ring-inset md:text-[15px] dark:bg-transparent';

function Pastable() {
  const { t } = useI18n();
  const [raw, setRaw] = useState('');
  const { entries, statuses, activeId, add, remove, move, clear: clearFiles } = useFiles();
  const [options, setOptions] = useState<Options>(loadOptions);
  const [dragging, setDragging] = useState(false);
  const [edited, setEdited] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const outputRef = useRef<HTMLTextAreaElement>(null);
  const dragDepth = useRef(0);
  const id = useId();

  useEffect(() => {
    try {
      localStorage.setItem(OPTIONS_KEY, JSON.stringify(options));
    } catch {
      // 保存できなくても動作には影響しない
    }
  }, [options]);

  const result = useMemo(() => {
    const stats: ReflowStats = { lines: 0, paragraphs: 0, joined: 0, removed: 0 };
    const texts: string[] = [];
    const append = (r: { text: string; stats: ReflowStats }) => {
      if (r.text) texts.push(r.text);
      stats.lines += r.stats.lines;
      stats.paragraphs += r.stats.paragraphs;
      stats.joined += r.stats.joined;
      stats.removed += r.stats.removed;
    };
    if (entries.length) {
      // 読み込みが済んだものから、一覧の順に出す
      for (const { loaded: f } of entries) {
        if (f) append(f.kind === 'text' ? reflowText(f.text ?? '', options) : reflowPages(f.pages, options, 'pdf'));
      }
    } else if (raw.trim()) {
      append(reflowText(raw, options));
    }
    return { text: texts.join('\n\n'), stats };
  }, [entries, raw, options]);

  // 入力や設定が変わったら、手で直した内容は捨てて作り直す
  useEffect(() => setEdited(null), [result]);

  const output = edited ?? result.text;

  const addFiles = useCallback(
    (list: File[], method: 'drop' | 'picker' | 'paste') => {
      // ファイルを読むときは、貼り付けてあった文章と入れ替える
      if (add(list)) setRaw('');
      // 数えるのは、追加のしかたと、種類ごとの数だけ（ファイル名や中身は送らない）
      const count = (kind: string) => list.filter((file) => isSupported(file) && kindOf(file) === kind).length;
      track('add_files', {
        method,
        file_count: list.length,
        pdf_count: count('pdf'),
        image_count: count('image'),
        text_count: count('text'),
        unsupported_count: list.filter((file) => !isSupported(file)).length,
      });
    },
    [add],
  );

  // どこに貼り付けても受け取る：ファイルや画像ならそれを読み込み、テキストなら入力欄へ
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const data = e.clipboardData;
      if (!data) return;
      const pastedFiles = Array.from(data.files);
      if (pastedFiles.length) {
        e.preventDefault();
        addFiles(pastedFiles, 'paste');
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')) return;
      const text = data.getData('text/plain');
      if (text) {
        e.preventDefault();
        clearFiles();
        setRaw(text);
        track('paste_text');
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [addFiles, clearFiles]);

  const clear = () => {
    clearFiles();
    setRaw('');
  };

  const copy = async () => {
    if (!output) return;
    try {
      await navigator.clipboard.writeText(output);
    } catch {
      outputRef.current?.select();
      document.execCommand('copy');
    }
    track('copy_output', { source: entries.length ? 'files' : 'text', edited: edited !== null });
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const chars = Array.from(output.replace(/\s/g, '')).length;
  const peak = useRef<{ id: number | null; share: number }>({ id: null, share: 0 });
  const hasInput = entries.length > 0 || raw !== '';
  // 全体の進み：済んだファイルの数に、いま読み込んでいるファイルの進んだぶんを足す。読めなかったものも、済んだものに数える
  const finished = entries.filter((entry) => entry.loaded || entry.error).length;
  // 同じファイルの中では、進みを後戻りさせない（認識をやり直す紙面があるため）
  const share = activeId === null ? 0 : shareOf(statuses[activeId]);
  if (peak.current.id !== activeId) peak.current = { id: activeId, share: 0 };
  peak.current.share = Math.max(peak.current.share, share);
  const overall =
    entries.length > 1 && finished < entries.length ? (finished + peak.current.share) / entries.length : null;

  return (
    <div
      className="mx-auto w-full max-w-6xl px-4 sm:px-6"
      onDragEnter={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        dragDepth.current++;
        setDragging(true);
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault();
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragging(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        addFiles(Array.from(e.dataTransfer.files), 'drop');
      }}
    >
      {/* 最初の画面は、道具だけで埋める。説明は、その下へスクロールすると出てくる。
          道具が画面にちょうど収まる幅（md 以上）では、スクロールをこの画面の上端に吸い付かせる（index.css の html の指定と組になっている） */}
      <div
        id={TOOL_ID}
        tabIndex={-1}
        className="flex min-h-svh flex-col gap-4 py-5 outline-none md:h-svh md:snap-start"
      >
        <header className="flex items-start justify-between gap-4">
          {/* ページの題は、名前と、何をするものかの 1 文を合わせたもの（名前だけでは、何のページかが伝わらない） */}
          <h1 className="flex flex-col gap-0.5">
            {/* 名前は、元の図柄と同じ組みのワードマークで出す。文字サイズ 25px で、大文字の高さが約 12.6px。
                ワードマークの箱は大文字の高さにぴったり合わせてあるので、アイコン（21px）と上下の中心がそのままそろう */}
            <span className="flex h-7 items-center gap-2">
              <Logo className="size-[21px]" />
              <Wordmark className="text-[25px]" />
            </span>{' '}
            <span className="text-sm font-normal text-muted-foreground">{t.tagline}</span>
          </h1>
          <div className="flex shrink-0 items-center gap-1">
            <SettingsMenu options={options} onChange={setOptions} />
          </div>
        </header>

        {/* 2 列のときは、枠の高さを画面に収め、長い文章や広げた画像はそれぞれの枠の中で動かして見る */}
        <main className="grid min-h-[26rem] flex-1 grid-cols-1 gap-4 md:grid-cols-2 md:grid-rows-[minmax(0,1fr)]">
          <section className={`${paneClass} relative`} aria-labelledby={`${id}-input`}>
            {/* ファイルはページのどこに落としても受け取るが、受け取る場所として示すのは「入力」の枠だけ */}
            {dragging && (
              <div
                className="pointer-events-none absolute inset-0 z-10 bg-card p-2"
                aria-hidden="true"
                data-testid="drop-overlay"
              >
                <div className="flex size-full flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-foreground/40 bg-muted/60 text-sm font-medium">
                  <ArrowDownTrayIcon className="size-6" />
                  {t.dropOverlay}
                </div>
              </div>
            )}
            <div className="relative flex min-h-12 items-center justify-between gap-2 border-b py-2 pr-2 pl-4">
              <div className="flex items-baseline gap-2.5">
                <h2 id={`${id}-input`} className="text-sm font-medium">
                  {t.original}
                </h2>
                {/* ファイルが 2 つ以上あるとき：済んだ数と、全体の進みを出す（バーは、見出しの下の線に重ねる） */}
                {overall !== null && (
                  <span className="text-xs text-muted-foreground tabular-nums" aria-hidden="true">
                    {finished} / {entries.length}
                  </span>
                )}
              </div>
              {overall !== null && (
                <Progress
                  className="absolute inset-x-0 -bottom-px h-0.5 rounded-none bg-transparent"
                  value={overall * 100}
                  aria-label={t.overall(finished, entries.length)}
                />
              )}
              <div className="flex flex-wrap justify-end gap-1">
                {!hasInput && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setRaw(SAMPLE);
                      track('use_sample');
                    }}
                  >
                    <SparklesIcon data-icon="inline-start" />
                    {t.sample}
                  </Button>
                )}
                {hasInput && (
                  <Button variant="ghost" size="sm" onClick={clear}>
                    <TrashIcon data-icon="inline-start" />
                    {t.clear}
                  </Button>
                )}
                <Button variant="outline" size="sm" onClick={() => fileInput.current?.click()}>
                  <ArrowUpTrayIcon data-icon="inline-start" />
                  {t.choose}
                </Button>
                <input
                  ref={fileInput}
                  type="file"
                  hidden
                  multiple
                  accept=".pdf,.txt,.md,image/*,application/pdf,text/plain"
                  onChange={(e) => {
                    const list = Array.from(e.target.files ?? []);
                    e.target.value = '';
                    if (list.length) addFiles(list, 'picker');
                  }}
                />
              </div>
            </div>

            {entries.length > 0 ? (
              <div className="flex flex-1 flex-col gap-3 overflow-auto p-3">
                <FileList
                  items={entries}
                  onMove={move}
                  render={(entry, row) => (
                    <FileItem
                      key={entry.id}
                      name={entry.name}
                      kind={entry.kind}
                      preview={entry.preview}
                      info={entry.loaded && t.fileInfo(entry.loaded)}
                      // 読み込んでいるのは 1 つだけ。残りは順番待ち
                      error={entry.error && t.fileError(entry.error)}
                      progress={
                        entry.loaded || entry.error
                          ? undefined
                          : {
                              text: t.progress(statuses[entry.id] ?? null),
                              active: entry.id === activeId,
                              value: progressOf(statuses[entry.id]),
                              phase: phaseOf(statuses[entry.id]),
                            }
                      }
                      sortable={row}
                      onRemove={() => remove(entry.id)}
                    />
                  )}
                />
                <p className="px-1 text-xs text-muted-foreground">{t.moreFiles}</p>
              </div>
            ) : (
              <Textarea
                className={textClass}
                value={raw}
                onChange={(e) => setRaw(e.target.value)}
                onPaste={(e) => {
                  if (e.clipboardData.getData('text/plain')) track('paste_text');
                }}
                spellCheck={false}
                aria-label={t.originalLabel}
                placeholder={t.inputPlaceholder}
              />
            )}
          </section>

          <section className={paneClass} aria-labelledby={`${id}-output`}>
            <div className="flex min-h-12 items-center justify-between gap-2 border-b py-2 pr-2 pl-4">
              <h2 id={`${id}-output`} className="text-sm font-medium">
                {t.cleaned}
              </h2>
              <div className="flex min-w-0 items-center gap-2.5">
                {/* コピーできたことは、ボタンの左に言葉で出す。ボタンの外に出すので、ボタンの幅は変わらない */}
                <span role="status" className="truncate text-xs font-medium">
                  {copied && <span className="animate-in duration-200 fade-in slide-in-from-right-1">{t.copied}</span>}
                </span>
                {/* ボタンの文字は変えず、アイコンだけをチェックに入れ替える */}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={copy}
                  disabled={!output}
                  data-copied={copied || undefined}
                  className="data-copied:border-foreground/40 dark:data-copied:border-foreground/40"
                >
                  <span
                    className="grid size-3.5 place-items-center *:col-start-1 *:row-start-1"
                    data-icon="inline-start"
                    aria-hidden="true"
                  >
                    <ClipboardDocumentIcon
                      className={`transition-[opacity,scale] duration-200 ${copied ? 'scale-50 opacity-0' : ''}`}
                    />
                    <CheckIcon
                      className={`transition-[opacity,scale] duration-200 ${copied ? '' : 'scale-50 opacity-0'}`}
                    />
                  </span>
                  {t.copy}
                </Button>
              </div>
            </div>
            <Textarea
              ref={outputRef}
              className={textClass}
              value={output}
              onChange={(e) => setEdited(e.target.value)}
              spellCheck={false}
              aria-label={t.cleanedLabel}
              placeholder={t.outputPlaceholder}
            />
            <p className="min-h-9 border-t px-4 py-2 text-xs text-muted-foreground tabular-nums" aria-live="polite">
              {output && t.stats({ ...result.stats, chars })}
            </p>
          </section>
        </main>
      </div>
      <About />
      <ConsentBanner />
    </div>
  );
}

/** lang は、ビルドのときに言語ごとの HTML を書き出すために渡す。画面では、アドレスや前の選択から決まる。 */
export default function App({ lang }: { lang?: Lang }) {
  return (
    <I18nProvider initial={lang}>
      <ThemeProvider>
        <Pastable />
      </ThemeProvider>
    </I18nProvider>
  );
}
