import { ChevronDownIcon, DocumentTextIcon, PhotoIcon, XMarkIcon } from '@heroicons/react/16/solid';
import { useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';
import type { LoadedFile } from '@/process';

/** カーソルからプレビューまでの空き */
const OFFSET = 16;

/**
 * 読み込んだファイルの 1 行。
 * 画像は、マウスを重ねるとカーソルのそばに小さく表示し、押すとその場に広げて表示する。
 * 広げた画像は「元の文章」の枠の中に出るので、隣の「整えた文章」と見比べながら直せる。
 */
export function FileItem({ file, onRemove }: { file: LoadedFile; onRemove: () => void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  const id = useId();
  const Icon = file.kind === 'image' ? PhotoIcon : DocumentTextIcon;

  // 指で触れたときは出さない（重ねたままにできないので、押して広げるほうだけを使う）
  const track = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse') setPointer({ x: e.clientX, y: e.clientY });
  };

  const name = <span className="min-w-0 truncate text-sm font-medium">{file.name}</span>;

  return (
    <li className="rounded-lg border">
      <div className="flex items-center gap-2 py-1.5 pr-1.5 pl-3">
        {file.preview ? (
          <button
            type="button"
            className="-my-1 -ml-2 flex min-w-0 flex-1 items-center gap-2 rounded-md py-1 pl-2 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
            aria-expanded={open}
            aria-controls={id}
            onClick={() => {
              setOpen(!open);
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
        <Badge variant="secondary">{t.fileInfo(file)}</Badge>
        <Button variant="ghost" size="icon-sm" aria-label={t.remove(file.name)} onClick={onRemove}>
          <XMarkIcon />
        </Button>
      </div>

      {file.preview && open && (
        // 拡大したときは、この枠の中で縦横に動かして見る
        <div id={id} className={`border-t p-2 ${zoomed ? 'max-h-[70svh] overflow-auto' : ''}`}>
          <button
            type="button"
            className={`block rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring ${zoomed ? 'w-[200%] cursor-zoom-out' : 'w-full cursor-zoom-in'}`}
            aria-label={zoomed ? t.zoomOut : t.zoomIn}
            aria-pressed={zoomed}
            onClick={() => setZoomed(!zoomed)}
          >
            <img src={file.preview} alt={t.originalImage(file.name)} className="w-full rounded-md" />
          </button>
        </div>
      )}

      {file.preview &&
        pointer &&
        !open &&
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
              src={file.preview}
              alt=""
              className="block max-h-[min(22rem,45svh)] max-w-[min(22rem,45vw)] rounded-md object-contain"
            />
          </div>,
          document.body,
        )}
    </li>
  );
}
