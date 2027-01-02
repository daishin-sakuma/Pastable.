import { ArrowTurnDownLeftIcon } from '@heroicons/react/16/solid';
import { useEffect, useRef, useState } from 'react';
import { Logo } from '@/components/logo';
import { useI18n } from '@/i18n';

/** 指で触れたとき、これだけ横に動いたら「境目を動かしている」とみなす（px）。それまでは、縦のスクロールかもしれない */
const SLOP = 6;
/**
 * 境目は、行き先を「ばね」で追いかける（行き過ぎない強さのばね）。行き先が変わっても、速さが途切れないので、
 * 動き出しも止まり方もなめらかになる。数は、ばねの強さ（1 秒あたり。大きいほど、速く追い付く）。
 * マウスを乗せたときは、はじめはゆっくり寄せ（FOLLOW_FROM）、FOLLOW_RAMP ミリ秒かけて、マウスにぴったり付いていく強さ（FOLLOW_TO）にする。
 * マウスが離れて戻るとき、軽く触れた場所やキーで動かした場所へ行くときは、ゆったり動かす（SETTLE）。
 */
const FOLLOW_FROM = 12;
const FOLLOW_TO = 36;
const FOLLOW_RAMP = 400;
const SETTLE = 9;
/** 境目の、はじめの位置（枠の左端から何 % か） */
const REST = 50;

const clamp = (value: number) => Math.min(100, Math.max(0, value));

/**
 * 境目を、自分で置いたことがあるか（マウスで押す・引く、指でなぞる・触れる）。
 * 一度でも置いた人には、それからあとは、マウスを乗せただけでは動かさない（置いた境目が、乗せるたびに動くとわずらわしい）。
 * ページを開いているあいだ、覚えておく（ページを移って例が出し直されても、引き継ぐ）。開き直すと、はじめに戻る。
 */
let placedByHand = false;

/** 境目を自分で置いたことを、忘れる（テスト用）。 */
export function forgetPlacing() {
  placedByHand = false;
}

/** 動かしているあいだ、指やマウスが枠の外へ出ても追い続ける。追えなくても（すでに離れた指など）、動かすことはできる。 */
function capture(target: Element, pointerId: number) {
  try {
    target.setPointerCapture?.(pointerId);
  } catch {
    // そのまま続ける
  }
}

/**
 * 境目を見せる位置。行き先（target）を、ばねで追いかける。
 * snap のあいだ（押して引いているあいだ）は、追いかけずに、行き先そのものを返す。動きを減らす設定のときも、すぐに行き先へ移す。
 * following.current は、マウスを乗せて付いていかせ始めた時刻（乗せていないときは null）。
 */
function useGlide(target: number, snap: boolean, following: { current: number | null }): number {
  const [shown, setShown] = useState(target);
  /** x は今の位置、v は速さ（1 秒あたり）、frame は次のコマの予約、last は前のコマの時刻 */
  const motion = useRef({ x: target, v: 0, target, frame: 0, last: 0 });

  useEffect(() => {
    const m = motion.current;
    m.target = target;
    const still =
      snap ||
      typeof requestAnimationFrame !== 'function' ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (still) {
      if (m.frame) cancelAnimationFrame(m.frame);
      m.frame = 0;
      m.x = target;
      m.v = 0;
      setShown(target);
      return;
    }
    if (m.frame || (m.x === target && m.v === 0)) return;
    m.last = performance.now();
    const step = () => {
      const now = performance.now();
      // タブが裏にあったあとなどは、コマのあいだが長く空く。一度に進めすぎない
      const dt = Math.min(0.064, (now - m.last) / 1000);
      m.last = now;
      const since = following.current;
      const w =
        since === null ? SETTLE : FOLLOW_FROM + (FOLLOW_TO - FOLLOW_FROM) * Math.min(1, (now - since) / FOLLOW_RAMP);
      // 行き過ぎない強さのばね（臨界減衰）の、このコマのぶんの動き。式どおりに進めるので、コマが粗くても暴れない
      const y = m.x - m.target;
      const c = m.v + w * y;
      const e = Math.exp(-w * dt);
      m.x = m.target + (y + c * dt) * e;
      m.v = (m.v - w * c * dt) * e;
      if (Math.abs(m.x - m.target) < 0.02 && Math.abs(m.v) < 0.5) {
        m.x = m.target;
        m.v = 0;
        m.frame = 0;
      } else {
        m.frame = requestAnimationFrame(step);
      }
      setShown(m.x);
    };
    m.frame = requestAnimationFrame(step);
  }, [target, snap, following]);

  useEffect(() => {
    const m = motion.current;
    return () => {
      if (m.frame) cancelAnimationFrame(m.frame);
      m.frame = 0;
    };
  }, []);

  // 勢いが付いていると、端の少し先まで行くことがある。枠の外へは出さない
  return snap ? target : clamp(shown);
}

