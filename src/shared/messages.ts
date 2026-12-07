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
} as const;

/** 全部受支持的消息类型。 */
export type TlMessageType = (typeof TL_MESSAGES)[keyof typeof TL_MESSAGES];

/** 一条 TimeLens 消息（载荷为纯数据，可结构化克隆）。 */
export interface TlMessage<T extends TlMessageType = TlMessageType> {
  type: T;
  payload?: unknown;
}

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
