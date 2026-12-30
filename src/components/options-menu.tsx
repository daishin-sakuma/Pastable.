import { Cog6ToothIcon } from '@heroicons/react/16/solid';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { CjkSpaceMode, Options } from '@/core';
import { useI18n } from '@/i18n';

const toggles = ['keepIndent', 'keepBlankLines', 'stripHeaderFooter', 'dehyphenate'] as const;

/** 文章の整え方の設定。変えるたびに結果へ反映するので、選んでもメニューは閉じない。 */
export function OptionsMenu({ options, onChange }: { options: Options; onChange: (next: Options) => void }) {
  const { t } = useI18n();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t.options}>
          <Cog6ToothIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-64">
        {toggles.map((key) => (
          <DropdownMenuCheckboxItem
            key={key}
            checked={options[key]}
            onCheckedChange={(checked) => onChange({ ...options, [key]: checked })}
            onSelect={(e) => e.preventDefault()}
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
            <DropdownMenuRadioItem key={value} value={value} onSelect={(e) => e.preventDefault()}>
              {label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
