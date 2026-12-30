/** 読み込むファイルの一覧。渡されたらすぐ一覧に載せ、一覧の上から 1 つずつ順に読み込む。並べ替えもできる。 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { PdfPasswordError, UnsupportedFileError } from './errors';
import type { LoadFailure } from './i18n';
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
}

function failureOf(err: unknown, name: string): LoadFailure {
  if (err instanceof PdfPasswordError) return { kind: 'password', name };
  if (err instanceof UnsupportedFileError) return { kind: err.reason, name };
  return { kind: 'damaged', name };
}

export function useFiles(load: typeof loadFile = loadFile) {
  const [entries, setEntries] = useState<FileEntry[]>([]);
  // 進みぐあいは細かく変わるので、一覧とは別に持つ（変わるたびに文章を作り直さないため）
  const [statuses, setStatuses] = useState<Record<number, LoadStatus>>({});
  const [failures, setFailures] = useState<LoadFailure[]>([]);
  /** いま読み込んでいるもの */
  const [activeId, setActiveId] = useState<number | null>(null);
  /** 一覧のいまの並び。次に読み込むものを選ぶのに使う */
  const order = useRef<number[]>([]);
  const queue = useRef<{ id: number; file: File }[]>([]);
  /** 一覧に残っているもの。読み込みの途中で外されたら、結果を捨てる */
  const alive = useRef(new Set<number>());
  const running = useRef(false);
  const nextId = useRef(1);

  const run = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    try {
      while (queue.current.length) {
        // 一覧でいちばん上にあるものから読み込む（待っているあいだに並べ替えられていたら、その並びに従う）
        const rank = (id: number) => {
          const i = order.current.indexOf(id);
          return i < 0 ? Infinity : i;
        };
        const next = queue.current.reduce((best, job, i, jobs) => (rank(job.id) < rank(jobs[best].id) ? i : best), 0);
        const [{ id, file }] = queue.current.splice(next, 1);
        if (!alive.current.has(id)) continue;
        setActiveId(id);
        try {
          const loaded = await load(file, (status) => {
            if (alive.current.has(id)) setStatuses((prev) => ({ ...prev, [id]: status }));
          });
          if (alive.current.has(id)) setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, loaded } : e)));
        } catch (err) {
          console.error(err);
          if (alive.current.delete(id)) {
            // 読めなかったものは一覧から外し、理由を知らせる
            setEntries((prev) => prev.filter((e) => e.id !== id));
            setFailures((prev) => [...prev, failureOf(err, file.name)]);
          }
        }
        setStatuses((prev) => Object.fromEntries(Object.entries(prev).filter(([key]) => Number(key) !== id)));
      }
    } finally {
      running.current = false;
      setActiveId(null);
    }
  }, [load]);

  /** ファイルを一覧に足す。読み込めるものが 1 つもなければ false。 */
  const add = useCallback(
    (list: File[]): boolean => {
      const supported = list.filter(isSupported);
      if (supported.length === 0) {
        setFailures([{ kind: 'unsupported-type' }]);
        return false;
      }
      const added = supported.map((file): FileEntry => {
        const kind = kindOf(file);
        const entry: FileEntry = { id: nextId.current++, name: file.name, kind };
        if (kind === 'image') entry.preview = URL.createObjectURL(file);
        alive.current.add(entry.id);
        queue.current.push({ id: entry.id, file });
        return entry;
      });
      setFailures([]);
      setEntries((prev) => [...prev, ...added]);
      void run();
      return true;
    },
    [run],
  );

  const remove = useCallback((id: number) => {
    alive.current.delete(id);
    setEntries((prev) => prev.filter((e) => e.id !== id));
  }, []);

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
    setEntries([]);
    setStatuses({});
    setFailures([]);
  }, []);

  // 一覧から外れた画像は、表示用の URL を破棄してメモリを返す
  const previews = useRef(new Set<string>());
  useEffect(() => {
    const live = new Set(entries.flatMap((e) => (e.preview ? [e.preview] : [])));
    for (const url of previews.current) if (!live.has(url)) URL.revokeObjectURL(url);
    previews.current = live;
    order.current = entries.map((e) => e.id);
  }, [entries]);

  return { entries, statuses, failures, activeId, add, remove, move, clear };
}
