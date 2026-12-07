import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

/**
 * 占位入口 —— US4（页面级别控制）将整体替换为工具栏弹窗的真实实现。
 */
const container = document.getElementById('root');

if (container) {
  createRoot(container).render(
    <StrictMode>
      <p style={{ font: '14px system-ui, sans-serif' }}>TimeLens</p>
    </StrictMode>,
  );
}
