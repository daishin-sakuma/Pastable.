// @vitest-environment happy-dom
/** 並べ替えできる一覧：2 つ以上あるときだけ、行ごとにつまみが出る。 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FileItem } from '../src/components/file-item';
import { FileList } from '../src/components/file-list';

afterEach(cleanup);

const list = (names: string[]) => (
  <FileList
    items={names.map((name, i) => ({ id: i + 1, name }))}
    onMove={() => {}}
    render={(item, row) => (
      <FileItem key={item.id} name={item.name} kind="image" preview={`blob:${item.name}`} sortable={row} onRemove={() => {}} />
    )}
  />
);

describe('並べ替えできる一覧', () => {
  it('2 つ以上あるときは、行ごとにつまみが出る。つまみは行を開くボタンや × とは別のボタン', () => {
    render(list(['a.png', 'b.png']));
    const handles = ['a.png', 'b.png'].map((name) => screen.getByRole('button', { name: `Reorder ${name}` }));
    expect(handles).toHaveLength(2);
    for (const handle of handles) {
      // キーボードでも動かせるように、フォーカスでき、使い方の説明が結び付いている
      expect(handle.tabIndex).toBe(0);
      expect(handle.getAttribute('aria-roledescription')).toBe('sortable');
      const help = document.getElementById(handle.getAttribute('aria-describedby') ?? '');
      expect(help?.textContent).toContain('Press Space or Enter to pick up the file');
      // 指で動かすときに、ページが一緒にスクロールしない
      expect(handle.className).toContain('touch-none');
    }
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['a.png', 'b.png']);
    expect(screen.getByRole('button', { name: 'a.png' }).getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByRole('button', { name: 'Remove a.png' })).toBeTruthy();
  });

  it('1 つだけのときは、並べ替えるものがないので、つまみを出さない', () => {
    render(list(['a.png']));
    expect(screen.queryByRole('button', { name: 'Reorder a.png' })).toBeNull();
    expect(screen.getByRole('button', { name: 'a.png' })).toBeTruthy();
  });
});
