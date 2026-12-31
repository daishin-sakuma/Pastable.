import { cn } from 'cn';
import { APP_NAME } from '@/name';

/** ワードマークの文字。字間は 1 字ごとに決まっているので（src/wordmark.css）、1 字ずつ分けて並べる */
const LETTERS = Array.from(APP_NAME);

/**
 * 「Pastable.」のワードマーク。元の図柄の中の文字と同じ組み（書体 NATS、同じ字間）を、画像ではなく文字で出す。
 * 大きさは文字サイズで決まる（大文字の高さは、文字サイズの約半分）。箱は、大文字の上端から基線までにぴったり合わせてある。
 */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn('wordmark', className)} translate="no">
      {LETTERS.map((letter, i) => (
        <span key={i}>{letter}</span>
      ))}
    </span>
  );
}
