import {
  ArrowRightIcon,
  ArrowTopRightOnSquareIcon,
  ArrowUpIcon,
  BackspaceIcon,
  Bars3BottomLeftIcon,
  DocumentMinusIcon,
  LockClosedIcon,
  Square2StackIcon,
  ViewfinderCircleIcon,
} from '@heroicons/react/16/solid';
import { useId, useRef, useState } from 'react';
import { Demo } from '@/components/demo';
import { LicensesDialog } from '@/components/licenses-dialog';
import { Button } from '@/components/ui/button';
import { Logo } from '@/components/logo';
import { Wordmark } from '@/components/wordmark';
import { faqOf } from '@/analytics';
import { languages, messagesOf, useI18n } from '@/i18n';
import { glideToTop } from '@/scroll';
import { AUTHOR_URL, pathOf, REPOSITORY, TOOL_ID, topics } from '@/urls';
import type { Topic } from '@/urls';

const linkClass =
  'rounded-sm underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring';

/** 「できること」の項目に添えるアイコン。並びと数は、文言（about.features）と同じ（テストで確かめている） */
export const featureIcons = [
  Bars3BottomLeftIcon,
  DocumentMinusIcon,
  BackspaceIcon,
  ViewfinderCircleIcon,
  Square2StackIcon,
  LockClosedIcon,
];

/**
 * 「アプリに戻る」を押したとき：最初の画面（道具）まで、なめらかに戻る。アドレスに # は付けない。
 * キーボードの続きがそこから始まるように、フォーカスも移す。スクリプトが動かないときは、ふつうのページ内リンクとして働く。
 */
function backToTool(event: React.MouseEvent) {
  const tool = document.getElementById(TOOL_ID);
  if (!tool) return;
  event.preventDefault();
  glideToTop();
  tool.focus({ preventScroll: true });
}

/** 説明の行の格子：左の列に見出し（冒頭の行ではロゴ）、右の列に中身。狭い画面では、縦に続く */
const rowClass = 'grid gap-x-12 gap-y-6 lg:grid-cols-[15rem_minmax(0,1fr)]';

