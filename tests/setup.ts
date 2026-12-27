import '@testing-library/jest-dom/vitest';

/**
 * jsdom 缺失的浏览器 API 垫片 —— Radix / shadcn 组件在 jsdom 下做交互测试的前置
 * （research.md D8 / 决策 D12）。
 *
 * 覆盖四类：
 * 1. `PointerEvent` —— Radix 的 Slider / Toggle / Popover 依赖指针事件；
 *    jsdom 只提供 `MouseEvent`。
 * 2. `ResizeObserver` —— Radix Popper 用它测量浮层尺寸。
 * 3. `matchMedia` —— 深色模式与响应式断点查询。
 * 4. `DOMRect` —— 浮层定位需要构造矩形。
 * 5. `scrollIntoView` —— cmdk 在选中项变化时调用它滚动可视区域。
 */

/* ------------------------------------------------------------------ *
 * PointerEvent
 * ------------------------------------------------------------------ */

if (typeof window.PointerEvent === 'undefined') {
  class PointerEventPolyfill extends MouseEvent implements Partial<PointerEvent> {
    public readonly pointerId: number;
    public readonly width: number;
    public readonly height: number;
    public readonly pressure: number;
    public readonly tangentialPressure: number;
    public readonly tiltX: number;
    public readonly tiltY: number;
    public readonly twist: number;
    public readonly pointerType: string;
    public readonly isPrimary: boolean;

    constructor(type: string, params: PointerEventInit = {}) {
      super(type, params);
      this.pointerId = params.pointerId ?? 1;
      this.width = params.width ?? 1;
      this.height = params.height ?? 1;
      this.pressure = params.pressure ?? 0;
      this.tangentialPressure = params.tangentialPressure ?? 0;
      this.tiltX = params.tiltX ?? 0;
      this.tiltY = params.tiltY ?? 0;
      this.twist = params.twist ?? 0;
      this.pointerType = params.pointerType ?? 'mouse';
      this.isPrimary = params.isPrimary ?? true;
    }

    public getCoalescedEvents(): PointerEvent[] {
      return [];
    }

    public getPredictedEvents(): PointerEvent[] {
      return [];
    }
  }

  window.PointerEvent = PointerEventPolyfill as unknown as typeof PointerEvent;
  globalThis.PointerEvent = window.PointerEvent;
}

/* ------------------------------------------------------------------ *
 * ResizeObserver
 * ------------------------------------------------------------------ */
if (typeof globalThis.ResizeObserver === 'undefined') {
  class ResizeObserverPolyfill implements ResizeObserver {
    public constructor(private readonly callback: ResizeObserverCallback) {}

    public observe(): void {
      // 空实现 —— 测试环境不做真实测量
    }

    public unobserve(): void {
      // 空实现
    }

    public disconnect(): void {
      // 空实现
    }
  }

  globalThis.ResizeObserver = ResizeObserverPolyfill;
  window.ResizeObserver = ResizeObserverPolyfill;
}

/* ------------------------------------------------------------------ *
 * matchMedia
 * ------------------------------------------------------------------ */

if (typeof window.matchMedia === 'undefined') {
  window.matchMedia = ((query: string): MediaQueryList => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

/* ------------------------------------------------------------------ *
 * DOMRect
 * ------------------------------------------------------------------ */

if (typeof globalThis.DOMRect === 'undefined') {
  class DOMRectPolyfill implements DOMRect {
    public readonly x: number;
    public readonly y: number;
    public readonly width: number;
    public readonly height: number;
    public readonly top: number;
    public readonly right: number;
    public readonly bottom: number;
    public readonly left: number;

    constructor(x = 0, y = 0, width = 0, height = 0) {
      this.x = x;
      this.y = y;
      this.width = width;
      this.height = height;
      this.top = y;
      this.left = x;
      this.right = x + width;
      this.bottom = y + height;
    }

    public toJSON(): Record<string, number> {
      return {
        x: this.x,
        y: this.y,
        width: this.width,
        height: this.height,
        top: this.top,
        right: this.right,
        bottom: this.bottom,
        left: this.left,
      };
    }

    public static fromRect(rect?: DOMRectInit): DOMRect {
      return new DOMRectPolyfill(rect?.x ?? 0, rect?.y ?? 0, rect?.width ?? 0, rect?.height ?? 0);
    }
  }

  globalThis.DOMRect = DOMRectPolyfill as unknown as typeof DOMRect;
  window.DOMRect = DOMRectPolyfill as unknown as typeof DOMRect;
}

/* ------------------------------------------------------------------ *
 * scrollIntoView
 * ------------------------------------------------------------------ */

if (typeof Element.prototype.scrollIntoView !== 'function') {
  Element.prototype.scrollIntoView = function scrollIntoView(): void {
    // 空实现 —— 测试环境不做真实滚动
  };
}
