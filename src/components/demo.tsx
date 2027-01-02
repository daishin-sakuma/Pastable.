import { ArrowTurnDownLeftIcon } from '@heroicons/react/16/solid';
import { useEffect, useRef, useState } from 'react';
import { Logo } from '@/components/logo';
import { useI18n } from '@/i18n';

/** 指で触れたとき、これだけ横に動いたら「境目を動かしている」とみなす（px）。それまでは、縦のスクロールかもしれない */
const SLOP = 6;
/** マウスを枠に乗せてから、これだけのあいだは、境目をマウスの位置までなめらかに寄せる（ms）。そのあとは、そのまま付いていく */
const APPROACH = 250;
/** 境目の、はじめの位置（枠の左端から何 % か） */
const REST = 50;

const clamp = (value: number) => Math.min(100, Math.max(0, value));

/** 動かしているあいだ、指やマウスが枠の外へ出ても追い続ける。追えなくても（すでに離れた指など）、動かすことはできる。 */
function capture(target: Element, pointerId: number) {
  try {
    target.setPointerCapture?.(pointerId);
  } catch {
    // そのまま続ける
  }
}

/**
 * 整形の例。PDF や端末からコピーしたままの文章（入力）と、整えたあとの文章（出力）を同じ場所に重ね、
 * 境目を左右に動かして見比べる。境目の左が入力、右が出力。つまみはロゴで、見出しの行に置く。
 * マウスでは、枠の上に乗せるだけで、境目がマウスに付いて動く（押さなくてよい）。乗せただけなら、マウスが枠から離れると、
 * 境目は、もとの位置（はじめはまんなか）へなめらかに戻る。
 * 押す・押したまま引く（枠の外へ出ても、追い続ける）と、離した場所に境目を置ける。置いた境目は、そこにとどまる
 * （マウスが枠から離れるまでは、乗せているだけでは動かない。次に乗せて離れたときも、置いた場所へ戻る）。
 * 指では横になぞると動く（縦になぞるとページが動く）。軽く触れると、そこへ動く。指やキーで動かした境目も、そこにとどまる。
 * つまみにフォーカスを置けば、← → と Home・End でも動かせる。
 * 出力は、入力を実際に整形した結果と同じ（テストで確かめている）。
 */
