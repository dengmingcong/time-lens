/**
 * 运行时消息协议（契约：contracts/messaging.md）。
 *
 * 传输通道：`chrome.runtime.sendMessage` / `chrome.runtime.onMessage`，
 * 全部为一次性请求-响应，不使用长连接 port。
 *
 * 接收侧 MUST 用 `isTlMessage()` 校验消息类型与载荷结构，
 * 未知消息一律忽略（不抛错、不打印堆栈）。
 */

/** 消息名常量表。 */
export const TL_MESSAGES = {
  GET_SITE_STATE: 'TL_GET_SITE_STATE',
  ENABLE_SITE: 'TL_ENABLE_SITE',
  DISABLE_SITE: 'TL_DISABLE_SITE',
  SITE_DISABLED: 'TL_SITE_DISABLED',
  SETTINGS_UPDATED: 'TL_SETTINGS_UPDATED',
  /** v0.4.0：查询某站点是否被关闭（拒绝清单判定）。 */
  GET_SITE_ENABLED_STATE: 'TL_GET_SITE_ENABLED_STATE',
  /** v0.4.0：把某站点标记为「已关闭」。 */
  MARK_SITE_DISABLED: 'TL_MARK_SITE_DISABLED',
  /** v0.4.0：取消某站点的「已关闭」标记。 */
  UNMARK_SITE_DISABLED: 'TL_UNMARK_SITE_DISABLED',
} as const;

/** 全部受支持的消息类型。 */
export type TlMessageType = (typeof TL_MESSAGES)[keyof typeof TL_MESSAGES];

/** 只带 origin 的载荷。 */
export interface SiteOriginPayload {
  origin: string;
}

/** 启用站点的载荷。 */
export interface EnableSitePayload extends SiteOriginPayload {
  /** 当前活动标签页 ID，用于立即注入。 */
  tabId: number;
}

/** 不携带数据的载荷。 */
export type EmptyPayload = Record<string, never>;

/**
 * 一条 TimeLens 消息（载荷为纯数据，可结构化克隆）。
 *
 * 用**可判别联合**表达，使接收侧 `switch (message.type)` 能自动收窄 `payload`。
 */
export type TlMessage =
  | { type: typeof TL_MESSAGES.GET_SITE_STATE; payload: SiteOriginPayload }
  | { type: typeof TL_MESSAGES.ENABLE_SITE; payload: EnableSitePayload }
  | { type: typeof TL_MESSAGES.DISABLE_SITE; payload: SiteOriginPayload }
  | { type: typeof TL_MESSAGES.SITE_DISABLED; payload?: EmptyPayload }
  | { type: typeof TL_MESSAGES.SETTINGS_UPDATED; payload?: EmptyPayload }
  | { type: typeof TL_MESSAGES.GET_SITE_ENABLED_STATE; payload: SiteOriginPayload }
  | { type: typeof TL_MESSAGES.MARK_SITE_DISABLED; payload: SiteOriginPayload }
  | { type: typeof TL_MESSAGES.UNMARK_SITE_DISABLED; payload: SiteOriginPayload };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isOriginPayload(payload: unknown): boolean {
  return isRecord(payload) && typeof payload.origin === 'string';
}

function isEnablePayload(payload: unknown): boolean {
  return (
    isRecord(payload) && typeof payload.origin === 'string' && typeof payload.tabId === 'number'
  );
}

/**
 * 类型守卫：校验 `message.type` 属于受支持集合，且载荷结构匹配。
 *
 * 未知消息返回 `false`，调用方据此忽略即可（绝不抛错）。
 */
export function isTlMessage(message: unknown): message is TlMessage {
  if (!isRecord(message)) {
    return false;
  }

  const type = message.type;
  if (typeof type !== 'string') {
    return false;
  }

  const payload = message.payload;

  switch (type) {
    case TL_MESSAGES.GET_SITE_STATE:
    case TL_MESSAGES.DISABLE_SITE:
    case TL_MESSAGES.GET_SITE_ENABLED_STATE:
    case TL_MESSAGES.MARK_SITE_DISABLED:
    case TL_MESSAGES.UNMARK_SITE_DISABLED:
      return isOriginPayload(payload);
    case TL_MESSAGES.ENABLE_SITE:
      return isEnablePayload(payload);
    case TL_MESSAGES.SITE_DISABLED:
    case TL_MESSAGES.SETTINGS_UPDATED:
      // 这两条消息不携带数据，载荷可缺省
      return payload === undefined || isRecord(payload);
    default:
      return false;
  }
}
