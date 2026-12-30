import { ChevronRightIcon, Cog6ToothIcon, ScaleIcon } from '@heroicons/react/16/solid';
import { useId, useRef, useState } from 'react';
import { LicensesDialog } from '@/components/licenses-dialog';
import { useTheme } from '@/components/theme-provider';
import type { Theme } from '@/components/theme-provider';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Switch } from '@/components/ui/switch';
import type { CjkSpaceMode, Options } from '@/core';
import { languages, useI18n } from '@/i18n';
import type { Lang } from '@/i18n';

const toggles = ['keepIndent', 'keepBlankLines', 'stripHeaderFooter', 'dehyphenate'] as const;

const headingClass = 'text-xs font-medium text-muted-foreground';
const rowClass = 'flex min-h-7 items-center justify-between gap-4';

/**
 * 設定。文章の整え方、画面の言語とテーマ、ライセンスの表示をまとめてある。
 * 入・切のものはスイッチで、いくつかから選ぶものは横に並んだ切り替えで示す。変えた結果はすぐ画面に出る。
 */
export function SettingsMenu({ options, onChange }: { options: Options; onChange: (next: Options) => void }) {
  const { lang, setLang, t } = useI18n();
  const { theme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const [licensesOpen, setLicensesOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button ref={trigger} variant="ghost" size="icon" aria-label={t.options}>
            <Cog6ToothIcon />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          sideOffset={8}
          collisionPadding={12}
          // 狭い画面では、画面の端から少し離れたところまでに収める
          className="w-[22rem] max-w-(--radix-popover-content-available-width) gap-0 rounded-xl p-0 shadow-lg"
        >
          <section className="flex flex-col gap-2 p-4" aria-labelledby={`${id}-cleanup`}>
            <h3 id={`${id}-cleanup`} className={headingClass}>
              {t.sectionCleanup}
            </h3>
            <div className="flex flex-col gap-1">
              {toggles.map((key) => (
                <div key={key} className={rowClass}>
                  <label htmlFor={`${id}-${key}`} className="flex-1">
                    {t[key]}
                  </label>
                  <Switch
                    id={`${id}-${key}`}
                    checked={options[key]}
                    onCheckedChange={(checked) => onChange({ ...options, [key]: checked })}
                  />
                </div>
              ))}
            </div>
            <div className="mt-2 flex flex-col gap-2">
              <span id={`${id}-cjk`}>{t.cjkSpaces}</span>
              <SegmentedControl
                value={options.cjkSpaces}
                onValueChange={(value: CjkSpaceMode) => onChange({ ...options, cjkSpaces: value })}
                options={[
                  { value: 'smart', label: t.cjkSmart },
                  { value: 'remove', label: t.cjkRemove },
                  { value: 'keep', label: t.cjkKeep },
                ]}
                aria-labelledby={`${id}-cjk`}
              />
              <p className="text-xs leading-relaxed text-muted-foreground">{t.cjkHint[options.cjkSpaces]}</p>
            </div>
          </section>

          <section className="flex flex-col gap-2 border-t p-4" aria-labelledby={`${id}-display`}>
            <h3 id={`${id}-display`} className={headingClass}>
              {t.sectionDisplay}
            </h3>
            {/* 切り替えの幅をそろえて、左端を一直線に並べる */}
            <div className={rowClass}>
              <span id={`${id}-language`} className="shrink-0">
                {t.language}
              </span>
              <SegmentedControl
                value={lang}
                onValueChange={(value: Lang) => setLang(value)}
                options={languages.map(({ value, label }) => ({ value, label, lang: value }))}
                aria-labelledby={`${id}-language`}
                className="w-48 min-w-0"
              />
            </div>
            <div className={rowClass}>
              <span id={`${id}-theme`} className="shrink-0">
                {t.theme}
              </span>
              <SegmentedControl
                value={theme}
                onValueChange={(value: Theme) => setTheme(value)}
                options={[
                  { value: 'light', label: t.light },
                  { value: 'dark', label: t.dark },
                  { value: 'system', label: t.system },
                ]}
                aria-labelledby={`${id}-theme`}
                className="w-48 min-w-0"
              />
            </div>
          </section>

          <div className="border-t p-1.5">
            <button
              type="button"
              className="flex h-9 w-full items-center gap-2 rounded-lg px-2.5 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60"
              onClick={() => {
                setOpen(false);
                setLicensesOpen(true);
              }}
            >
              <ScaleIcon className="size-4 text-muted-foreground" aria-hidden="true" />
              <span className="flex-1">{t.licenses}</span>
              <ChevronRightIcon className="size-4 text-muted-foreground" aria-hidden="true" />
            </button>
          </div>
        </PopoverContent>
      </Popover>
      <LicensesDialog open={licensesOpen} onOpenChange={setLicensesOpen} returnFocusTo={trigger} />
    </>
  );
}
