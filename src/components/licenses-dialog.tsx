import { ArrowTopRightOnSquareIcon, ScaleIcon } from '@heroicons/react/16/solid';
import licenseText from '../../LICENSE?raw';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useI18n } from '@/i18n';
import { notices } from '@/licenses';

/** このアプリのライセンスと、使っているコンポーネント・アイコン・書体などのライセンス表記。 */
export function LicensesDialog() {
  const { lang, t } = useI18n();
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="text-muted-foreground">
          <ScaleIcon data-icon="inline-start" />
          {t.licenses}
        </Button>
      </DialogTrigger>
      <DialogContent className="gap-0 p-0 sm:max-w-2xl" closeLabel={t.close}>
        <DialogHeader className="border-b p-5 pr-12">
          <DialogTitle>{t.licenses}</DialogTitle>
          <DialogDescription>{t.licensesIntro}</DialogDescription>
        </DialogHeader>
        <div className="max-h-[65vh] overflow-y-auto">
          <div className="flex flex-col gap-6 p-5">
            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-medium">Pastable</h3>
              <pre lang="en" className="rounded-lg border bg-muted/50 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap text-muted-foreground">
                {licenseText.trim()}
              </pre>
            </section>
            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-medium">{t.thirdParty}</h3>
              <ul className="divide-y rounded-lg border">
                {notices.map((n) => (
                  <li key={n.name} className="flex flex-col gap-1 p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={n.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-sm font-medium underline-offset-4 hover:underline"
                      >
                        {n.name}
                        <ArrowTopRightOnSquareIcon className="size-3 text-muted-foreground" aria-hidden="true" />
                      </a>
                      <Badge variant="secondary">{n.license}</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {n.use[lang]} · {n.copyright}
                    </p>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">
                {t.fullTextBefore}
                <a
                  href={`${import.meta.env.BASE_URL}third-party-licenses.txt`}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-foreground underline underline-offset-4"
                >
                  third-party-licenses.txt
                </a>
                {t.fullTextAfter}
              </p>
            </section>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