/**
 * 整形の例。PDF や端末からコピーしたままの文章（入力）と、整えたあとの文章（出力）を同じ場所に重ね、
 * 境目を左右に動かして見比べる。境目の左が入力、右が出力。つまみはロゴで、見出しの行に置く。
 * マウスでは、枠の上に乗せるだけで、境目がマウスに付いて動く（押さなくてよい）。乗せただけなら、マウスが枠から離れると、
 * 境目は、もとの位置（はじめはまんなか）へなめらかに戻る。寄っていくときも、戻るときも、ばねで追いかける（useGlide）。
 * 押す・押したまま引く（枠の外へ出ても、追い続ける）と、離した場所に境目を置ける。置いた境目は、そこにとどまる。
 * 一度でも自分で置いたら、それからあとは、マウスを乗せただけでは動かない（押す・引くでだけ動く。placedByHand）。
 * 指では横になぞると動く（縦になぞるとページが動く）。軽く触れると、そこへ動く。指やキーで動かした境目も、そこにとどまる。
 * つまみにフォーカスを置けば、← → と Home・End でも動かせる。
 * 出力は、入力を実際に整形した結果と同じ（テストで確かめている）。
 */
export function Demo() {
  const { t } = useI18n();
  const { label, slider, mono, before, after } = t.about.demo;
  /** 境目の行き先。枠の左端から何 % か（見せる位置は、これを追いかける shown） */
  const [position, setPosition] = useState(REST);
  const [dragging, setDragging] = useState(false);
  /** マウスを乗せて、境目を付いていかせ始めた時刻。乗せていないときは null */
  const following = useRef<number | null>(null);
  /** 境目を見せる位置。引いているあいだは、指やマウスにそのまま付いていく。それ以外は、行き先をなめらかに追いかける */
  const shown = useGlide(position, dragging, following);
  /** マウスを乗せただけのあと、枠から離れたときに、境目が戻る位置。はじめはまんなか。キーで動かすと、そこになる */
  const rest = useRef(REST);
  const frame = useRef<HTMLElement>(null);
  const gesture = useRef<{ id: number; x: number; y: number; active: boolean } | null>(null);
  /** 一度でも触ったか。触ったあとは、勝手に動かさない */
  const touched = useRef(false);

  /** 境目を、その場所へ動かす。place のときは、そこに置く（マウスが離れても、そこへ戻る） */
  const moveTo = (clientX: number, place = false) => {
    const box = frame.current?.getBoundingClientRect();
    if (!box?.width) return;
    const next = clamp(((clientX - box.left) / box.width) * 100);
    if (place) {
      rest.current = next;
      placedByHand = true;
    }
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

  const caption = 'text-xs font-medium text-muted-foreground';
  const layer = 'col-start-1 row-start-1 p-5';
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
        // 一度でも自分で置いた人には、乗せただけでは動かさない
        if (e.pointerType !== 'mouse' || gesture.current || placedByHand) return;
        touched.current = true;
        following.current = performance.now();
        moveTo(e.clientX);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== 'mouse') return;
        following.current = null;
        // 押したまま枠の外へ出ただけのときは、離すまで追い続ける。自分で置いた境目は、そこにとどめる
        if (gesture.current || placedByHand) return;
        // 乗せただけのマウスが離れたら、境目を、もとの位置（はじめはまんなか）へなめらかに戻す
        setPosition(rest.current);
      }}
      onPointerMove={(e) => {
        const g = gesture.current;
        // マウスは、押していなくても、乗せているだけで境目が付いていく（一度でも自分で置いた人には、付いていかせない）
        if (!g && e.pointerType === 'mouse') {
          if (placedByHand) return;
          touched.current = true;
          following.current ??= performance.now();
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
      }}
      onPointerCancel={end}
    >
      {/* 入力：境目より左だけを見せる */}
      <div className={`${layer} bg-muted/50`} style={{ clipPath: `inset(0 ${100 - shown}% 0 0)` }}>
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
        className="group absolute inset-y-0 z-10 w-9 -translate-x-1/2 outline-none"
        style={{ left: `${shown}%` }}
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
      <div className={layer} style={{ clipPath: `inset(0 0 0 ${shown}%)` }}>
        <p className={`${caption} text-right`}>{t.cleaned}</p>
        <p className="mt-3 text-sm leading-6 whitespace-pre-wrap">{after}</p>
      </div>
    </figure>
  );
}
