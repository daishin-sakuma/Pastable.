// @vitest-environment happy-dom
/** ページを開いたときの始め方。/ から /ja/ へ移るところでは、何も始めない。 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

const open = async () => {
  document.body.innerHTML = '<div id="root"></div>';
  vi.resetModules();
  await import('../src/main');
  return document.getElementById('root')!;
};

afterEach(() => {
  delete window.__pastableLeaving;
  document.body.innerHTML = '';
});

describe('ページを開いたとき', () => {
  it('ふつうは、画面を描く', async () => {
    const root = await open();
    await vi.waitFor(() => expect(root.querySelector('h1')).toBeTruthy());
  });

  it('日本語のページへ移るところでは、画面も計測も始めない（移る前のページで、参照元を使ってしまわないように）', async () => {
    window.__pastableLeaving = true;
    const root = await open();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(root.childElementCount).toBe(0);
  });

  it('index.html の先頭のスクリプトは、移る指示を出す前に、その印を立てる', () => {
    const script = readFileSync('index.html', 'utf8');
    const flag = script.indexOf('window.__pastableLeaving = true');
    expect(flag).toBeGreaterThan(-1);
    expect(flag).toBeLessThan(script.indexOf("location.replace('/ja' + location.pathname"));
  });
});
