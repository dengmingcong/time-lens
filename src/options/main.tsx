import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './options.css';

/**
 * 设置页入口。
 *
 * 设置页是**独立标签页**（manifest 的 `options_ui.open_in_tab: true`），
 * 因此可长期驻留，承载比工具栏弹窗更重的交互（搜索框、列表）。
 */
const container = document.getElementById('root');

if (container) {
  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
