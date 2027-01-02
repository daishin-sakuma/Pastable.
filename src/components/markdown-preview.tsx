import { Fragment, useMemo } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from 'cn';
import { parseInline, parseMarkdown } from '@/core/markdown';
import type { Block, Inline } from '@/core/markdown';

function inline(nodes: Inline[]): ReactNode {
  return nodes.map((node, i) => {
    switch (node.type) {
      case 'text':
        return <Fragment key={i}>{node.text}</Fragment>;
      case 'code':
        return (
          <code key={i} className="rounded-sm bg-muted px-1 py-0.5 font-mono text-[0.88em]">
            {node.text}
          </code>
        );
      case 'strong':
        return (
          <strong key={i} className="font-semibold">
            {inline(node.children)}
          </strong>
        );
      case 'em':
        return <em key={i}>{inline(node.children)}</em>;
      case 'del':
        return <del key={i}>{inline(node.children)}</del>;
      case 'break':
        return <br key={i} />;
      case 'link':
        // 開けない行き先（相対パスなど）は、見た目だけをリンクにする
        return node.href ? (
          <a
            key={i}
            href={node.href}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 hover:text-muted-foreground"
          >
            {inline(node.children)}
          </a>
        ) : (
          <span key={i} className="underline underline-offset-2">
            {inline(node.children)}
          </span>
        );
    }
  });
}

/** 段落の行。行の変わり目と行頭の空白は、書かれたとおりに出す。 */
const lines = (texts: string[]) =>
  texts.map((text, i) => (
    <Fragment key={i}>
      {i > 0 && '\n'}
      {inline(parseInline(text))}
    </Fragment>
  ));

const headingClass = ['text-xl', 'text-lg', 'text-base', 'text-[15px]', 'text-[15px]', 'text-[15px]'];

function block(node: Block, key: number): ReactNode {
  switch (node.type) {
    case 'paragraph':
      return (
        <p key={key} className="wrap-anywhere whitespace-pre-wrap">
          {lines(node.lines)}
        </p>
      );
    case 'heading': {
      // 枠の見出し（h2）の下に入るので、2 段下げる
      const Tag = `h${Math.min(6, node.level + 2)}` as 'h3' | 'h4' | 'h5' | 'h6';
      return (
        <Tag key={key} className={cn('font-semibold wrap-anywhere', headingClass[node.level - 1])}>
          {inline(parseInline(node.text))}
        </Tag>
      );
    }
    case 'code':
      return (
        <pre key={key} className="overflow-x-auto rounded-lg bg-muted px-3 py-2 font-mono text-[13px] leading-6">
          <code>{node.text}</code>
        </pre>
      );
    case 'table':
      return (
        // 幅の広い表は、表だけを横に動かして見る
        <div key={key} className="overflow-x-auto">
          <table className="border-collapse text-sm leading-6">
            <thead>
              <tr>
                {node.head.map((cell, i) => (
                  <th
                    key={i}
                    scope="col"
                    className="border bg-muted/60 px-3 py-1.5 text-left align-top font-medium whitespace-nowrap"
                    style={{ textAlign: node.align[i] ?? undefined }}
                  >
                    {inline(parseInline(cell))}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {node.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, i) => (
                    <td
                      key={i}
                      className="border px-3 py-1.5 align-top"
                      style={{ textAlign: node.align[i] ?? undefined }}
                    >
                      {inline(parseInline(cell))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case 'list': {
      const items = node.items.map((item, i) => (
        <li key={i} className={cn('space-y-1', item.checked !== undefined && 'list-none')}>
          {item.checked !== undefined && (
            <input
              type="checkbox"
              checked={item.checked}
              readOnly
              disabled
              className="float-left mt-[0.45rem] -ml-5 size-3.5"
            />
          )}
          {item.children.map(block)}
        </li>
      ));
      return node.ordered ? (
        <ol key={key} start={node.start} className="list-decimal space-y-1 pl-6">
          {items}
        </ol>
      ) : (
        <ul key={key} className="list-disc space-y-1 pl-6">
          {items}
        </ul>
      );
    }
    case 'quote':
      return (
        <blockquote key={key} className="space-y-3 border-l-2 pl-3 text-muted-foreground">
          {node.children.map(block)}
        </blockquote>
      );
    case 'rule':
      return <hr key={key} className="my-1" />;
  }
}

/**
 * 出力の文章を、Markdown として組んで見せる（表・箇条書き・見出し・コードなど）。
 * 見るためだけのもので、コピーされるのは、もとの文章のほう。
 */
export function MarkdownPreview({
  text,
  placeholder,
  className,
  ...props
}: { text: string; placeholder: string } & ComponentProps<'div'>) {
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  return (
    // 長い文章は枠の中で動かして見るので、キーボードでも動かせるように、フォーカスを受ける
    // まとまりは、ふつうの流し込みで並べる（高さの決まった枠の中で flex にすると、表やコードが縦に縮められてしまう）
    <div role="region" tabIndex={0} className={cn('space-y-3', className)} {...props}>
      {blocks.length > 0 ? blocks.map(block) : <p className="text-muted-foreground">{placeholder}</p>}
    </div>
  );
}
