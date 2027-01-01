/**
 * 読み込むファイルの一覧。渡されたらすぐ一覧に載せ、一覧の上から 1 つずつ順に読み込む。並べ替えもできる。
 * 読めなかったファイルや対応していない形式のファイルも、理由を付けて一覧に残す。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { track } from './analytics';
import { abortable, PdfPasswordError, UnavailableError, UnsupportedFileError } from './errors';
import type { FileError } from './i18n';
import { isSupported, kindOf, loadFile } from './process';
import type { LoadedFile, LoadStatus } from './process';

export interface FileEntry {
  id: number;
  name: string;
  kind: LoadedFile['kind'];
  /** 画像のとき：元の画像を表示するための URL。一覧から外れたら破棄する */
  preview?: string;
  /** 読み込みが済んだら入る。入るまでは、順番待ちか読み込み中 */
  loaded?: LoadedFile;
  /** 読めなかったとき：その理由 */
  error?: FileError;
}

function errorOf(err: unknown): FileError {
  if (err instanceof PdfPasswordError) return 'password';
  if (err instanceof UnsupportedFileError) return err.reason;
  if (err instanceof UnavailableError) return 'unavailable';
  return 'damaged';
}

export function useFiles(load: typeof loadFile = loadFile) {
  const [entries, setEntries] = useState<FileEntry[]>([]);
  // 進みぐあいは細かく変わるので、一覧とは別に持つ（変わるたびに文章を作り直さないため）
  const [statuses, setStatuses] = useState<Record<number, LoadStatus>>({});
  /** いま読み込んでいるもの */
  const [activeId, setActiveId] = useState<number | null>(null);
  /** 一覧のいまの並び。次に読み込むものを選ぶのに使う */
  const order = useRef<number[]>([]);
  const queue = useRef<{ id: number; file: File }[]>([]);
  /** 一覧に残っているもの。読み込みの途中で外されたら、結果を捨てる */
  const alive = useRef(new Set<number>());
  const running = useRef(false);
  /** いま読み込んでいるものと、その読み込みを中断するための合図 */
  const loading = useRef<{ id: number; controller: AbortController } | null>(null);
  const nextId = useRef(1);
  /** 画像の表示用に作った URL。一覧から外れたら破棄して、メモリを返す */
  const previews = useRef(new Map<number, string>());
  const revoke = useCallback((id: number) => {
    const url = previews.current.get(id);
    if (url === undefined) return;
    previews.current.delete(id);
    URL.revokeObjectURL(url);
  }, []);

  const run = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    try {
      while (queue.current.length) {
        // 一覧でいちばん上にあるものから読み込む（待っているあいだに並べ替えられていたら、その並びに従う）
        const position = new Map(order.current.map((id, i) => [id, i]));
        const rank = (id: number) => position.get(id) ?? Infinity;
        const next = queue.current.reduce((best, job, i, jobs) => (rank(job.id) < rank(jobs[best].id) ? i : best), 0);
        const [{ id, file }] = queue.current.splice(next, 1);
        if (!alive.current.has(id)) continue;
        setActiveId(id);
        // 読み込みの途中で一覧から外されたら、そこで中断して、すぐ次のファイルへ進む
        const controller = new AbortController();
        loading.current = { id, controller };
        try {
          const onStatus = (status: LoadStatus) => {
            if (alive.current.has(id)) setStatuses((prev) => ({ ...prev, [id]: status }));
          };
          const loaded = await abortable(load(file, onStatus, controller.signal), controller.signal);
          if (alive.current.has(id)) setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, loaded } : e)));
          // 数えるのは、種類と、文字認識を使ったかどうかだけ
          track('file_loaded', { file_kind: loaded.kind, ocr: loaded.ocrPages > 0 });
        } catch (err) {
          // 中断したものは、読めなかったものには数えない
          if (!controller.signal.aborted) {
            console.error(err);
            track('file_error', { file_kind: kindOf(file), reason: errorOf(err) });
          }
          if (alive.current.has(id)) {
            // 読めなかったものは、理由を付けて一覧に残す。開けない画像は、プレビューも出さない
            const error = errorOf(err);
            revoke(id);
            setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, error, preview: undefined } : e)));
          }
        }
        setStatuses((prev) => Object.fromEntries(Object.entries(prev).filter(([key]) => Number(key) !== id)));
      }
    } finally {
      running.current = false;
      loading.current = null;
      setActiveId(null);
    }
  }, [load, revoke]);

  /**
   * ファイルを一覧に足す。対応していない形式のものも、その旨を付けて一覧に載せる。
   * 読み込めるものが 1 つもなければ false を返す。
   */
  const add = useCallback(
    (list: File[]): boolean => {
      let readable = false;
      const added = list.map((file): FileEntry => {
        const kind = kindOf(file);
        const entry: FileEntry = { id: nextId.current++, name: file.name, kind };
        alive.current.add(entry.id);
        if (!isSupported(file)) return { ...entry, error: 'format' };
        readable = true;
        if (kind === 'image') {
          entry.preview = URL.createObjectURL(file);
          previews.current.set(entry.id, entry.preview);
        }
        queue.current.push({ id: entry.id, file });
        return entry;
      });
      setEntries((prev) => [...prev, ...added]);
      void run();
      return readable;
    },
    [run],
  );

  const remove = useCallback(
    (id: number) => {
      alive.current.delete(id);
      // 順番を待っていたものは、待ちの列からも外す（ファイルを抱えたままにしない）
      queue.current = queue.current.filter((job) => job.id !== id);
      if (loading.current?.id === id) loading.current.controller.abort();
      revoke(id);
      setEntries((prev) => prev.filter((e) => e.id !== id));
    },
    [revoke],
  );

  /** from の行を、to の行の位置へ動かす。 */
  const move = useCallback((from: number, to: number) => {
    setEntries((prev) => {
      const a = prev.findIndex((e) => e.id === from);
      const b = prev.findIndex((e) => e.id === to);
      if (a < 0 || b < 0 || a === b) return prev;
      const next = [...prev];
      next.splice(b, 0, ...next.splice(a, 1));
      return next;
    });
  }, []);

  const clear = useCallback(() => {
    alive.current.clear();
    queue.current = [];
    loading.current?.controller.abort();
    for (const id of [...previews.current.keys()]) revoke(id);
    setEntries([]);
    setStatuses({});
  }, [revoke]);

  useEffect(() => {
    order.current = entries.map((e) => e.id);
  }, [entries]);

  // 画面から外れるとき：読み込みをやめ、表示用の URL を破棄する
  useEffect(() => clear, [clear]);

  return { entries, statuses, activeId, add, remove, move, clear };
}
