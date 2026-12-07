import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';

/**
 * 工具栏弹窗入口（US4）。
 *
 * 弹窗职责很轻：当前站点地址 + 「在本页启用/停用」开关 + 各时区时间预览 + 设置页入口。
 * ⚠️ Chrome 的 popup **失焦即销毁整个 JS 上下文**，因此这里不放置任何需要持续输入的内容。
 */
const container = document.getElementById('root');

if (container) {
  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
