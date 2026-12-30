import { Cog6ToothIcon, ScaleIcon } from '@heroicons/react/16/solid';
import { useId, useRef, useState } from 'react';
import { LicensesDialog } from '@/components/licenses-dialog';
import { useTheme } from '@/components/theme-provider';
import type { Theme } from '@/components/theme-provider';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { CjkSpaceMode, Options } from '@/core';
import { languages, useI18n } from '@/i18n';
import type { Lang } from '@/i18n';

const toggles = ['keepIndent', 'keepBlankLines', 'stripHeaderFooter', 'dehyphenate'] as const;

const headingClass = 'text-xs font-medium text-muted-foreground';

/** いくつかの選択肢から 1 つを選ぶ、横に並んだ切り替え。いま選ばれているものが分かるように、常にどれか 1 つが選ばれている。 */
function Segmented<T extends string>({
  value,
  onChange,
  options,
  labelledBy,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: readonly { value: T; label: string; lang?: string }[];
  labelledBy: string;
  className?: string;
}) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      spacing={0}
      value={value}
      // 選ばれているものをもう一度押しても、選択を外さない
      onValueChange={(next) => next && onChange(next as T)}
      aria-labelledby={labelledBy}
      className={className}
    >
      {options.map((option) => (
        <ToggleGroupItem
          key={option.value}
          value={option.value}
          lang={option.lang}
          // 選ばれているものは、入のスイッチと同じ色で塗って、はっきり示す
          className="flex-1 px-2.5! text-xs data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:hover:bg-primary data-[state=on]:hover:text-primary-foreground"
        >
          {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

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
        <PopoverContent align="end" className="w-80 max-w-[calc(100vw-2rem)] gap-0 p-0">
          <section className="flex flex-col gap-3 p-4" aria-labelledby={`${id}-cleanup`}>
            <h3 id={`${id}-cleanup`} className={headingClass}>
              {t.sectionCleanup}
            </h3>
            <div className="flex flex-col gap-2.5">
              {toggles.map((key) => (
                <div key={key} className="flex items-center justify-between gap-4">
                  <label htmlFor={`${id}-${key}`}>{t[key]}</label>
                  <Switch
                    id={`${id}-${key}`}
                    checked={options[key]}
                    onCheckedChange={(checked) => onChange({ ...options, [key]: checked })}
                  />
                </div>
              ))}
            </div>
            <div className="flex flex-col gap-2 pt-1">
              <span id={`${id}-cjk`}>{t.cjkSpaces}</span>
              <Segmented
                value={options.cjkSpaces}
                onChange={(value: CjkSpaceMode) => onChange({ ...options, cjkSpaces: value })}
                options={[
                  { value: 'smart', label: t.cjkSmart },
                  { value: 'remove', label: t.cjkRemove },
                  { value: 'keep', label: t.cjkKeep },
                ]}
                labelledBy={`${id}-cjk`}
                className="w-full"
              />
              <p className="text-xs text-muted-foreground">{t.cjkHint[options.cjkSpaces]}</p>
            </div>
          </section>

          <section className="flex flex-col gap-3 border-t p-4" aria-labelledby={`${id}-display`}>
            <h3 id={`${id}-display`} className={headingClass}>
              {t.sectionDisplay}
            </h3>
            <div className="flex items-center justify-between gap-4">
              <span id={`${id}-language`}>{t.language}</span>
              <Segmented
                value={lang}
                onChange={(value: Lang) => setLang(value)}
                options={languages.map(({ value, label }) => ({ value, label, lang: value }))}
                labelledBy={`${id}-language`}
              />
            </div>
            <div className="flex items-center justify-between gap-4">
              <span id={`${id}-theme`}>{t.theme}</span>
              <Segmented
                value={theme}
                onChange={(value: Theme) => setTheme(value)}
                options={[
                  { value: 'light', label: t.light },
                  { value: 'dark', label: t.dark },
                  { value: 'system', label: t.system },
                ]}
                labelledBy={`${id}-theme`}
              />
            </div>
          </section>

          <div className="border-t p-2">
            <Button
              variant="ghost"
              size="sm"
              className="w-full justify-start"
              onClick={() => {
                setOpen(false);
                setLicensesOpen(true);
              }}
            >
              <ScaleIcon data-icon="inline-start" />
              {t.licenses}
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      <LicensesDialog open={licensesOpen} onOpenChange={setLicensesOpen} returnFocusTo={trigger} />
    </>
  );
}
