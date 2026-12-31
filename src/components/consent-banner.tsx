import { Button } from '@/components/ui/button';
import { setAnalytics, useAnalytics } from '@/analytics';
import { useI18n } from '@/i18n';

/**
 * 利用状況の計測（Google Analytics）への同意を尋ねる案内。同意を得てから計測する地域で、まだ選んでいない人にだけ出す。
 * どちらかを選ぶまで、何も送らない。選んだあとは出さず、設定のスイッチでいつでも変えられる。
 * 画面をふさがないように、下の隅に置く。2 つのボタンは同じ大きさにして、どちらも同じ手間で選べるようにする。
 */
export function ConsentBanner() {
  const { t } = useI18n();
  const state = useAnalytics();
  if (state !== 'ask') return null;

  return (
    <section
      aria-label={t.consent.label}
      className="fixed inset-x-4 bottom-4 z-40 flex animate-in flex-col gap-3 rounded-xl border bg-popover p-4 text-popover-foreground shadow-lg duration-300 fade-in slide-in-from-bottom-2 motion-reduce:animate-none sm:left-auto sm:w-88"
    >
      <p className="text-sm leading-6 [word-break:auto-phrase]">{t.consent.body}</p>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" size="sm" onClick={() => setAnalytics(false)}>
          {t.consent.decline}
        </Button>
        <Button size="sm" onClick={() => setAnalytics(true)}>
          {t.consent.allow}
        </Button>
      </div>
    </section>
  );
}
