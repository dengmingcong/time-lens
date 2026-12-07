import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

/**
 * 占位入口 —— US2（多时区配置）将整体替换为设置页的真实实现。
 */
const container = document.getElementById('root');

if (container) {
  createRoot(container).render(
    <StrictMode>
      <p style={{ font: '14px system-ui, sans-serif' }}>TimeLens 设置</p>
    </StrictMode>,
  );
}
