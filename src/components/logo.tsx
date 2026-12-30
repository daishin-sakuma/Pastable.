import { ClipboardDocumentCheckIcon } from '@heroicons/react/16/solid';

/**
 * Pastable のアイコン。ブラウザのタブに出るもの（public/favicon.svg）と同じ図柄で、
 * 濃い角丸の四角に、チェックの付いたクリップボードを抜いてある。色は画面のテーマに合わせて反転する。
 */
export function Logo({ className = '' }: { className?: string }) {
  return (
    <span
      className={`grid size-6 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground ${className}`}
      aria-hidden="true"
    >
      <ClipboardDocumentCheckIcon className="size-4" />
    </span>
  );
}
