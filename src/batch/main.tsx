import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './batch.css';

/**
 * 批量转换页入口。
 *
 * 独立扩展页（`chrome.tabs.create` 打开），**不是**工具栏弹窗——
 * 工具栏弹窗失焦即销毁 JS 上下文，无法承载「粘贴大段 JSON → 切回对照 → 继续」
 * 的流程（research.md D3）。
 */
const container = document.getElementById('root');

if (container) {
  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
