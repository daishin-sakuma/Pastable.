import {
  ChevronDownIcon,
  DocumentTextIcon,
  ExclamationTriangleIcon,
  PhotoIcon,
  XMarkIcon,
} from '@heroicons/react/16/solid';
import { useId, useState } from 'react';
import { createPortal } from 'react-dom';
import type { SortableRow } from '@/components/file-list';
import { GripVerticalIcon } from '@/components/icons/grip-vertical';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { useI18n } from '@/i18n';
import { Ripple } from '@/components/loading-ui/ripple';
import type { LoadedFile } from '@/process';

/** カーソルからプレビューまでの空き */
const OFFSET = 16;

/**
 * 一覧のファイルの 1 行。名前の下に、読み込みが済むまでは進みぐあい（言葉とバー）を、済んだらページ数などの情報を出す。
 * 読めなかったファイルは、同じ場所に理由を出す。
 * 画像は、マウスを重ねるとカーソルのそばに小さく表示し、押すとその場に広げて表示する。
 * 一覧に 2 つ以上あるときは、左端のつまみで並べ替えられる。
 * 広げた画像は「入力」の枠の中に出るので、隣の「出力」と見比べながら直せる。
 */
export function FileItem({
  name: fileName,
  kind,
  preview,
  info: badge,
  progress,
  error,
  sortable,
  onRemove,
}: {
  name: string;
  kind: LoadedFile['kind'];
  /** 画像のとき：元の画像の URL */
  preview?: string;
  /** 読み込みが済んだときに出す、ページ数などの情報 */
  info?: string;
  /**
   * 読み込みが済むまでの進みぐあい。active は、いま読み込んでいるところかどうか（そうでなければ順番待ち）。
   * value は、どこまで進んだか（0〜1）。分からないあいだは渡さない。
   * phase は、いまの工程の名前。変わったら、バーを 0 から動かし直す（前の工程の終わりから巻き戻るように見せない）。
   */
  progress?: { text: string; active: boolean; value?: number; phase?: string };
  /** 読めなかったとき：その理由。進みぐあいや情報の代わりに出す */
  error?: string;
  /** 並べ替えできるとき：行を動かすための情報。渡すと、左端につまみが出る */
  sortable?: SortableRow;
  onRemove: () => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  const id = useId();
  const Icon = kind === 'image' ? PhotoIcon : DocumentTextIcon;

  // 指で触れたときは出さない（重ねたままにできないので、押して広げるほうだけを使う）
  const track = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse') setPointer({ x: e.clientX, y: e.clientY });
  };

  const name = <span className="min-w-0 truncate text-sm font-medium">{fileName}</span>;

  return (
    <li
      ref={sortable?.setNodeRef}
      style={sortable?.style}
      // 動かしている行は、ほかの行の上に浮かせる
      className={`rounded-lg border bg-card ${sortable?.dragging ? 'relative z-20 shadow-lg' : ''}`}
    >
      {/* 画像のときは、名前と 2 行目を合わせた範囲のどこでも、重ねる・押すができる（× だけは別）。flow-root で、2 行目の下の余白もこの範囲に含める */}
      <div
        className={`relative flow-root has-[[data-slot=file-toggle]:hover]:bg-muted/60 ${open ? 'rounded-t-[calc(var(--radius-lg)-1px)]' : 'rounded-[calc(var(--radius-lg)-1px)]'}`}
      >
        <div className="flex items-center gap-2 py-1.5 pr-1.5 pl-3">
          {sortable && (
            <Button
              ref={sortable.setHandleRef}
              variant="ghost"
              size="icon-sm"
              // touch-none：指で動かすときに、ページが一緒にスクロールしないようにする
              className="relative z-10 -mr-1 -ml-1.5 cursor-grab touch-none text-muted-foreground active:cursor-grabbing"
              aria-label={t.reorder(fileName)}
              {...sortable.handleProps}
            >
              <GripVerticalIcon />
            </Button>
          )}
          {preview ? (
            <button
              type="button"
              data-slot="file-toggle"
              // 見えない面をカード全体に広げて、そこで操作を受ける
              className={`flex min-w-0 flex-1 items-center gap-2 text-left outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset ${open ? 'after:rounded-t-[calc(var(--radius-lg)-1px)]' : 'after:rounded-[calc(var(--radius-lg)-1px)]'}`}
              aria-expanded={open}
              aria-controls={id}
              onClick={() => {
                setOpen(!open);
                // 次に開いたときは、拡大していない状態から始める
                setZoomed(false);
                setPointer(null);
              }}
              onPointerEnter={track}
              onPointerMove={track}
              onPointerLeave={() => setPointer(null)}
            >
              <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              {name}
              <ChevronDownIcon
                className={`size-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>
          ) : (
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              {name}
            </div>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            className="relative z-10"
            aria-label={t.remove(fileName)}
            onClick={onRemove}
          >
            <XMarkIcon />
          </Button>
        </div>

        {/* 2 行目。読み込みが済んでも同じ場所に情報を出して、行の高さを変えない */}
        {error ? (
          <p className="mx-3 mb-2 flex min-h-4 items-start gap-1.5 text-xs text-destructive" role="alert">
            <ExclamationTriangleIcon className="mt-px size-3.5 shrink-0" aria-hidden="true" />
            {error}
          </p>
        ) : progress ? (
          <div className="mx-3 mb-2 flex h-4 items-center gap-2.5 text-xs text-muted-foreground">
            <p className="flex min-w-0 items-center gap-1.5" role={progress.active ? 'status' : undefined}>
              {progress.active && <Ripple className="size-4 shrink-0" aria-hidden="true" />}
              <span className="truncate">{progress.text}</span>
            </p>
            {/* いま読み込んでいる行だけ、どこまで進んだかをバーと数字で出す。2 行目の中に収めて、行の高さは変えない */}
            {progress.active && (
              <>
                <Progress
                  key={progress.phase}
                  className="min-w-10 flex-1"
                  value={progress.value === undefined ? null : progress.value * 100}
                  aria-label={progress.text}
                />
                {progress.value !== undefined && (
                  <span className="w-8 shrink-0 text-right tabular-nums" aria-hidden="true">
                    {Math.round(Math.min(1, Math.max(0, progress.value)) * 100)}%
                  </span>
                )}
              </>
            )}
          </div>
        ) : (
          badge && <p className="mx-3 mb-2 flex h-4 items-center text-xs text-muted-foreground">{badge}</p>
        )}
      </div>

      {preview && open && (
        // 拡大したときは、この枠の中で縦横に動かして見る
        <div id={id} className={`border-t p-2 ${zoomed ? 'max-h-[70svh] overflow-auto' : ''}`}>
          <button
            type="button"
            className={`block rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring ${zoomed ? 'w-[200%] cursor-zoom-out' : 'w-full cursor-zoom-in'}`}
            // 押すと何が起きるかは、名前で伝える（「押されている」の状態まで付けると、意味が逆に伝わる）
            aria-label={zoomed ? t.zoomOut : t.zoomIn}
            onClick={() => setZoomed(!zoomed)}
          >
            <img src={preview} alt={t.originalImage(fileName)} className="w-full rounded-md" />
          </button>
        </div>
      )}

      {preview &&
        pointer &&
        !open &&
        !sortable?.dragging &&
        createPortal(
          // カーソルの右下に出す。画面の右や下に寄っているときは、反対側に出してはみ出さないようにする
          <div
            className="pointer-events-none fixed z-50 rounded-lg border bg-popover p-1 shadow-lg"
            style={{
              left: pointer.x + (pointer.x > window.innerWidth / 2 ? -OFFSET : OFFSET),
              top: pointer.y + (pointer.y > window.innerHeight / 2 ? -OFFSET : OFFSET),
              transform: `translate(${pointer.x > window.innerWidth / 2 ? '-100%' : '0'}, ${pointer.y > window.innerHeight / 2 ? '-100%' : '0'})`,
            }}
            data-testid="image-hover-preview"
            aria-hidden="true"
          >
            <img
              src={preview}
              alt=""
              className="block max-h-[min(22rem,45svh)] max-w-[min(22rem,45vw)] rounded-md object-contain"
            />
          </div>,
          document.body,
        )}
    </li>
  );
}
