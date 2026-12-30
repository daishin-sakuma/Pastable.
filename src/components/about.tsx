import {
  ArrowTopRightOnSquareIcon,
  ArrowTurnDownLeftIcon,
  BackspaceIcon,
  Bars3BottomLeftIcon,
  DocumentMinusIcon,
  LockClosedIcon,
  Square2StackIcon,
  ViewfinderCircleIcon,
} from '@heroicons/react/16/solid';
import { useId, useRef, useState } from 'react';
import { LicensesDialog } from '@/components/licenses-dialog';
import { Logo } from '@/components/logo';
import { languages, useI18n } from '@/i18n';
import { paths, REPOSITORY } from '@/urls';

const linkClass =
  'rounded-sm underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring';

/** 「できること」の項目に添えるアイコン。並びは、文言（about.features）の並びと同じ */
const featureIcons = [
  Bars3BottomLeftIcon,
  DocumentMinusIcon,
  BackspaceIcon,
  ViewfinderCircleIcon,
  Square2StackIcon,
  LockClosedIcon,
];

/** 見出しを左、中身を右に置く 1 区画。狭い画面では、見出しの下に中身が続く。 */
function Row({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-x-12 gap-y-6 border-t py-12 lg:grid-cols-[13rem_minmax(0,1fr)]">
      {/* 和文は、文節の切れ目で折り返す（対応しているブラウザだけ） */}
      <h3 className="font-semibold tracking-tight text-balance [word-break:auto-phrase]">{title}</h3>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/**
 * 整形の例。PDF からコピーしたままの文章（入力）と、整えたあとの文章（出力）を上下に並べ、あいだにロゴを置く。
 * 出力は、入力を実際に整形した結果と同じ（テストで確かめている）。
 */
function Demo() {
  const { t } = useI18n();
  const { label, before, after } = t.about.demo;
  const caption = 'text-xs font-medium text-muted-foreground';
  return (
    <figure className="rounded-xl border bg-card" aria-label={label}>
      <div className="p-5 sm:p-6">
        <p className={caption}>{t.original}</p>
        <p className="mt-3 text-sm leading-7">
          {before.map((line, index) => (
            <span key={index} className="flex min-h-7 items-center gap-1.5 whitespace-pre">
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
      <div className="relative border-t">
        <Logo className="absolute top-0 left-1/2 size-9 -translate-x-1/2 -translate-y-1/2 rounded-[30%] ring-4 ring-card" />
      </div>
      <div className="p-5 pt-7 sm:p-6 sm:pt-8">
        <p className={caption}>{t.cleaned}</p>
        <p className="mt-3 text-sm leading-7 whitespace-pre-wrap">{after}</p>
      </div>
    </figure>
  );
}

/**
 * 道具の下に置く説明：何をするものか、できること、使い方、よくある質問。いちばん下に、ライセンスなどへのリンクを置く。
 * 最初の画面は道具だけで埋まるので、下へスクロールすると出てくる。
 * 検索から来た人と検索エンジンに、このページが何のページかを文章で伝える。
 */
export function About() {
  const { lang, setLang, t } = useI18n();
  const about = t.about;
  const id = useId();
  const [licensesOpen, setLicensesOpen] = useState(false);
  const licenses = useRef<HTMLButtonElement>(null);
  return (
    <>
      <section className="border-t" aria-labelledby={`${id}-about`}>
        {/* 何をするものか。左に言葉、右に例 */}
        <div className="grid items-center gap-x-16 gap-y-10 py-16 sm:py-20 lg:grid-cols-2">
          <div>
            <Logo className="size-11" />
            <h2
              id={`${id}-about`}
              className="mt-6 text-2xl font-semibold tracking-tight text-balance [word-break:auto-phrase] sm:text-3xl sm:leading-10"
            >
              {about.heading}
            </h2>
            {about.lead.map((text) => (
              <p key={text} className="mt-4 text-[15px] leading-7 text-muted-foreground">
                {text}
              </p>
            ))}
          </div>
          <Demo />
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
            {about.faq.map(([question, answer]) => (
              <div key={question}>
                <h4 className="text-sm font-medium">{question}</h4>
                <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{answer}</p>
              </div>
            ))}
          </div>
        </Row>
      </section>

      <footer className="flex flex-wrap items-end justify-between gap-x-10 gap-y-6 border-t py-10">
        <div>
          <p className="flex items-center gap-2 font-semibold tracking-tight">
            <Logo className="size-[19px]" />
            Pastable
          </p>
          <p className="mt-2 text-xs text-muted-foreground">{about.license}</p>
        </div>
        <nav className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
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
                href={paths[value]}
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
    </>
  );
}
