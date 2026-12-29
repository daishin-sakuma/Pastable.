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
import { isSupported, loadFile } from './process';
import type { LoadedFile } from './process';

// 和文と欧文の両方で、折り返し・字下げ・ページ番号・行末ハイフンの扱いが分かる見本
const SAMPLE = [
  '　文書を紙面に収めるとき、行は版面の幅に合わせて折り返さ',
  'れる。この折り返しは読み手のためのものであり、書き手が意',
  '図した改行ではない。ところが、PDFから文章をコピーすると、',
  '折り返しの位置に改行や空白が残ってしまうことが多い。',
  '　段落の切れ目は、行が右端に届かずに終わっているかどう',
  'かで見分けられる。字下げや空行のように、書き手が意図し',
  'て入れたものは、貼り付けた先にもそのまま残る。',
  '',
  '- 12 -',
  '',
  'When a document is laid out on a page, each line is bro-',
  'ken to fit the width of the text block. These breaks exist',
  'for the reader and carry no meaning of their own.',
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

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

function describe(file: LoadedFile): string {
  if (file.kind === 'text') return 'Text';
  if (file.kind === 'image') return 'Image · OCR';
  const pages = count(file.pages.length, 'page');
  if (file.ocrPages === 0) return pages;
  if (file.ocrPages === file.pages.length) return `${pages} · OCR`;
  return `${pages} · ${file.ocrPages} via OCR`;
}

const paneClass = 'flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border bg-card text-card-foreground';
const textClass =
  'min-h-64 flex-1 field-sizing-fixed resize-none rounded-none border-0 bg-transparent px-4 py-3 text-[15px] leading-7 focus-visible:ring-2 focus-visible:ring-inset md:text-[15px] dark:bg-transparent';

function Pastable() {
  const [raw, setRaw] = useState('');
  const [files, setFiles] = useState<LoadedFile[]>([]);
  const [options, setOptions] = useState<Options>(loadOptions);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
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
      setError('That file type is not supported. Use a PDF, an image (PNG, JPEG, …), or a text file.');
      return;
    }
    const job = ++jobId.current;
    setBusy(true);
    setError('');
    setRaw('');
    const loaded: LoadedFile[] = [];
    const failures: string[] = [];
    for (const file of supported) {
      try {
        loaded.push(await loadFile(file, (m) => jobId.current === job && setStatus(m)));
      } catch (err) {
        console.error(err);
        if (err instanceof PdfPasswordError) {
          failures.push(`${file.name} is password-protected and can’t be opened.`);
        } else if (err instanceof UnsupportedFileError) {
          failures.push(err.message);
        } else {
          failures.push(`${file.name} could not be read. Check that the file isn’t damaged.`);
        }
      }
    }
    if (jobId.current !== job) return;
    setFiles((prev) => [...prev, ...loaded]);
    setError(failures.join('\n'));
    setStatus('');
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
        setError('');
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
    setError('');
    setStatus('');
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

  const toggles: { key: 'keepIndent' | 'keepBlankLines' | 'stripHeaderFooter' | 'dehyphenate'; label: string }[] = [
    { key: 'keepIndent', label: 'Keep paragraph indents' },
    { key: 'keepBlankLines', label: 'Keep blank lines' },
    { key: 'stripHeaderFooter', label: 'Remove headers and page numbers' },
    { key: 'dehyphenate', label: 'Rejoin words hyphenated at line ends' },
  ];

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
          <p className="text-sm text-muted-foreground">
            Copy text out of PDFs and images without the stray line breaks and spaces.
          </p>
        </div>
        <ModeToggle />
      </header>

      <main className="grid min-h-[26rem] flex-1 grid-cols-1 gap-4 md:grid-cols-2">
        <section className={paneClass} aria-labelledby={`${id}-input`}>
          <div className="flex min-h-12 items-center justify-between gap-2 border-b py-2 pr-2 pl-4">
            <h2 id={`${id}-input`} className="text-sm font-medium">
              Original
            </h2>
            <div className="flex flex-wrap justify-end gap-1">
              {!hasInput && !busy && (
                <Button variant="ghost" size="sm" onClick={() => setRaw(SAMPLE)}>
                  <SparklesIcon data-icon="inline-start" />
                  Try a sample
                </Button>
              )}
              {(hasInput || busy) && (
                <Button variant="ghost" size="sm" onClick={clear}>
                  <TrashIcon data-icon="inline-start" />
                  Clear
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={() => fileInput.current?.click()} disabled={busy}>
                <ArrowUpTrayIcon data-icon="inline-start" />
                Choose files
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
                      <Badge variant="secondary">{describe(f)}</Badge>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remove ${f.name}`}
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
                  {status || 'Reading…'}
                </p>
              ) : (
                <p className="px-1 text-xs text-muted-foreground">Drop more files to add them after these.</p>
              )}
            </div>
          ) : (
            <Textarea
              className={textClass}
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
              spellCheck={false}
              aria-label="Original text"
              placeholder={
                'Drop a PDF or an image here, or choose files.\n\nYou can also paste text copied from a PDF, or paste a screenshot with ⌘V / Ctrl+V.'
              }
            />
          )}
          {error && (
            <p className="flex items-start gap-2 border-t px-4 py-2.5 text-sm whitespace-pre-line text-destructive" role="alert">
              <ExclamationTriangleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {error}
            </p>
          )}
        </section>

        <section className={paneClass} aria-labelledby={`${id}-output`}>
          <div className="flex min-h-12 items-center justify-between gap-2 border-b py-2 pr-2 pl-4">
            <h2 id={`${id}-output`} className="text-sm font-medium">
              Cleaned up
            </h2>
            <Button size="sm" onClick={copy} disabled={!output} className="min-w-20">
              {copied ? <CheckIcon data-icon="inline-start" /> : <ClipboardDocumentIcon data-icon="inline-start" />}
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
          <Textarea
            ref={outputRef}
            className={textClass}
            value={output}
            onChange={(e) => setEdited(e.target.value)}
            spellCheck={false}
            aria-label="Cleaned-up text"
            placeholder="The cleaned-up text appears here. You can edit it before copying."
          />
          <p className="min-h-9 border-t px-4 py-2 text-xs text-muted-foreground tabular-nums" aria-live="polite">
            {output &&
              [
                count(result.stats.paragraphs, 'paragraph'),
                count(chars, 'character'),
                `${count(result.stats.joined, 'line break')} joined`,
                result.stats.removed ? `${count(result.stats.removed, 'header or page-number line')} removed` : '',
              ]
                .filter(Boolean)
                .join(' · ')}
          </p>
        </section>
      </main>

      <section className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border bg-card px-4 py-3" aria-label="Options">
        {toggles.map(({ key, label }) => (
          <div key={key} className="flex items-center gap-2">
            <Checkbox id={`${id}-${key}`} checked={options[key]} onCheckedChange={(v) => set(key, v === true)} />
            <Label htmlFor={`${id}-${key}`} className="font-normal">
              {label}
            </Label>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor={`${id}-cjk`} className="font-normal">
            Spaces between Japanese characters
          </Label>
          <Select value={options.cjkSpaces} onValueChange={(v) => set('cjkSpaces', v as CjkSpaceMode)}>
            <SelectTrigger id={`${id}-cjk`} size="sm" className="min-w-52">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="smart">Auto (remove layout artifacts)</SelectItem>
              <SelectItem value="remove">Remove all</SelectItem>
              <SelectItem value="keep">Keep all</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </section>

      <footer className="flex flex-col gap-2 text-xs text-muted-foreground">
        <p className="flex items-start gap-1.5">
          <LockClosedIcon className="mt-px size-3.5 shrink-0" aria-hidden="true" />
          <span>
            Files and text are processed entirely in your browser and are never uploaded. Reading images and scanned PDFs
            downloads text-recognition data the first time.
          </span>
        </p>
        <p>
          Line breaks caused by the page layout are joined. Lines that end short of the margin, blank lines, indents and
          list items are kept. Vertical Japanese text is not supported.
        </p>
        <div className="-ml-2.5 flex flex-wrap items-center gap-x-1">
          <LicensesDialog />
          <span>Open source under the MIT License.</span>
        </div>
      </footer>

      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-background/80 p-6" aria-hidden="true">
          <div className="flex size-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-foreground/40 bg-muted/60 text-base font-medium">
            <ArrowDownTrayIcon className="size-6" />
            Drop files to add them
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <Pastable />
    </ThemeProvider>
  );
}
