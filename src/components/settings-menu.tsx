import { Cog6ToothIcon } from '@heroicons/react/16/solid';
import { useId, useState } from 'react';
import { available, setAnalytics, useAnalytics } from '@/analytics';
import { useTheme } from '@/components/theme-provider';
import type { Theme } from '@/components/theme-provider';
import { Button } from '@/components/ui/button';
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
  FieldTitle,
} from '@/components/ui/field';
import { Popover, PopoverContent, PopoverHeader, PopoverTitle, PopoverTrigger } from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { CjkSpaceMode, Options } from '@/core';
import { languages, useI18n } from '@/i18n';
import type { Lang } from '@/i18n';

const toggles = [
  'joinLines',
  'keepIndent',
  'keepBlankLines',
  'stripHeaderFooter',
  'dehyphenate',
  'wideSymbols',
  'markdownTables',
] as const;

/** いくつかの選択肢から 1 つを選ぶ、横に並んだ切り替え（shadcn の Tabs）。 */
function Choice<T extends string>({
  value,
  onValueChange,
  options,
  labelledBy,
  className,
  children,
}: {
  value: T;
  onValueChange: (value: T) => void;
  options: readonly { value: T; label: string; lang?: string }[];
  labelledBy: string;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <Tabs value={value} onValueChange={(next) => onValueChange(next as T)} className={className}>
      <TabsList className="w-full" aria-labelledby={labelledBy}>
        {options.map((option) => (
          <TabsTrigger key={option.value} value={option.value} lang={option.lang}>
            {option.label}
          </TabsTrigger>
        ))}
      </TabsList>
      {children}
    </Tabs>
  );
}

/**
 * 設定。出力の整え方と、画面の言語・テーマをまとめてある。
 * shadcn の Field・Switch・Tabs をそのまま組み合わせている。入・切のものはスイッチで、いくつかから選ぶものはタブで示す。変えた結果はすぐ画面に出る。
 */
export function SettingsMenu({ options, onChange }: { options: Options; onChange: (next: Options) => void }) {
  const { lang, setLang, t } = useI18n();
  const { theme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const analytics = useAnalytics();
  const id = useId();

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={t.options}>
            <Cog6ToothIcon />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          sideOffset={8}
          collisionPadding={12}
          // 狭い画面では、画面の端から少し離れたところまでに収める。背の低い画面では、パネルの中を動かして見る
          className="max-h-(--radix-popover-content-available-height) w-88 max-w-(--radix-popover-content-available-width) overflow-y-auto p-4"
          aria-labelledby={`${id}-title`}
        >
          <FieldGroup>
            {/* いちばん上に、パネル全体の見出しを置く。下の「出力」「表示」はその中の区分け。見出しは下の線に寄せて、ひとまとまりの行に見せる */}
            <PopoverHeader className="-mb-2.5 flex-row items-baseline justify-between gap-4">
              <PopoverTitle id={`${id}-title`} className="text-base font-semibold">
                {t.options}
              </PopoverTitle>
              {/* バージョン番号。「ver.」は version の略なので、点を付ける */}
              <span className="text-xs text-muted-foreground tabular-nums" data-slot="app-version">
                ver. {__APP_VERSION__}
              </span>
            </PopoverHeader>

            <FieldSeparator />

            <FieldSet>
              <FieldLegend variant="label" className="mb-3">
                {t.sectionCleanup}
              </FieldLegend>
              <FieldGroup className="gap-3">
                {toggles.map((key) => (
                  <Field key={key} orientation="horizontal">
                    <FieldLabel htmlFor={`${id}-${key}`} className="font-normal">
                      {t[key]}
                    </FieldLabel>
                    <Switch
                      id={`${id}-${key}`}
                      checked={options[key]}
                      onCheckedChange={(checked) => onChange({ ...options, [key]: checked })}
                    />
                  </Field>
                ))}
                <Field>
                  <FieldTitle id={`${id}-cjk`} className="font-normal">
                    {t.cjkSpaces}
                  </FieldTitle>
                  <Choice
                    value={options.cjkSpaces}
                    onValueChange={(value: CjkSpaceMode) => onChange({ ...options, cjkSpaces: value })}
                    options={[
                      { value: 'smart', label: t.cjkSmart },
                      { value: 'remove', label: t.cjkRemove },
                      { value: 'keep', label: t.cjkKeep },
                    ]}
                    labelledBy={`${id}-cjk`}
                  >
                    {(['smart', 'remove', 'keep'] as const).map((mode) => (
                      <TabsContent key={mode} value={mode}>
                        {/* 行の長さをそろえる折り返しは、日本語では語の途中で切れるので使わない */}
                        <FieldDescription className="text-wrap!">{t.cjkHint[mode]}</FieldDescription>
                      </TabsContent>
                    ))}
                  </Choice>
                </Field>
              </FieldGroup>
            </FieldSet>

            <FieldSeparator />

            <FieldSet>
              <FieldLegend variant="label" className="mb-3">
                {t.sectionDisplay}
              </FieldLegend>
              <FieldGroup className="gap-3">
                <Field orientation="horizontal">
                  <FieldTitle id={`${id}-language`} className="flex-auto font-normal">
                    {t.language}
                  </FieldTitle>
                  <Choice
                    value={lang}
                    onValueChange={(value: Lang) => setLang(value)}
                    options={languages.map(({ value, label }) => ({ value, label, lang: value }))}
                    labelledBy={`${id}-language`}
                    className="w-48 min-w-0"
                  />
                </Field>
                <Field orientation="horizontal">
                  <FieldTitle id={`${id}-theme`} className="flex-auto font-normal">
                    {t.theme}
                  </FieldTitle>
                  <Choice
                    value={theme}
                    onValueChange={(value: Theme) => setTheme(value)}
                    options={[
                      { value: 'light', label: t.light },
                      { value: 'dark', label: t.dark },
                      { value: 'system', label: t.system },
                    ]}
                    labelledBy={`${id}-theme`}
                    className="w-48 min-w-0"
                  />
                </Field>
              </FieldGroup>
            </FieldSet>

            {/* 利用状況の計測（Google Analytics）の入・切。計測を使えるページ（本番の URL）でだけ出す */}
            {available() && (
              <>
                <FieldSeparator />
                <FieldSet>
                  <FieldLegend variant="label" className="mb-3">
                    {t.sectionPrivacy}
                  </FieldLegend>
                  <FieldGroup className="gap-2">
                    <Field orientation="horizontal">
                      <FieldLabel htmlFor={`${id}-analytics`} className="font-normal">
                        {t.analytics}
                      </FieldLabel>
                      <Switch
                        id={`${id}-analytics`}
                        checked={analytics === 'on'}
                        onCheckedChange={setAnalytics}
                        aria-describedby={`${id}-analytics-hint`}
                      />
                    </Field>
                    <FieldDescription id={`${id}-analytics-hint`} className="text-wrap!">
                      {t.analyticsHint}
                    </FieldDescription>
                  </FieldGroup>
                </FieldSet>
              </>
            )}
          </FieldGroup>
        </PopoverContent>
      </Popover>
    </>
  );
}
