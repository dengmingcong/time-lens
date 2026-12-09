import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './popup.css';

/**
 * 工具栏弹窗入口。
 *
 * 弹窗职责：当前站点地址 + 「在本页启用/停用」开关 + 各时区时间预览 +
 * **全部设置能力**（时区配置、搜索历史、日期时间格式、自动消失时长、
 * 站点权限）—— 独立设置页已于 v0.3.0 彻底移除（FR-011）。
 *
 * ⚠️ Chrome 的 popup **失焦即销毁整个 JS 上下文**。因此：
 * **任何 MUST 持久化的状态 MUST 立即写入 `chrome.storage`** ——
 * MUST NOT 依赖 `blur` / `beforeunload` / 定时器提交数据
 * （data-model.md §3.3 不变量 I-1）。
 */
const container = document.getElementById('root');

if (container) {
  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
