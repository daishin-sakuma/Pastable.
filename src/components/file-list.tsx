import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  pointerWithin,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import type { CollisionDetection, Modifier, UniqueIdentifier } from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import type { ReactNode } from 'react';
import { useI18n } from '@/i18n';

/** 並べ替えできる行に渡す、行を動かすための情報。 */
export interface SortableRow {
  setNodeRef: (element: HTMLElement | null) => void;
  setHandleRef: (element: HTMLElement | null) => void;
  /** つまみ（行を動かすボタン）に付ける属性とイベント */
  handleProps: React.HTMLAttributes<HTMLElement>;
  style: React.CSSProperties;
  /** いま動かしている行かどうか */
  dragging: boolean;
}

/**
 * どの行の位置へ動かすかの決め方。マウスや指では、カーソルが乗っている行にする
 * （画像を広げた背の高い行でも、つまみを隣の行まで動かせば入れ替わる）。
 * キーボードではカーソルがないので、動かしている行の中心にいちばん近い行にする。
 */
const collision: CollisionDetection = (args) => {
  const under = pointerWithin(args);
  return under.length ? under : closestCenter(args);
};

/** 行は上下にだけ動かす。 */
const verticalOnly: Modifier = ({ transform }) => ({ ...transform, x: 0 });

function Row({ id, children }: { id: number; children: (row: SortableRow) => ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id,
  });
  return children({
    setNodeRef,
    setHandleRef: setActivatorNodeRef,
    handleProps: { ...attributes, ...listeners },
    // 高さの違う行が混ざるので、伸び縮みはさせずに位置だけを動かす
    style: { transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined, transition },
    dragging: isDragging,
  });
}

/**
 * 並べ替えできる一覧。行のつまみをドラッグするか、つまみにフォーカスして
 * スペース（または Enter）→ 矢印キー → スペースで、行を上下に動かせる。
 * 行が 1 つだけのときは並べ替えるものがないので、つまみを出さない（render の第 2 引数が undefined になる）。
 */
export function FileList<T extends { id: number; name: string }>({
  items,
  onMove,
  render,
}: {
  items: readonly T[];
  /** from の行を、to の行の位置へ動かす */
  onMove: (from: number, to: number) => void;
  render: (item: T, row: SortableRow | undefined) => ReactNode;
}) {
  const { t } = useI18n();
  const sensors = useSensors(
    // 少し動かしてから始める（つまみを押しただけでは動かさない）
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const sortable = items.length > 1;
  const nameOf = (id: UniqueIdentifier) => items.find((item) => item.id === id)?.name ?? '';
  const positionOf = (id: UniqueIdentifier) => items.findIndex((item) => item.id === id) + 1;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      modifiers={[verticalOnly]}
      onDragEnd={({ active, over }) => {
        if (over && active.id !== over.id) onMove(Number(active.id), Number(over.id));
      }}
      // 読み上げソフトに伝える言葉を、画面の言語に合わせる
      accessibility={{
        screenReaderInstructions: { draggable: t.reorderHelp },
        announcements: {
          onDragStart: ({ active }) => t.reorderPicked(nameOf(active.id), positionOf(active.id), items.length),
          onDragOver: ({ active, over }) =>
            over ? t.reorderMoved(nameOf(active.id), positionOf(over.id), items.length) : undefined,
          onDragEnd: ({ active, over }) =>
            t.reorderDropped(nameOf(active.id), positionOf(over ? over.id : active.id), items.length),
          onDragCancel: ({ active }) => t.reorderCancelled(nameOf(active.id)),
        },
      }}
    >
      <SortableContext items={items.map((item) => item.id)} strategy={verticalListSortingStrategy}>
        <ul className="flex flex-col gap-2">
          {items.map((item) =>
            sortable ? (
              <Row key={item.id} id={item.id}>
                {(row) => render(item, row)}
              </Row>
            ) : (
              render(item, undefined)
            ),
          )}
        </ul>
      </SortableContext>
    </DndContext>
  );
}
