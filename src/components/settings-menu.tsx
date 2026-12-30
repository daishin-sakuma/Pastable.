import { Cog6ToothIcon, ComputerDesktopIcon, MoonIcon, ScaleIcon, SunIcon } from '@heroicons/react/16/solid';
import { useRef, useState } from 'react';
import { LicensesDialog } from '@/components/licenses-dialog';
import { useTheme } from '@/components/theme-provider';
import type { Theme } from '@/components/theme-provider';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { CjkSpaceMode, Options } from '@/core';
import { languages, useI18n } from '@/i18n';
import type { Lang } from '@/i18n';

const toggles = ['keepIndent', 'keepBlankLines', 'stripHeaderFooter', 'dehyphenate'] as const;

/** メニューを開いたまま、続けて選べるようにする */
const keepOpen = (e: Event) => e.preventDefault();

/**
 * 設定のメニュー。文章の整え方、画面の言語とテーマ、ライセンスの表示をまとめてある。
 * 狭い画面でもはみ出さないよう、サブメニューにはせず、1 つのメニューに並べる。
 * 選んだ結果がすぐ画面に出るので、ライセンスを開くとき以外は、選んでもメニューを閉じない。
 */
export function SettingsMenu({ options, onChange }: { options: Options; onChange: (next: Options) => void }) {
  const { lang, setLang, t } = useI18n();
  const { theme, setTheme } = useTheme();
  const [licensesOpen, setLicensesOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  const themes = [
    { value: 'light', label: t.light, Icon: SunIcon },
    { value: 'dark', label: t.dark, Icon: MoonIcon },
    { value: 'system', label: t.system, Icon: ComputerDesktopIcon },
  ] as const;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button ref={trigger} variant="ghost" size="icon" aria-label={t.options}>
            <Cog6ToothIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-64">
          {toggles.map((key) => (
            <DropdownMenuCheckboxItem
              key={key}
              checked={options[key]}
              onCheckedChange={(checked) => onChange({ ...options, [key]: checked })}
              onSelect={keepOpen}
            >
              {t[key]}
            </DropdownMenuCheckboxItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuLabel>{t.cjkSpaces}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={options.cjkSpaces}
            onValueChange={(value) => onChange({ ...options, cjkSpaces: value as CjkSpaceMode })}
          >
            {(
              [
                ['smart', t.cjkSmart],
                ['remove', t.cjkRemove],
                ['keep', t.cjkKeep],
              ] as const
            ).map(([value, label]) => (
              <DropdownMenuRadioItem key={value} value={value} onSelect={keepOpen}>
                {label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />

          <DropdownMenuLabel>{t.language}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={lang} onValueChange={(value) => setLang(value as Lang)}>
            {languages.map(({ value, label }) => (
              <DropdownMenuRadioItem key={value} value={value} lang={value} onSelect={keepOpen}>
                {label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuLabel>{t.theme}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={theme} onValueChange={(value) => setTheme(value as Theme)}>
            {themes.map(({ value, label, Icon }) => (
              <DropdownMenuRadioItem key={value} value={value} onSelect={keepOpen}>
                <Icon />
                {label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setLicensesOpen(true)}>
            <ScaleIcon />
            {t.licenses}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <LicensesDialog open={licensesOpen} onOpenChange={setLicensesOpen} returnFocusTo={trigger} />
    </>
  );
}
