import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { defaultOptions, reflowPages, reflowText } from './core';
import type { CjkSpaceMode, Options, ReflowStats } from './core';
import { PdfPasswordError, UnsupportedFileError } from './errors';
import { isSupported, loadFile } from './process';
import type { LoadedFile } from './process';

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

function describe(file: LoadedFile): string {
  if (file.kind === 'text') return 'テキスト';
  if (file.kind === 'image') return '画像（文字認識）';
  const pages = `${file.pages.length} ページ`;
  if (file.ocrPages === 0) return pages;
  if (file.ocrPages === file.pages.length) return `${pages}（文字認識）`;
  return `${pages}（うち ${file.ocrPages} ページは文字認識）`;
}

export default function App() {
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
      setError('対応していない形式です。PDF・画像（PNG / JPEG など）・テキストに対応しています。');
      return;
    }
    const id = ++jobId.current;
    setBusy(true);
    setError('');
    setRaw('');
    const loaded: LoadedFile[] = [];
    const failures: string[] = [];
    for (const file of supported) {
      try {
        loaded.push(await loadFile(file, (m) => jobId.current === id && setStatus(m)));
      } catch (err) {
        console.error(err);
        if (err instanceof PdfPasswordError) {
          failures.push(`${file.name} はパスワードで保護されているため開けません。`);
        } else if (err instanceof UnsupportedFileError) {
          failures.push(err.message);
        } else {
          failures.push(`${file.name} を読み込めませんでした。ファイルが壊れていないかご確認ください。`);
        }
      }
    }
    if (jobId.current !== id) return;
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

  return (
    <div
      className={`app${dragging ? ' is-dragging' : ''}`}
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
      <header className="header">
        <h1>
          Pastable<span className="dot">.</span>
        </h1>
        <p>PDF や画像の文章を、余計な改行や空白のない、そのまま貼り付けられる形に整えます。</p>
      </header>

      <main className="panes">
        <section className="pane" aria-labelledby="input-title">
          <div className="pane-head">
            <h2 id="input-title">元の文章</h2>
            <div className="actions">
              {!files.length && !raw && (
                <button type="button" className="ghost" onClick={() => setRaw(SAMPLE)}>
                  サンプルを入れる
                </button>
              )}
              {(files.length > 0 || raw) && (
                <button type="button" className="ghost" onClick={clear}>
                  クリア
                </button>
              )}
              <button type="button" onClick={() => fileInput.current?.click()} disabled={busy}>
                ファイルを選ぶ
              </button>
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
            <div className="files">
              <ul>
                {files.map((f, i) => (
                  <li key={`${f.name}-${i}`}>
                    <span className="file-name">{f.name}</span>
                    <span className="file-meta">{describe(f)}</span>
                    <button
                      type="button"
                      className="ghost small"
                      aria-label={`${f.name} を取り除く`}
                      onClick={() => setFiles((prev) => prev.filter((_, k) => k !== i))}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
              {busy && (
                <p className="status" role="status">
                  <span className="spinner" aria-hidden="true" />
                  {status || '読み込んでいます…'}
                </p>
              )}
              {!busy && <p className="hint">続けてファイルをドロップすると、後ろに追加されます。</p>}
            </div>
          ) : (
            <textarea
              className="text"
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
              spellCheck={false}
              aria-label="元の文章"
              placeholder={
                'PDF・画像をここにドロップするか、「ファイルを選ぶ」から読み込んでください。\n\nPDF からコピーした文章をここに貼り付けても整えられます。\nスクリーンショットは ⌘V（Ctrl+V）でそのまま貼り付けられます。'
              }
            />
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </section>

        <section className="pane" aria-labelledby="output-title">
          <div className="pane-head">
            <h2 id="output-title">整えた文章</h2>
            <div className="actions">
              <button type="button" className="primary" onClick={copy} disabled={!output}>
                {copied ? 'コピーしました' : 'コピー'}
              </button>
            </div>
          </div>
          <textarea
            ref={outputRef}
            className="text output"
            value={output}
            onChange={(e) => setEdited(e.target.value)}
            spellCheck={false}
            aria-label="整えた文章"
            placeholder="ここに結果が表示されます。必要ならこの場で手直ししてからコピーできます。"
          />
          <p className="stats" aria-live="polite">
            {output
              ? `${result.stats.paragraphs} 段落・${chars.toLocaleString()} 文字　つないだ改行 ${result.stats.joined} か所` +
                (result.stats.removed ? `　取り除いたヘッダー・ページ番号 ${result.stats.removed} 行` : '')
              : '\u00a0'}
          </p>
        </section>
      </main>

      <section className="options" aria-label="整え方の設定">
        <label>
          <input type="checkbox" checked={options.keepIndent} onChange={(e) => set('keepIndent', e.target.checked)} />
          段落頭の字下げを残す
        </label>
        <label>
          <input type="checkbox" checked={options.keepBlankLines} onChange={(e) => set('keepBlankLines', e.target.checked)} />
          空行を残す
        </label>
        <label>
          <input
            type="checkbox"
            checked={options.stripHeaderFooter}
            onChange={(e) => set('stripHeaderFooter', e.target.checked)}
          />
          ヘッダー・ページ番号を取り除く
        </label>
        <label>
          <input type="checkbox" checked={options.dehyphenate} onChange={(e) => set('dehyphenate', e.target.checked)} />
          行末のハイフンで切れた英単語をつなぐ
        </label>
        <label>
          和文の文字間の半角スペース
          <select value={options.cjkSpaces} onChange={(e) => set('cjkSpaces', e.target.value as CjkSpaceMode)}>
            <option value="smart">自動（紙面の都合のものだけ取り除く）</option>
            <option value="remove">すべて取り除く</option>
            <option value="keep">そのまま残す</option>
          </select>
        </label>
      </section>

      <footer className="footer">
        <p>
          ファイルと文章はお使いのブラウザの中だけで処理され、サーバーには送信されません。画像やスキャンした PDF
          を読むときは、初回だけ文字認識用のデータをダウンロードします。
        </p>
        <p>
          行が紙面の右端まで届いて折り返された改行はつなぎ、行の途中で終わる改行・空行・字下げ・箇条書きは残します。縦書きの文書には対応していません。
        </p>
      </footer>

      {dragging && (
        <div className="drop-overlay" aria-hidden="true">
          <div>ここにドロップ</div>
        </div>
      )}
    </div>
  );
}