export function Demo() {
  const { t } = useI18n();
  const { label, slider, mono, before, after } = t.about.demo;
  /** 境目の位置。枠の左端から何 % か */
  const [position, setPosition] = useState(REST);
  const [dragging, setDragging] = useState(false);
  /** マウスが枠の上にあるか。approach は乗せた直後（境目を寄せているところ）、follow はそのあと（そのまま付いていく） */
  const [hover, setHover] = useState<'approach' | 'follow' | null>(null);
  const approach = useRef(0);
  /** マウスが枠から離れたときに、境目が戻る位置。はじめはまんなか。押す・引く・指・キーで境目を置くと、そこになる */
  const rest = useRef(REST);
  /** マウスで押して（引いて）境目を置いたあとか。置いたあとは、マウスが枠から離れるまで、乗せているだけでは動かさない */
  const placed = useRef(false);
  const frame = useRef<HTMLElement>(null);
  const gesture = useRef<{ id: number; x: number; y: number; active: boolean } | null>(null);
  /** 一度でも触ったか。触ったあとは、勝手に動かさない */
  const touched = useRef(false);

  /** 境目を、その場所へ動かす。place のときは、そこに置く（マウスが離れても、そこへ戻る） */
  const moveTo = (clientX: number, place = false) => {
    const box = frame.current?.getBoundingClientRect();
    if (!box?.width) return;
    const next = clamp(((clientX - box.left) / box.width) * 100);
    if (place) rest.current = next;
    setPosition(next);
  };
  const end = () => {
    gesture.current = null;
    setDragging(false);
  };

  // 初めて画面に入ったときに、境目を一度だけ左へ寄せて戻す（動かせることを伝える）。動きを減らす設定のときはしない
  useEffect(() => {
    const node = frame.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    let timer: number | undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        if (touched.current) return;
        setPosition(30);
        timer = window.setTimeout(() => {
          if (!touched.current) setPosition(REST);
        }, 900);
      },
      { threshold: 0.8 },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => () => window.clearTimeout(approach.current), []);

  const caption = 'text-xs font-medium text-muted-foreground';
  // 引いているあいだと、マウスを乗せているあいだは、指やマウスにそのまま付いていく。
  // マウスを乗せた直後は、離れたところにある境目を、短くなめらかに寄せる。
  // それ以外（軽く触れた場所へ動く・キーで動かす）は、なめらかに動かす
  const glide =
    dragging || hover === 'follow'
      ? ''
      : `transition-[clip-path,left] ease-out motion-reduce:transition-none ${hover ? 'duration-200' : 'duration-500'}`;
  const layer = `col-start-1 row-start-1 p-5 ${glide}`;
  return (
    <figure
      ref={frame}
      className="relative grid cursor-ew-resize touch-pan-y overflow-hidden rounded-xl border bg-card select-none"
      aria-label={label}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        touched.current = true;
        // 指のときは、横になぞり始めるまで待つ
        const active = e.pointerType !== 'touch';
        gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, active };
        if (!active) return;
        capture(e.currentTarget, e.pointerId);
        setDragging(true);
        moveTo(e.clientX, true);
      }}
      onPointerEnter={(e) => {
        if (e.pointerType !== 'mouse' || gesture.current) return;
        touched.current = true;
        placed.current = false;
        setHover('approach');
        window.clearTimeout(approach.current);
        approach.current = window.setTimeout(() => setHover((now) => now && 'follow'), APPROACH);
        moveTo(e.clientX);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== 'mouse') return;
        window.clearTimeout(approach.current);
        setHover(null);
        // 押したまま枠の外へ出ただけのときは、離すまで追い続ける
        if (gesture.current) return;
        // マウスが離れたら、境目を、もとの位置（はじめはまんなか。置いたあとは、置いた場所）へなめらかに戻す
        placed.current = false;
        setPosition(rest.current);
      }}
      onPointerMove={(e) => {
        const g = gesture.current;
        // マウスは、押していなくても、乗せているだけで境目が付いていく
        if (!g && e.pointerType === 'mouse') {
          // 押して置いたあとは、枠から離れるまで、そこにとどめる
          if (placed.current) return;
          touched.current = true;
          if (!hover) setHover('follow');
          moveTo(e.clientX);
          return;
        }
        if (g?.id !== e.pointerId) return;
        if (!g.active) {
          const dx = Math.abs(e.clientX - g.x);
          if (dx < SLOP || dx <= Math.abs(e.clientY - g.y)) return;
          g.active = true;
          capture(e.currentTarget, e.pointerId);
          setDragging(true);
        }
        moveTo(e.clientX, true);
      }}
      onPointerUp={(e) => {
        const g = gesture.current;
        if (g?.id !== e.pointerId) return;
        // 指で軽く触れただけのときは、そこへ境目を動かす
        if (!g.active && Math.hypot(e.clientX - g.x, e.clientY - g.y) < SLOP) moveTo(e.clientX, true);
        end();
        // マウスで置いた境目は、離した場所にとどめる（枠の外で離したときも）
        if (e.pointerType === 'mouse') placed.current = true;
      }}
      onPointerCancel={end}
    >
      {/* 入力：境目より左だけを見せる */}
      <div className={`${layer} bg-muted/50`} style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}>
        <p className={caption}>{t.original}</p>
        {/* 端末からコピーした文章は、等幅の書体で出す（行頭の空白と折り返しの位置が、端末で見たとおりにそろう） */}
        <p className={`mt-3 leading-6 ${mono ? 'font-mono text-xs' : 'text-sm'}`}>
          {before.map((line, index) => (
            <span key={index} className="flex min-h-6 items-center gap-1.5 whitespace-pre">
              {/* ページ番号（数字と記号だけの行）は、取り除かれるものとして薄く出す */}
              <span className={/\p{L}/u.test(line) ? undefined : 'text-muted-foreground'}>{line}</span>
              {/* 行の終わりごとに入っている改行 */}
              {index < before.length - 1 && (
                <ArrowTurnDownLeftIcon className="size-3 shrink-0 text-muted-foreground/60" aria-hidden="true" />
              )}
            </span>
          ))}
        </p>
      </div>

      {/* 境目。つまみはロゴ */}
      <div
        role="slider"
        tabIndex={0}
        className={`group absolute inset-y-0 z-10 w-9 -translate-x-1/2 outline-none ${glide}`}
        style={{ left: `${position}%` }}
        aria-label={slider}
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(position)}
        aria-valuetext={`${Math.round(position)}%`}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 10 : 5;
          const next =
            e.key === 'ArrowLeft' || e.key === 'ArrowDown'
              ? position - step
              : e.key === 'ArrowRight' || e.key === 'ArrowUp'
                ? position + step
                : e.key === 'Home'
                  ? 0
                  : e.key === 'End'
                    ? 100
                    : null;
          if (next === null) return;
          e.preventDefault();
          touched.current = true;
          rest.current = clamp(next);
          setPosition(rest.current);
        }}
      >
        <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-foreground/25" />
        {/* つまみは、文字に重ならないように、「入力」「出力」の見出しの行に置く */}
        <Logo className="absolute top-2.5 left-0 size-9 rounded-[30%] group-focus-visible:ring-2 group-focus-visible:ring-ring group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-card" />
      </div>

      {/* 出力：境目より右だけを見せる */}
      <div className={layer} style={{ clipPath: `inset(0 0 0 ${position}%)` }}>
        <p className={`${caption} text-right`}>{t.cleaned}</p>
        <p className="mt-3 text-sm leading-6 whitespace-pre-wrap">{after}</p>
      </div>
    </figure>
  );
}
