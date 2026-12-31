import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { startAnalytics } from './analytics';
import App from './App';
import { initialLang } from './i18n';
import './index.css';

declare global {
  interface Window {
    /** / から /ja/ へ移るところ（index.html の先頭のスクリプトが立てる） */
    __pastableLeaving?: boolean;
  }
}

function start() {
  // 和文の書体定義は大きい（文字の範囲ごとに 100 以上に分割されている）ので、最初の表示のあとで読み込む。
  // 書体のファイルそのものは、画面に出てきた文字の範囲の分だけ取得される。
  void import('./fonts-ja.css');

  const container = document.getElementById('root')!;
  const app = (
    <StrictMode>
      <App />
    </StrictMode>
  );

  // ビルドのときに書き出した HTML が、表示する言語のものなら、そのまま引き継ぐ。
  // 違う言語のもの（/ を日本語で表示するときなど）や、開発中で中身がないときは、作り直す。
  if (container.dataset.lang === initialLang()) {
    hydrateRoot(container, app);
  } else {
    container.replaceChildren();
    createRoot(container).render(app);
  }

  // 利用状況の計測。計測してよいとき（本番の URL で、同意が要らないか、同意があるとき）だけ始まる
  startAnalytics();
}

// 日本語のページへ移るところなら、このページでは何も始めない。
// ページを移る指示は、すぐには効かない。そのあいだにここが動くと、移る前のページで計測が始まり、
// 次のページへ渡すはずの参照元も、ここで使われて消えてしまう
if (!window.__pastableLeaving) start();
