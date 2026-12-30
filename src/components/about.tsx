import { ArrowTopRightOnSquareIcon } from '@heroicons/react/16/solid';
import { useId } from 'react';
import { languages, useI18n } from '@/i18n';
import { paths, REPOSITORY } from '@/urls';

const linkClass =
  'rounded-sm underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring';

/**
 * 道具の下に置く説明：何をするものか、できること、使い方、よくある質問。
 * 最初の画面は道具だけで埋まるので、下へスクロールすると出てくる。
 * 検索から来た人と検索エンジンに、このページが何のページかを文章で伝える。
 */
export function About() {
  const { lang, setLang, t } = useI18n();
  const about = t.about;
  const id = useId();
  return (
    <>
      <section className="border-t py-14 sm:py-20" aria-labelledby={`${id}-about`}>
        <div className="max-w-2xl">
          <h2 id={`${id}-about`} className="text-2xl font-semibold tracking-tight text-balance">
            {about.heading}
          </h2>
          {about.lead.map((text) => (
            <p key={text} className="mt-4 text-[15px] leading-7 text-muted-foreground">
              {text}
            </p>
          ))}
        </div>

        <h3 className="mt-14 font-semibold tracking-tight">{about.casesTitle}</h3>
        <ul className="mt-5 grid gap-x-10 gap-y-7 sm:grid-cols-2">
          {about.cases.map(([title, body]) => (
            <li key={title}>
              <h4 className="text-sm font-medium">{title}</h4>
              <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{body}</p>
            </li>
          ))}
        </ul>

        <h3 className="mt-14 font-semibold tracking-tight">{about.featuresTitle}</h3>
        <ul className="mt-5 grid gap-x-10 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
          {about.features.map(([title, body]) => (
            <li key={title}>
              <h4 className="text-sm font-medium">{title}</h4>
              <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{body}</p>
            </li>
          ))}
        </ul>

        <h3 className="mt-14 font-semibold tracking-tight">{about.stepsTitle}</h3>
        <ol className="mt-5 grid gap-x-10 gap-y-5 lg:grid-cols-3">
          {about.steps.map((text, index) => (
            <li key={text} className="flex gap-3">
              <span
                className="flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium tabular-nums"
                aria-hidden="true"
              >
                {index + 1}
              </span>
              <p className="text-sm leading-6 text-muted-foreground">{text}</p>
            </li>
          ))}
        </ol>

        <h3 className="mt-14 font-semibold tracking-tight">{about.rulesTitle}</h3>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">{about.rulesIntro}</p>
        {/* 紙面のようす → その扱い、の対応 */}
        <dl className="mt-5 divide-y border-y text-sm">
          {about.rules.map(([layout, handling]) => (
            <div key={layout} className="grid gap-x-10 gap-y-1 py-3 md:grid-cols-2">
              <dt className="font-medium">{layout}</dt>
              <dd className="leading-6 text-muted-foreground">{handling}</dd>
            </div>
          ))}
        </dl>

        <h3 className="mt-14 font-semibold tracking-tight">{about.faqTitle}</h3>
        <div className="mt-5 grid gap-x-10 gap-y-7 md:grid-cols-2">
          {about.faq.map(([question, answer]) => (
            <div key={question}>
              <h4 className="text-sm font-medium">{question}</h4>
              <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{answer}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t py-6 text-xs text-muted-foreground">
        <p>{about.license}</p>
        <nav className="flex flex-wrap items-center gap-x-5 gap-y-2">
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
    </>
  );
}
