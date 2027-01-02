import {
  ArrowDownTrayIcon,
  ArrowUpTrayIcon,
  CheckIcon,
  ClipboardDocumentIcon,
  SparklesIcon,
  TrashIcon,
} from '@heroicons/react/16/solid';
import { useCallback, useDeferredValue, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { flushSync } from 'react-dom';
import { About } from '@/components/about';
import { ConsentBanner } from '@/components/consent-banner';
import { FileItem } from '@/components/file-item';
import { FileList } from '@/components/file-list';
import { Logo } from '@/components/logo';
import { MarkdownPreview } from '@/components/markdown-preview';
import { Wordmark } from '@/components/wordmark';
import { SettingsMenu } from '@/components/settings-menu';
import { ThemeProvider } from '@/components/theme-provider';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { track } from './analytics';
import { defaultOptions, readOptions, reflowPages, reflowText } from './core';
import type { Options, ReflowResult, ReflowStats } from './core';
import { I18nProvider, useI18n } from './i18n';
import type { Lang } from './i18n';
import { isSupported, kindOf, progressOf, shareOf } from './process';
import type { LoadedFile, LoadStatus } from './process';
import { samples } from './samples';
import { TOOL_ID } from './urls';
import type { Topic } from './urls';
import { useFiles } from './use-files';

const OPTIONS_KEY = 'pastable:options';
/** 出力のプレビューを入れたままにしているかを、覚えておく場所。 */
const PREVIEW_KEY = 'pastable:preview';

function loadOptions(): Options {
  try {
    return readOptions(JSON.parse(localStorage.getItem(OPTIONS_KEY) ?? 'null'));
  } catch {
    return defaultOptions;
  }
}

/**
 * ファイルごとの、整えた結果。同じ設定のあいだは使い回す。
 * ファイルが 1 つ済むたび、並べ替えるたびに、済んでいるファイルをすべて整え直さずに済む。
 */
const reflowed = new WeakMap<LoadedFile, { options: Options; result: ReflowResult }>();

function reflowFile(file: LoadedFile, options: Options): ReflowResult {
  let entry = reflowed.get(file);
  if (entry?.options !== options) {
    const result =
      file.kind === 'text'
        ? reflowText(file.text ?? '', options)
        : reflowPages(file.pages, options, file.kind === 'image' ? 'ocr' : 'pdf');
    reflowed.set(file, (entry = { options, result }));
  }
  return entry.result;
}

/** 値が変わらなくなってから ms ミリ秒たったときの値。変わり続けているあいだは、前の値のまま。 */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/** いまの工程の名前。読み込み・認識用データの準備・文字認識（PDF ではページごと）で分ける。 */
function phaseOf(status: LoadStatus | undefined): string {
  if (!status) return 'waiting';
  if (status.kind === 'reading') return 'reading';
  return status.preparing ? 'preparing' : 'ocr';
}

/** これより長い文章（字数）は、入力のたびにすぐには整形し直さない */
const LONG_TEXT = 20000;

const paneClass = 'flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border bg-card text-card-foreground';
const textClass =
  'min-h-64 flex-1 field-sizing-fixed resize-none rounded-none border-0 bg-transparent px-4 py-3 text-[15px] leading-7 focus-visible:ring-2 focus-visible:ring-inset md:text-[15px] dark:bg-transparent';

function Pastable() {
  const { t, topic } = useI18n();
  const [raw, setRaw] = useState('');
  const { entries, statuses, activeId, add, remove, move, clear: clearFiles } = useFiles();
  const [options, setOptions] = useState<Options>(loadOptions);
  const [dragging, setDragging] = useState(false);
  const [edited, setEdited] = useState<string | null>(null);
  /** 出力を、Markdown として組んだ見た目で出すか。見るためだけの切り替えで、コピーされる文章は変わらない */
  const [preview, setPreview] = useState(false);
  // 前に入れたままにしていたら、入れた状態から始める。
  // はじめの描画は切にしておき、画面に出る前に合わせる（ビルドのときに書き出した HTML は切のときのものなので、それを引き継ぐときに食い違わないように）
  useLayoutEffect(() => {
    try {
      if (localStorage.getItem(PREVIEW_KEY) === 'on') setPreview(true);
    } catch {
      // 読めなければ、切のまま
    }
  }, []);
  /** プレビューのあいだに直そうとしたときの、「直せない」という案内を出しているか */
  const [readOnlyHint, setReadOnlyHint] = useState(false);
  /** プレビューのスイッチにマウスを乗せているか、キーボードで選んでいるか（何をするスイッチかの説明を出す） */
  const [previewHelp, setPreviewHelp] = useState(false);
  const hintTimer = useRef(0);
  const helpTimer = useRef(0);
  /** いま乗せているあいだに、もう説明を出そうとしたか（押して閉じたあと、乗せたままでまた出さないため） */
  const helpOffered = useRef(false);
  /**
   * スイッチの行にマウスを乗せたとき。少し待ってから説明を出す（通り過ぎただけでは出さない）。
   * 吹き出しはスイッチに付けてあるが（矢印がスイッチを指すように）、乗せて反応する範囲は、名前も含めた行の全体にする。
   */
  const offerPreviewHelp = (e: PointerEvent<HTMLLabelElement>) => {
    if (e.pointerType === 'touch' || helpOffered.current) return;
    helpOffered.current = true;
    helpTimer.current = window.setTimeout(() => setPreviewHelp(true), 400);
  };
  const withdrawPreviewHelp = () => {
    helpOffered.current = false;
    window.clearTimeout(helpTimer.current);
    setPreviewHelp(false);
  };
  const hintReadOnly = () => {
    setReadOnlyHint(true);
    // 続けて打ったときは、最後に打ったときから数え直す
    window.clearTimeout(hintTimer.current);
    hintTimer.current = window.setTimeout(() => setReadOnlyHint(false), 4000);
  };
  /**
   * プレビューの上で、字を打とうとした・消そうとしたとき。直せないと知らせ、そのキーのブラウザ側の動きは止める。
   * 止めないと、消すキーで前のページへ戻るブラウザがあり（入れた文章が失われる）、空白のキーではページが下へ動いてしまう。
   * 選ぶ・コピーする・矢印などで動かして見るためのキーは、そのまま通す。
   */
  const onPreviewKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const erasing = e.key === 'Backspace' || e.key === 'Delete';
    // 中のリンクにフォーカスがあるときは、消すキーだけを受ける（Enter でリンクを開くのは、直そうとしたものではない）
    if (e.target !== e.currentTarget && !erasing) return;
    // Process は、日本語入力で打ちはじめたとき
    const typing = e.key.length === 1 || e.key === 'Enter' || e.key === 'Process';
    if (!erasing && !typing) return;
    e.preventDefault();
    hintReadOnly();
  };
  /** 自分で切り替えたときだけ、選んだ状態を覚える（コピーのために文章の表示へ戻したときは、覚えない） */
  const choosePreview = (on: boolean) => {
    setPreview(on);
    setReadOnlyHint(false);
    // 乗せてすぐに押したときは、待っていた説明も出さない
    window.clearTimeout(helpTimer.current);
    setPreviewHelp(false);
    track('toggle_preview', { on });
    try {
      if (on) localStorage.setItem(PREVIEW_KEY, 'on');
      else localStorage.removeItem(PREVIEW_KEY);
    } catch {
      // 保存できなくても動作には影響しない
    }
  };
  /** コピーした文章（できなかったときは failed）。出力がそのあと変わったら、知らせを消すために、文章ごと持っておく */
  const [copied, setCopied] = useState<{ text: string; failed?: boolean } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const outputRef = useRef<HTMLTextAreaElement>(null);
  const copiedTimer = useRef(0);
  const id = useId();

  useEffect(() => {
    try {
      localStorage.setItem(OPTIONS_KEY, JSON.stringify(options));
    } catch {
      // 保存できなくても動作には影響しない
    }
  }, [options]);

  // ファイルから文章を作るのは、読み込める（読み込んでいる途中か、読み込みの済んだ）ファイルがあるあいだ。
  // 対応していない形式のファイルや、読めなかったファイルしかないときは、貼り付けてあった文章をそのまま使う
  const fromFiles = entries.some((entry) => !entry.error);
  // 長い文章は、1 字打つたびに整形し直すと、入力が引っかかる。入力欄を先に描き、整形は手の空いたときに行う
  const deferred = useDeferredValue(raw);
  const source = raw.length > LONG_TEXT ? deferred : raw;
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
    if (fromFiles) {
      // 読み込みが済んだものから、一覧の順に出す
      for (const { loaded: f } of entries) {
        if (f) append(reflowFile(f, options));
      }
    } else if (source.trim()) {
      append(reflowText(source, options));
    }
    return { text: texts.join('\n\n'), stats };
  }, [entries, fromFiles, source, options]);

  // 入力や設定が変わって文章が変わったら、手で直した内容は捨てて作り直す。
  // 文章が同じなら、そのままにする（読めなかったファイルの行が増えた・減っただけ、結果に関わらない設定を変えただけ、など）。
  // 次のファイルの読み込みが済んで、その文章が後ろに足されただけのときは、手で直した内容の後ろに同じものを足す
  const previous = useRef(result.text);
  useEffect(() => {
    const before = previous.current;
    previous.current = result.text;
    if (before === result.text) return;
    const appended = fromFiles && before !== '' && result.text.startsWith(`${before}\n\n`);
    setEdited((text) => (text !== null && appended ? text + result.text.slice(before.length) : null));
    // fromFiles は、文章が変わったときの値だけを使う
  }, [result.text]);

  const output = edited ?? result.text;

  const addFiles = useCallback(
    (list: File[], method: 'drop' | 'picker' | 'paste') => {
      // 貼り付けてあった文章は、消さずに残しておく（読み込めるファイルがあるあいだは使わない。
      // ファイルを読めなかったときや、一覧から外したときに、もとの文章へ戻れるように）
      add(list);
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
    // 出力欄に直接書いた文章と、コピーの知らせも消す（もとの文章が空のままだと、作り直しが起きず、残ってしまう）
    setEdited(null);
    window.clearTimeout(copiedTimer.current);
    setCopied(null);
  };

  const copy = async () => {
    if (!output) return;
    let failed = false;
    try {
      await navigator.clipboard.writeText(output);
    } catch {
      // クリップボードに直接書けないブラウザでは、出力欄を選んでコピーする。
      // それもできなければ、できなかったと知らせる（出力欄は選んだままなので、キーでコピーできる）。
      // プレビューのあいだは出力欄がないので、先に文章の表示へ戻す
      if (preview) {
        flushSync(() => {
          setPreview(false);
          setReadOnlyHint(false);
        });
      }
      outputRef.current?.select();
      failed = !document.execCommand('copy');
    }
    if (!failed) track('copy_output', { source: fromFiles ? 'files' : 'text', edited: edited !== null });
    setCopied({ text: output, failed });
    // 続けて押したときは、最後に押したときから数え直す
    window.clearTimeout(copiedTimer.current);
    copiedTimer.current = window.setTimeout(() => setCopied(null), failed ? 6000 : 1800);
  };

  // ファイルは、ページのどこに落としても受け取る。枠の外の余白に落としても、ブラウザがそのファイルを開いて
  // ページを離れてしまわないよう、ウィンドウ全体で受ける
  useEffect(() => {
    // 入った要素の数。子の要素へ移るたびに「入った」「出た」が届くので、数えて、ページから出たときを見分ける
    let depth = 0;
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
    const reset = () => {
      depth = 0;
      setDragging(false);
    };
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth++;
      setDragging(true);
    };
    const onOver = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const onLeave = (e: DragEvent) => {
      // ウィンドウの外へ出たときは、数にかかわらず終わりにする（数がずれて、案内が出たままになるのを防ぐ）
      const outside =
        e.clientX <= 0 || e.clientY <= 0 || e.clientX >= window.innerWidth || e.clientY >= window.innerHeight;
      depth = outside && !e.relatedTarget ? 0 : Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      reset();
      addFiles(Array.from(e.dataTransfer?.files ?? []), 'drop');
    };
    const handlers = { dragenter: onEnter, dragover: onOver, dragleave: onLeave, drop: onDrop } as const;
    for (const [type, handler] of Object.entries(handlers)) window.addEventListener(type, handler as EventListener);
    // ドラッグを途中でやめたとき（Esc、ほかのウィンドウへの切り替え）
    window.addEventListener('dragend', reset);
    window.addEventListener('blur', reset);
    return () => {
      for (const [type, handler] of Object.entries(handlers)) window.removeEventListener(type, handler as EventListener);
      window.removeEventListener('dragend', reset);
      window.removeEventListener('blur', reset);
    };
  }, [addFiles]);

  useEffect(
    () => () => {
      window.clearTimeout(copiedTimer.current);
      window.clearTimeout(hintTimer.current);
      window.clearTimeout(helpTimer.current);
    },
    [],
  );

  // 読み込みの進みを描き直すたびに数え直さないよう、出力が変わったときだけ数える
  const counts = useMemo(() => {
    const chars = Array.from(output.replace(/\s/g, '')).length;
    // 手で直したあとの段落の数は、直した文章から数える（1 段落が 1 行）
    const paragraphs = edited === null ? result.stats.paragraphs : output.split('\n').filter((l) => l.trim()).length;
    return { chars, paragraphs };
  }, [output, edited, result.stats.paragraphs]);
  const stats = output ? t.stats({ ...result.stats, ...counts }) : '';
  // コピーの知らせは、コピーした文章がそのまま出ているあいだだけ出す
  const copyDone = copied !== null && !copied.failed && copied.text === output;
  const copyFailed = copied !== null && copied.failed === true && copied.text === output;
  // 読み上げには、変わらなくなってから知らせる（1 字打つたびに、数を読み上げ直さないように）
  const announced = useSettled(stats, 1000);
  const peak = useRef<{ id: number | null; share: number }>({ id: null, share: 0 });
  const hasInput = entries.length > 0 || raw !== '';
  // 出力欄にだけ文章があるときも、消せるようにする
  const clearable = hasInput || output !== '';
  // 全体の進み：済んだファイルの数に、いま読み込んでいるファイルの進んだぶんを足す。読めなかったものも、済んだものに数える
  const finished = entries.filter((entry) => entry.loaded || entry.error).length;
  // 同じファイルの中では、進みを後戻りさせない（認識をやり直す紙面があるため）
  const share = activeId === null ? 0 : shareOf(statuses[activeId]);
  if (peak.current.id !== activeId) peak.current = { id: activeId, share: 0 };
  peak.current.share = Math.max(peak.current.share, share);
  // ファイルが 1 つのときも出す（行のバーは、認識用データのダウンロードのあいだはその進みを示すので、全体の進みとは別のもの）
  const overall = finished < entries.length ? (finished + peak.current.share) / entries.length : null;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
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
            {/* 枠の中のどれよりも上に重ねる。行のつまみと × は z-10、動かしている行は z-20 なので、それより上にする
                （同じ z-10 だと、あとに描かれるつまみと × だけが、案内の上に残って見える） */}
            {dragging && (
              <div
                className="pointer-events-none absolute inset-0 z-30 bg-card p-2"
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
                {/* 読み込んでいるあいだ：全体の進みを出す（バーは、見出しの下の線に重ねる）。済んだ数は、ファイルが 2 つ以上あるときだけ */}
                {overall !== null && entries.length > 1 && (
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
                {!clearable && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setRaw(samples[topic]);
                      track('use_sample');
                    }}
                  >
                    <SparklesIcon data-icon="inline-start" />
                    {t.sample}
                  </Button>
                )}
                {clearable && (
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
            <div className="@container flex min-h-12 items-center justify-between gap-2 border-b py-2 pr-2 pl-4">
              {/* 幅が足りないときに縮めるのは、まずコピーの知らせ、それでも足りなければスイッチの名前（入りきらないぶんを「…」にする）。
                  右の組は、余った幅だけを使う（flex-1）。だから、知らせが出ても、スイッチの名前は押し縮められない。
                  見出し・スイッチ・コピーのボタンは縮めず、2 行にもしない。狭い幅では、見出しとスイッチのあいだも詰める */}
              <div className="flex min-w-0 items-center gap-2 @max-[24rem]:gap-1">
                <h2 id={`${id}-output`} className="shrink-0 text-sm font-medium whitespace-nowrap">
                  {t.cleaned}
                </h2>
                {/* 表や箇条書きを、組んだ見た目で確かめるための切り替え。設定の行と同じく、行のどこを押しても切り替わり、マウスを乗せると反応する */}
                {/* スイッチの下の吹き出しには、2 つのことを出す。
                    マウスを乗せたとき・キーボードで選んだとき：何をするスイッチかの説明（マウスでは少し待ってから。通り過ぎただけでは出さない）。
                    プレビューのあいだに直そうとしたとき：直せないことと、どこで切るか（説明より先に立てる）。
                    Esc や、スイッチを押したときは、どちらも閉じる */}
                <Tooltip
                  // 吹き出しの上へ移っても、開いたままにはしない。マウスでの開け閉めは、行の側（下の label）だけで決める
                  disableHoverableContent
                  open={readOnlyHint || previewHelp}
                  onOpenChange={(open) => {
                    window.clearTimeout(helpTimer.current);
                    setPreviewHelp(open);
                    if (!open) setReadOnlyHint(false);
                  }}
                >
                  <label
                    onPointerMove={offerPreviewHelp}
                    onPointerLeave={withdrawPreviewHelp}
                    className="group/preview flex h-7 min-w-0 cursor-pointer items-center gap-2 rounded-md px-2 text-xs text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground has-data-checked:text-foreground dark:hover:bg-foreground/6"
                  >
                    {/* 吹き出しは、行の全体ではなくスイッチに付ける（矢印がスイッチの真下に来る）。
                        スイッチそのものには付けない：吹き出しの data-state が、スイッチの入・切の data-state を上書きしてしまう。
                        マウスを乗せたときの開け閉めは、行の側で受け持つので、ここでは止める（スイッチから名前の上へ移っただけで閉じないように） */}
                    <TooltipTrigger
                      asChild
                      onPointerMove={(e) => e.preventDefault()}
                      onPointerLeave={(e) => e.preventDefault()}
                    >
                      <span className="inline-flex shrink-0">
                        <Switch
                          size="sm"
                          checked={preview}
                          onCheckedChange={choosePreview}
                          className="cursor-pointer group-hover/preview:data-checked:bg-primary/90 group-hover/preview:data-unchecked:bg-foreground/25 dark:group-hover/preview:data-unchecked:bg-foreground/30"
                        />
                      </span>
                    </TooltipTrigger>
                    <span className="truncate">{t.preview}</span>
                  </label>
                  {/* 1 行に収まらない幅では、文の切れ目で折り返す（文の途中では折り返さない）。
                      左の端は、行の左の端にそろえる（スイッチの左には、行の余白が 8px ある） */}
                  <TooltipContent
                    side="bottom"
                    align="start"
                    alignOffset={-8}
                    sideOffset={6}
                    collisionPadding={16}
                    className="flex max-w-[min(30rem,calc(100vw-2rem))] flex-wrap gap-x-[0.35em]"
                  >
                    {(readOnlyHint ? t.previewReadOnly : t.previewHelp).map((sentence) => (
                      <span key={sentence}>{sentence}</span>
                    ))}
                  </TooltipContent>
                </Tooltip>
              </div>
              <div className="flex flex-1 items-center justify-end">
                {/* コピーできたことは、ボタンの左に言葉で出す。ボタンの外に出すので、ボタンの幅は変わらない。
                    言葉が入りきらない幅（スマートフォンなど）では、目には見せない。ボタンのアイコンがチェックに替わるので伝わる（読み上げには残す）。
                    ボタンとの間隔は、言葉の側に持たせる（言葉が無いときに、幅を取らないように） */}
                <span role="status" className="min-w-0 truncate text-xs font-medium">
                  {copyDone && (
                    <span className="mr-2.5 animate-in duration-200 fade-in slide-in-from-right-1 @max-[24rem]:sr-only">
                      {t.copied}
                    </span>
                  )}
                  {copyFailed && <span className="mr-2.5 animate-in duration-200 fade-in">{t.copyFailed}</span>}
                </span>
                {/* ボタンの文字は変えず、アイコンだけをチェックに入れ替える */}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={copy}
                  disabled={!output}
                  data-copied={copyDone || undefined}
                  className="shrink-0 data-copied:border-foreground/40 dark:data-copied:border-foreground/40"
                >
                  <span
                    className="grid size-3.5 place-items-center *:col-start-1 *:row-start-1"
                    data-icon="inline-start"
                    aria-hidden="true"
                  >
                    <ClipboardDocumentIcon
                      className={`transition-[opacity,scale] duration-200 ${copyDone ? 'scale-50 opacity-0' : ''}`}
                    />
                    <CheckIcon
                      className={`transition-[opacity,scale] duration-200 ${copyDone ? '' : 'scale-50 opacity-0'}`}
                    />
                  </span>
                  {t.copy}
                </Button>
              </div>
            </div>
            {preview ? (
              <MarkdownPreview
                text={output}
                placeholder={t.previewPlaceholder}
                aria-label={t.previewLabel}
                onKeyDown={onPreviewKeyDown}
                onCut={hintReadOnly}
                className="min-h-64 flex-1 animate-in overflow-auto px-4 py-3 text-[15px] leading-7 outline-none duration-150 fade-in focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
              />
            ) : (
              <Textarea
                ref={outputRef}
                className={textClass}
                value={output}
                onChange={(e) => setEdited(e.target.value)}
                spellCheck={false}
                aria-label={t.cleanedLabel}
                placeholder={t.outputPlaceholder}
              />
            )}
            <p className="min-h-9 border-t px-4 py-2 text-xs text-muted-foreground tabular-nums" data-testid="stats">
              {stats}
            </p>
            <p aria-live="polite" className="sr-only">
              {announced}
            </p>
            {/* 直せないという案内は、読み上げにも知らせる */}
            <p aria-live="polite" className="sr-only">
              {readOnlyHint && t.previewReadOnly.map((sentence) => <span key={sentence}>{sentence} </span>)}
            </p>
          </section>
        </main>
      </div>
      <About />
      <ConsentBanner />
    </div>
  );
}

/** lang と topic は、ビルドのときにページごとの HTML を書き出すために渡す。画面では、アドレスや前の選択から決まる。 */
export default function App({ lang, topic }: { lang?: Lang; topic?: Topic }) {
  return (
    <I18nProvider initial={lang} topic={topic}>
      <ThemeProvider>
        <Pastable />
      </ThemeProvider>
    </I18nProvider>
  );
}
