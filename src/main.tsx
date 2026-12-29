import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

// 和文の書体定義は大きい（文字の範囲ごとに 100 以上に分割されている）ので、最初の表示のあとで読み込む。
// 書体のファイルそのものは、画面に出てきた文字の範囲の分だけ取得される。
void import('./fonts-ja.css');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
