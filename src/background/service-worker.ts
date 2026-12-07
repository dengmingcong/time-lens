/**
 * 占位 Service Worker —— US4（页面级别控制）将整体替换为真实实现：
 * 消息路由（`TL_GET_SITE_STATE` / `TL_ENABLE_SITE` / `TL_DISABLE_SITE`）、
 * 动态 content script 注册、badge 状态维护。
 *
 * 当前仅保证 `dist/src/background/service-worker.js` 存在且为合法 ESM，
 * 使 manifest 的 `background.service_worker` 引用从第一天起即可解析。
 */
export {};
