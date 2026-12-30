import {
  ArrowDownTrayIcon,
  ArrowPathIcon,
  ArrowUpTrayIcon,
  CheckIcon,
  ClipboardDocumentIcon,
  DocumentTextIcon,
  ExclamationTriangleIcon,
  LockClosedIcon,
  PhotoIcon,
  SparklesIcon,
  TrashIcon,
  XMarkIcon,
} from '@heroicons/react/16/solid';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { LanguageToggle } from '@/components/language-toggle';
import { LicensesDialog } from '@/components/licenses-dialog';
import { ModeToggle } from '@/components/mode-toggle';
import { ThemeProvider } from '@/components/theme-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { defaultOptions, reflowPages, reflowText } from './core';
import type { CjkSpaceMode, Options, ReflowStats } from './core';
import { PdfPasswordError, UnsupportedFileError } from './errors';
import { I18nProvider, useI18n } from './i18n';
import type { LoadFailure } from './i18n';
import { isSupported, loadFile } from './process';
import type { LoadedFile, LoadStatus } from './process';

/**
 * サンプル。紙面の 1 行の長さで折り返し、途中にページの切れ目（ページ番号）をはさんだ文章。
 * 和文の折り返し、字下げ、ページをまたぐ文、意図した空行、行末のハイフンで分かれた英単語を含む。
 */