/** 見出しを左、中身を右に置く 1 区画。狭い画面では、見出しの下に中身が続く。 */
function Row({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className={`${rowClass} border-t py-12`}>
      {/* 和文は、文節の切れ目で折り返す（対応しているブラウザだけ） */}
      <h3 className="font-semibold tracking-tight text-balance [word-break:auto-phrase]">{title}</h3>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/**
 * 道具の下に置く説明：何をするものか、できること、使い方、よくある質問。いちばん下に、ライセンスなどへのリンクを置く。
 * 最初の画面は道具だけで埋まるので、下へスクロールすると出てくる。
 * 検索から来た人と検索エンジンに、このページが何のページかを文章で伝える。
 */
export function About() {
  const { lang, setLang, topic, setTopic, t } = useI18n();
  const about = t.about;
  /** ほかの主題のページ（PDF・端末・文字認識のうち、いま開いていないもの）と、そこへ案内する言葉 */
  const others = topics
    .filter((value) => value !== topic)
    .map((value) => ({ topic: value, nav: messagesOf(lang, value).about.nav }));
  // ほかのページへ。押したときは読み込み直さずに切り替え（入力した内容を残すため）、いちばん上に戻る
  const toTopic = (next: Topic) => (event: React.MouseEvent) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    setTopic(next);
    glideToTop();
    document.getElementById(TOOL_ID)?.focus({ preventScroll: true });
  };
  const id = useId();
  const [licensesOpen, setLicensesOpen] = useState(false);
  const licenses = useRef<HTMLButtonElement>(null);
  return (
    // 説明とフッターをまとめて、スクロールが吸い付く 1 つの区切りにする（この中では、どこにでも止まれる）
    <div className="md:snap-start">
      {/* 道具の画面との境の線は、スクロールが吸い付かない狭い画面だけに引く（吸い付く幅では、画面の切り替わりが境になる） */}
      <section className="border-t md:border-t-0" aria-labelledby={`${id}-about`}>
        {/*
          何をするものか。下に続く行と同じ格子に載せる：左の列にロゴ、右の列に言葉と、入力と出力を見比べる例。
          左右に 2 つの塊を並べないので、高さがずれない。例の枠の幅は、下の行の中身とそろう
        */}
        <div className={`${rowClass} py-12`}>
          {/* ロゴ（元の図柄のまま、72px）と、アプリ本体に戻るボタン。狭い画面では、左右に並べる */}
          <div className="flex items-center justify-between gap-6 lg:flex-col lg:items-start lg:justify-start">
            <Logo className="size-18" />
            <Button asChild variant="outline">
              <a href={`#${TOOL_ID}`} onClick={backToTool}>
                <ArrowUpIcon data-icon="inline-start" aria-hidden="true" />
                {about.back}
              </a>
            </Button>
          </div>
          <div className="min-w-0">
            {/* 広い画面では、見出しの文字の上端がロゴの上端にそろうように、行の上の余白のぶん（6px）だけ引き上げる */}
            <h2
              id={`${id}-about`}
              className="text-xl font-semibold tracking-tight text-balance [word-break:auto-phrase] sm:text-2xl lg:-mt-1.5"
            >
              {about.heading}
            </h2>
            {/* 困りごと（左）と、それをどうするか（右）。下の例の「入力」「出力」と同じ並び */}
            <div className="mt-4 grid gap-x-10 gap-y-3 md:grid-cols-2">
              {about.lead.map((text) => (
                <p key={text} className="text-sm leading-6 text-muted-foreground">
                  {text}
                </p>
              ))}
            </div>
            <div className="mt-8">
              <Demo />
            </div>
          </div>
        </div>

        <Row title={about.casesTitle}>
          {/* 細い線で仕切った 2 × 2 のます目 */}
          <ul className="grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2">
            {about.cases.map(([title, body]) => (
              <li key={title} className="bg-background p-5">
                <h4 className="text-sm font-medium">{title}</h4>
                <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{body}</p>
              </li>
            ))}
          </ul>
          {/* ほかのページへの案内：どんなときのページか、そのページへのリンク */}
          <ul className="mt-5 flex flex-col gap-1.5 text-sm leading-6 text-muted-foreground">
            {others.map(({ topic: value, nav: [hint, link] }) => (
              <li key={value}>
                {hint}{' '}
                <a
                  className={`${linkClass} inline-flex items-center gap-1 font-medium text-foreground underline`}
                  href={pathOf(lang, value)}
                  onClick={toTopic(value)}
                >
                  {link}
                  <ArrowRightIcon className="size-3" aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        </Row>

        <Row title={about.featuresTitle}>
          <ul className="grid gap-x-10 gap-y-8 sm:grid-cols-2 xl:grid-cols-3">
            {about.features.map(([title, body], index) => {
              const Icon = featureIcons[index];
              return (
                <li key={title}>
                  <span
                    className="flex size-8 items-center justify-center rounded-md border bg-muted/50"
                    aria-hidden="true"
                  >
                    <Icon className="size-4" />
                  </span>
                  <h4 className="mt-3 text-sm font-medium">{title}</h4>
                  <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{body}</p>
                </li>
              );
            })}
          </ul>
        </Row>

        <Row title={about.stepsTitle}>
          <ol className="grid gap-x-10 gap-y-6 sm:grid-cols-3">
            {about.steps.map((text, index) => (
              <li key={text} className="flex gap-3 sm:flex-col">
                <span
                  className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground tabular-nums"
                  aria-hidden="true"
                >
                  {index + 1}
                </span>
                <p className="text-sm leading-6 text-muted-foreground">{text}</p>
              </li>
            ))}
          </ol>
        </Row>

        <Row title={about.rulesTitle}>
          <p className="max-w-2xl text-sm leading-6 text-muted-foreground">{about.rulesIntro}</p>
          {/* 紙面のようす → その扱い、の対応 */}
          <dl className="mt-5 divide-y border-y text-sm">
            {about.rules.map(([layout, handling]) => (
              <div key={layout} className="grid gap-x-10 gap-y-1 py-3 md:grid-cols-2">
                <dt className="font-medium">{layout}</dt>
                <dd className="leading-6 text-muted-foreground">{handling}</dd>
              </div>
            ))}
          </dl>
        </Row>

        <Row title={about.faqTitle}>
          <div className="grid gap-x-10 gap-y-7 md:grid-cols-2">
            {faqOf(t).map(([question, answer]) => (
              <div key={question}>
                <h4 className="text-sm font-medium">{question}</h4>
                <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{answer}</p>
              </div>
            ))}
          </div>
        </Row>
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-x-10 gap-y-6 border-t py-10">
        <p className="flex items-center gap-2">
          {/* 文字の上下の中心（大文字の高さの真ん中）は行の中心より少し下にあるので、アイコンを 0.5px 下げてそろえる */}
          <Logo className="size-[19px] translate-y-[0.5px]" />
          {/* 選択したときの色は、名前も、あいだの空白も、作者名も、この行の高さにそろえる
              （ワードマークが自分で切る範囲を上下に広げておき、行の箱で切る） */}
          <span className="[clip-path:inset(0)]">
            {/* 名前は、元の図柄と同じ組みのワードマーク（大文字の高さが約 11px）。作者名とは基線でそろう */}
            <Wordmark className="text-[22px] [--wordmark-highlight:-2em_0]" />
            {/* 名前と作者名のあいだは、空白 1 つを 4px 広げて空ける（余白で空けると、続けて選択したときに、色が途切れる） */}
            <span className="[word-spacing:4px]"> </span>
            <span className="text-xs text-muted-foreground">
              by{' '}
              {/* 作者名から、作者の GitHub のページを開く。フォーカスは、枠ではなく、下線と色で示す
                  （この行は、選択の色をそろえるために行の箱で切ってあるので、外側に描く枠は欠けてしまう） */}
              <a
                className="underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:text-foreground focus-visible:underline"
                href={AUTHOR_URL}
                target="_blank"
                rel="noreferrer"
              >
                Daishin Sakuma
              </a>
            </span>
          </span>
        </p>
        <nav className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
          {/* 読み終えたところからも、アプリ本体に戻れるようにする */}
          <a className={`${linkClass} inline-flex items-center gap-1`} href={`#${TOOL_ID}`} onClick={backToTool}>
            <ArrowUpIcon className="size-3" aria-hidden="true" />
            {about.back}
          </a>
          {others.map(({ topic: value, nav: [, link] }) => (
            <a key={value} className={linkClass} href={pathOf(lang, value)} onClick={toTopic(value)}>
              {link}
            </a>
          ))}
          {/* このアプリと、使っている部品・アイコン・書体のライセンス表記を開く */}
          <button ref={licenses} type="button" className={linkClass} onClick={() => setLicensesOpen(true)}>
            {t.licenses}
          </button>
          <a
            className={`${linkClass} inline-flex items-center gap-1`}
            href={REPOSITORY}
            target="_blank"
            rel="noreferrer"
          >
            {about.source}
            <ArrowTopRightOnSquareIcon className="size-3" aria-hidden="true" />
          </a>
          {/* ほかの言語のページへのリンク。押したときは読み込み直さずに切り替える（入力した内容を残すため） */}
          {languages
            .filter(({ value }) => value !== lang)
            .map(({ value, label }) => (
              <a
                key={value}
                className={linkClass}
                href={pathOf(value, topic)}
                hrefLang={value}
                lang={value}
                onClick={(e) => {
                  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                  e.preventDefault();
                  setLang(value);
                }}
              >
                {label}
              </a>
            ))}
        </nav>
      </footer>
      <LicensesDialog open={licensesOpen} onOpenChange={setLicensesOpen} returnFocusTo={licenses} />
    </div>
  );
}