const SAMPLE = [
  '　本や書類の文章は、紙面の幅に合わせて行が折り返されて',
  'います。この折り返しは読みやすくするためのもので、書き',
  '手が入れた改行ではありません。ところが、PDFから文章を',
  'コピーすると、行の変わり目ごとに改行や空白が入り込み、',
  'ひと続きの文章がこま切れになってしまいます。',
  '　Pastableは、こうした紙面の都合による改行だけを見分け',
  'て、文章をもとのなめらかな形に戻します。段落の区切りや',
  '字下げ、空行のように、書き手が意図して入れたものは、そ',
  'のまま残します。ページ番号やヘッダーのように、紙面でし',
  'か意味を持たないものは取り除きます。文がページをまたい',
  '',
  '- 12 -',
  '',
  'でいても、切れ目なくつながります。',
  '',
  'When text is set on a page, each line breaks where the',
  'column ends. Those breaks help the eye; the writer',
  'never put them there. Pastable joins the lines again,',
  'mends words split by a hyphen, and leaves out page num-',
  'bers and running headers. Every paragraph, indent and',
  'blank line the writer intended stays in place.',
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

const paneClass = 'flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border bg-card text-card-foreground';
const textClass =
  'min-h-64 flex-1 field-sizing-fixed resize-none rounded-none border-0 bg-transparent px-4 py-3 text-[15px] leading-7 focus-visible:ring-2 focus-visible:ring-inset md:text-[15px] dark:bg-transparent';

function Pastable() {
  const { t } = useI18n();
  const [raw, setRaw] = useState('');
  const [files, setFiles] = useState<LoadedFile[]>([]);
  const [options, setOptions] = useState<Options>(loadOptions);
  const [status, setStatus] = useState<LoadStatus | null>(null);
  const [failures, setFailures] = useState<LoadFailure[]>([]);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [edited, setEdited] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const outputRef = useRef<HTMLTextAreaElement>(null);
  const dragDepth = useRef(0);
  const jobId = useRef(0);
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
    const add = (r: { text: string; stats: ReflowStats }) => {
      if (r.text) texts.push(r.text);
      stats.lines += r.stats.lines;
      stats.paragraphs += r.stats.paragraphs;
      stats.joined += r.stats.joined;
      stats.removed += r.stats.removed;
    };
    if (files.length) {
      for (const f of files) add(f.kind === 'text' ? reflowText(f.text ?? '', options) : reflowPages(f.pages, options, 'pdf'));
    } else if (raw.trim()) {
      add(reflowText(raw, options));
    }
    return { text: texts.join('\n\n'), stats };
  }, [files, raw, options]);

  // 入力や設定が変わったら、手で直した内容は捨てて作り直す
  useEffect(() => setEdited(null), [result]);

  const output = edited ?? result.text;

  const addFiles = useCallback(async (list: File[]) => {
    const supported = list.filter(isSupported);
    if (supported.length === 0) {
      setFailures([{ kind: 'unsupported-type' }]);
      return;
    }
    const job = ++jobId.current;
    setBusy(true);
    setFailures([]);
    setRaw('');
    const loaded: LoadedFile[] = [];
    const failed: LoadFailure[] = [];
    for (const file of supported) {
      try {
        loaded.push(await loadFile(file, (s) => jobId.current === job && setStatus(s)));
      } catch (err) {
        console.error(err);
        if (err instanceof PdfPasswordError) failed.push({ kind: 'password', name: file.name });
        else if (err instanceof UnsupportedFileError) failed.push({ kind: err.reason, name: file.name });
        else failed.push({ kind: 'damaged', name: file.name });
      }
    }
    if (jobId.current !== job) return;
    setFiles((prev) => [...prev, ...loaded]);
    setFailures(failed);
    setStatus(null);
    setBusy(false);
  }, []);

  // どこに貼り付けても受け取る：ファイルや画像ならそれを読み込み、テキストなら入力欄へ
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const data = e.clipboardData;
      if (!data) return;
      const pastedFiles = Array.from(data.files);
      if (pastedFiles.length) {
        e.preventDefault();
        void addFiles(pastedFiles);
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')) return;
      const text = data.getData('text/plain');
      if (text) {
        e.preventDefault();
        setFiles([]);
        setFailures([]);
        setRaw(text);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [addFiles]);

  const clear = () => {
    jobId.current++;
    setFiles([]);
    setRaw('');
    setFailures([]);
    setStatus(null);
    setBusy(false);
  };

  const copy = async () => {
    if (!output) return;
    try {
      await navigator.clipboard.writeText(output);
    } catch {
      outputRef.current?.select();
      document.execCommand('copy');
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const set = <K extends keyof Options>(key: K, value: Options[K]) => setOptions((o) => ({ ...o, [key]: value }));
  const chars = Array.from(output.replace(/\s/g, '')).length;
  const hasInput = files.length > 0 || raw !== '';

  const toggles = ['keepIndent', 'keepBlankLines', 'stripHeaderFooter', 'dehyphenate'] as const;

  return (
    <div
      className="mx-auto flex min-h-svh w-full max-w-6xl flex-col gap-4 px-4 py-5 sm:px-6"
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
        void addFiles(Array.from(e.dataTransfer.files));
      }}
    >
      <header className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <h1 className="text-lg font-semibold tracking-tight">Pastable</h1>
          <p className="text-sm text-muted-foreground">{t.tagline}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <LanguageToggle />
          <ModeToggle />
        </div>
      </header>

      <main className="grid min-h-[26rem] flex-1 grid-cols-1 gap-4 md:grid-cols-2">
        <section className={`${paneClass} relative`} aria-labelledby={`${id}-input`}>
          {/* ファイルはページのどこに落としても受け取るが、受け取る場所として示すのは「元の文章」の枠だけ */}
          {dragging && (
            <div className="pointer-events-none absolute inset-0 z-10 bg-card p-2" aria-hidden="true" data-testid="drop-overlay">
              <div className="flex size-full flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-foreground/40 bg-muted/60 text-sm font-medium">
                <ArrowDownTrayIcon className="size-6" />
                {t.dropOverlay}
              </div>
            </div>
          )}
          <div className="flex min-h-12 items-center justify-between gap-2 border-b py-2 pr-2 pl-4">
            <h2 id={`${id}-input`} className="text-sm font-medium">
              {t.original}
            </h2>
            <div className="flex flex-wrap justify-end gap-1">
              {!hasInput && !busy && (
                <Button variant="ghost" size="sm" onClick={() => setRaw(SAMPLE)}>
                  <SparklesIcon data-icon="inline-start" />
                  {t.sample}
                </Button>
              )}
              {(hasInput || busy) && (
                <Button variant="ghost" size="sm" onClick={clear}>
                  <TrashIcon data-icon="inline-start" />
                  {t.clear}
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={() => fileInput.current?.click()} disabled={busy}>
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
                  if (list.length) void addFiles(list);
                }}
              />
            </div>
          </div>

          {files.length > 0 || busy ? (
            <div className="flex flex-1 flex-col gap-3 overflow-auto p-3">
              {files.length > 0 && (
                <ul className="flex flex-col gap-2">
                  {files.map((f, i) => (
                    <li key={`${f.name}-${i}`} className="flex items-center gap-2 rounded-lg border py-1.5 pr-1.5 pl-3">
                      {f.kind === 'image' ? (
                        <PhotoIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      ) : (
                        <DocumentTextIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      )}
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{f.name}</span>
                      <Badge variant="secondary">{t.fileInfo(f)}</Badge>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t.remove(f.name)}
                        onClick={() => setFiles((prev) => prev.filter((_, k) => k !== i))}
                      >
                        <XMarkIcon />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              {busy ? (
                <p className="flex items-center gap-2 px-1 text-sm text-muted-foreground" role="status">
                  <ArrowPathIcon className="size-4 shrink-0 animate-spin" aria-hidden="true" />
                  {t.status(status)}
                </p>
              ) : (
                <p className="px-1 text-xs text-muted-foreground">{t.moreFiles}</p>
              )}
            </div>
          ) : (
            <Textarea
              className={textClass}
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
              spellCheck={false}
              aria-label={t.originalLabel}
              placeholder={t.inputPlaceholder}
            />
          )}
          {failures.length > 0 && (
            <p className="flex items-start gap-2 border-t px-4 py-2.5 text-sm whitespace-pre-line text-destructive" role="alert">
              <ExclamationTriangleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {failures.map((f) => t.failure(f)).join('\n')}
            </p>
          )}
        </section>

        <section className={paneClass} aria-labelledby={`${id}-output`}>
          <div className="flex min-h-12 items-center justify-between gap-2 border-b py-2 pr-2 pl-4">
            <h2 id={`${id}-output`} className="text-sm font-medium">
              {t.cleaned}
            </h2>
            <Button size="sm" onClick={copy} disabled={!output}>
              {copied ? <CheckIcon data-icon="inline-start" /> : <ClipboardDocumentIcon data-icon="inline-start" />}
              {copied ? t.copied : t.copy}
            </Button>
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

      <section className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border bg-card px-4 py-3" aria-label={t.options}>
        {toggles.map((key) => (
          <div key={key} className="flex items-center gap-2">
            <Checkbox id={`${id}-${key}`} checked={options[key]} onCheckedChange={(v) => set(key, v === true)} />
            <Label htmlFor={`${id}-${key}`} className="font-normal">
              {t[key]}
            </Label>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor={`${id}-cjk`} className="font-normal">
            {t.cjkSpaces}
          </Label>
          <Select value={options.cjkSpaces} onValueChange={(v) => set('cjkSpaces', v as CjkSpaceMode)}>
            <SelectTrigger id={`${id}-cjk`} size="sm" className="min-w-52">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="smart">{t.cjkSmart}</SelectItem>
              <SelectItem value="remove">{t.cjkRemove}</SelectItem>
              <SelectItem value="keep">{t.cjkKeep}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </section>

      <footer className="flex flex-col gap-2 text-xs text-muted-foreground">
        <p className="flex items-start gap-1.5">
          <LockClosedIcon className="mt-px size-3.5 shrink-0" aria-hidden="true" />
          <span>{t.privacy}</span>
        </p>
        <p>{t.note}</p>
        <div className="-ml-2.5 flex flex-wrap items-center gap-x-1">
          <LicensesDialog />
          <span>{t.openSource}</span>
        </div>
      </footer>

    </div>
  );
}

export default function App() {
  return (
    <I18nProvider>
      <ThemeProvider>
        <Pastable />
      </ThemeProvider>
    </I18nProvider>
  );
}
