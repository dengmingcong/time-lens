/**
 * **多浮层模型**（005 US4 · FR-040 ~ FR-050）。
 *
 * 契约：`contracts/overlay-ui.md` §5；决策依据：research.md D7。
 *
 * ## 模型
 *
 * 一份 `OverlayInstance[]` 装下当前页面上**全部**的浮层；每个实例自带
 * `state.pinned`（是否已固定）。由此得到两条派生视图：
 *
 * | 视图 | 定义 | 上限 |
 * |------|------|------|
 * | **已固定** | `state.pinned === true` 的实例，按 `state.pinnedAt` 升序 | **5** |
 * | **未固定** | `state.pinned === false` 的实例 | 常态 **1** |
 *
 * ## 七条硬性约束
 *
 * 1. **双击新时间戳 MUST NOT 顶掉 / 关闭任何已固定的浮层**（FR-040 / O18）；
 * 2. 未固定的浮层 MUST 被新弹窗**顶掉**（FR-041 / O19）—— 新弹窗只清理
 *    **未固定**的那些，已固定的一个都不动；
 * 3. 已固定浮层 MUST **不超过 5** 个；超出时 MUST 移除**最早固定**的那个
 *    并给用户一句**可见提示**（FR-047 / O20）—— MUST NOT 静默移除；
 * 4. 每个浮层 MUST **独立**管理自己的固定状态 / 计时器 / 拖动 / 关闭
 *    （FR-043 / O21）—— 一个浮层的「取消固定」MUST NOT 影响其它浮层；
 * 5. 站点被关停 / 扩展被禁用时 MUST 销毁**全部**浮层（FR-044 / O22）；
 * 6. 时区列表变化时 MUST 刷新**全部**已打开的浮层，显示格式仍按
 *    **创建时定格**（FR-045 / O23）；
 * 7. MUST NOT 为「避免重叠」自动挪位或错开（FR-049 / O24）—— 位置由
 *    `popup-render.ts` 按**各自**的选区矩形决定。
 *
 * ## ⚠️ 为什么「取消固定」MUST NOT 顶掉临时浮层
 *
 * `data-model.md` 的状态流转图画的是「取消固定 → 变回 temp」，但那与
 * **FR-043**（「一个浮层的取消固定 MUST NOT 影响其它浮层」）冲突：若此刻
 * 页面上还有一个临时浮层，把它顶掉就是「影响了其它浮层」。
 *
 * → 裁决：**取消固定只改目标浮层自己的状态**（并按 T039 重新计满一个完整的
 *   自动消失时长）。此后页面上**可能**同时存在两个未固定的浮层（一个临时 +
 *   一个刚被取消固定的）—— 这是 FR-043 的必然结果，且**下一次双击**会把
 *   它们一起顶掉（约束 2），未固定的浮层本来就只活 `autoDismissMs` 秒。
 */

/** 同时存在的**已固定**浮层上限（FR-047 / SC-022）。 */
export const MAX_PINNED_OVERLAYS = 5;

/** 固定上限溢出时的**可见提示**（英文 —— 界面语言 MUST 是英文）。 */
export const PINNED_LIMIT_MESSAGE = 'Pinned limit reached — the oldest pinned overlay was removed.';

/** 可见提示（**英文** —— 界面语言 MUST 是英文）。 */
export interface OverlayNotice {
  /** 提示文案。 */
  readonly text: string;
  /**
   * 序号 —— 同一条文案**再次**出现时也能重新触发显示。
   *
   * ⚠️ 没有它就会踩坑：React 的 `useEffect` 按**值**比较依赖，
   *   而两次溢出的文案**完全一样** → 第二次不会重新显示提示
   *   → 用户看到「静默移除」（违反 FR-047）。
   */
  readonly seq: number;
}

/** 一个浮层的**可变状态**。 */
export interface OverlayState {
  /** 是否已固定。 */
  pinned: boolean;
  /** 固定时刻（Unix 毫秒）—— 用于判定「最早固定」的那个。 */
  pinnedAt: number | null;
  /** 可见提示（如固定上限溢出）—— `null` 表示没有提示。 */
  notice: OverlayNotice | null;
}

/** 一个浮层实例（模型层）。 */
export interface OverlayInstance {
  /** 唯一标识。 */
  readonly id: string;
  /** 被识别出的时间戳时刻（Unix 毫秒）—— **创建时定格**。 */
  readonly epochMs: number;
  /** 显示格式串 —— **创建时定格**（FR-045：格式变更不影响老浮层）。 */
  readonly pattern: string;
  /** 选区起点的强引用（位置失效判定用）。 */
  readonly anchor: Text | null;
  /** 出现时的选区矩形（**这个浮层自己的**位置线索，FR-049）。 */
  readonly rect: DOMRect;
  /** 可变状态。 */
  readonly state: OverlayState;
  /** 视图（宿主 + React 根）—— 由入口实现。 */
  readonly view: OverlayView;
}

/** 浮层的**视图** —— 由入口（`src/contents/timelens.ts`）实现。 */
export interface OverlayView {
  /** 宿主元素 —— 检测器据此排除浮层内部的事件（SC-025）。 */
  readonly host: HTMLElement;
  /** 重绘（固定状态 / 提示变化）。 */
  repaint(): void;
  /** 重新计算各时区行并重绘（时区列表变化时）。 */
  refresh(): void;
  /** 固定状态变化 → 停 / 启自动消失计时。 */
  setPinned(pinned: boolean): void;
  /** 释放资源（卸载 React 根、移除宿主、停计时）。 */
  dispose(): void;
}

/** 创建视图时交给入口的参数。 */
export interface OverlayCreateInput {
  /** 唯一标识。 */
  readonly id: string;
  /** 被识别出的时间戳时刻（Unix 毫秒）。 */
  readonly epochMs: number;
  /** 显示格式串（**创建时定格**）。 */
  readonly pattern: string;
  /** 选区起点的强引用。 */
  readonly anchor: Text | null;
  /** 出现时的选区矩形。 */
  readonly rect: DOMRect;
  /** 读取该浮层当前的**可变状态** —— 视图重绘时用它取「是否固定 / 有无提示」。 */
  readonly getState: () => OverlayState;
  /** 固定这个浮层。 */
  readonly onPin: () => void;
  /** 取消固定这个浮层。 */
  readonly onUnpin: () => void;
  /** 关闭这个浮层。 */
  readonly onClose: () => void;
}

/** 管理器的配置。 */
export interface OverlayManagerOptions {
  /** 创建一个浮层的视图。 */
  create(input: OverlayCreateInput): OverlayView;
  /** 已固定浮层的上限（默认 {@link MAX_PINNED_OVERLAYS}）。 */
  maxPinned?: number;
}

/** 多浮层管理器。 */
export interface OverlayManager {
  /**
   * 双击新时间戳 → 建一个新的**临时**浮层。
   *
   * 先顶掉**全部未固定**的浮层（FR-041），**已固定的一个都不动**（FR-040）。
   */
  showTemporary(input: {
    epochMs: number;
    pattern: string;
    anchor: Text | null;
    rect: DOMRect;
  }): OverlayInstance;
  /** 固定某个浮层。 */
  pin(id: string): void;
  /** 取消固定某个浮层（**只影响它自己**）。 */
  unpin(id: string): void;
  /** 关闭某个浮层（**只影响它自己**）。 */
  close(id: string): void;
  /** 销毁**全部**浮层（站点被关停 / 扩展被禁用）。 */
  destroyAll(): void;
  /** 刷新**全部**已打开的浮层（时区列表变化）。 */
  refreshAll(): void;
  /** 当前全部实例的快照。 */
  readonly instances: OverlayInstance[];
  /** 当前全部宿主的快照（检测器排除用）。 */
  readonly hosts: HTMLElement[];
}

/**
 * 创建一个多浮层管理器。
 *
 * @param options 配置（视图工厂 + 上限）
 */
export function createOverlayManager(options: OverlayManagerOptions): OverlayManager {
  const maxPinned = options.maxPinned ?? MAX_PINNED_OVERLAYS;
  const instances: OverlayInstance[] = [];
  let sequence = 0;
  /** 提示序号（每次溢出 +1）—— 见 {@link OverlayNotice.seq}。 */
  let noticeSeq = 0;

  const find = (id: string): OverlayInstance | undefined =>
    instances.find((instance) => instance.id === id);

  const dispose = (instance: OverlayInstance): void => {
    const index = instances.indexOf(instance);
    if (index !== -1) {
      instances.splice(index, 1);
    }
    instance.view.dispose();
  };

  const manager: OverlayManager = {
    get instances(): OverlayInstance[] {
      return instances.slice();
    },

    get hosts(): HTMLElement[] {
      return instances.map((instance) => instance.view.host);
    },

    showTemporary(input): OverlayInstance {
      // 顶掉**未固定**的浮层 —— 已固定的一个都不动（FR-040 / O18）
      for (const instance of instances.slice()) {
        if (!instance.state.pinned) {
          dispose(instance);
        }
      }

      sequence += 1;
      const id = `overlay-${sequence}`;

      // 状态对象先建好 → 视图在创建时就能读到它（避免「先有视图后有实例」的环）
      const state: OverlayState = { pinned: false, pinnedAt: null, notice: null };

      const view = options.create({
        id,
        epochMs: input.epochMs,
        pattern: input.pattern,
        anchor: input.anchor,
        rect: input.rect,
        getState: () => state,
        onPin: () => manager.pin(id),
        onUnpin: () => manager.unpin(id),
        onClose: () => manager.close(id),
      });

      const instance: OverlayInstance = {
        id,
        epochMs: input.epochMs,
        pattern: input.pattern,
        anchor: input.anchor,
        rect: input.rect,
        state,
        view,
      };

      instances.push(instance);
      return instance;
    },

    pin(id): void {
      const instance = find(id);
      if (!instance || instance.state.pinned) {
        return;
      }

      instance.state.pinned = true;
      instance.state.pinnedAt = Date.now();
      instance.view.setPinned(true);
      instance.view.repaint();

      // 溢出：移除**最早固定**的那个，并给一句可见提示（FR-047 / O20）
      const pinned = instances.filter((item) => item.state.pinned);
      if (pinned.length > maxPinned) {
        const oldest = pinned.reduce((a, b) =>
          (a.state.pinnedAt ?? 0) <= (b.state.pinnedAt ?? 0) ? a : b,
        );
        dispose(oldest);

        noticeSeq += 1;
        instance.state.notice = { text: PINNED_LIMIT_MESSAGE, seq: noticeSeq };
        instance.view.repaint();
      }
    },

    unpin(id): void {
      const instance = find(id);
      if (!instance || !instance.state.pinned) {
        return;
      }

      // ⚠️ MUST NOT 影响其它浮层（FR-043 / O21）—— 只改目标自己
      instance.state.pinned = false;
      instance.state.pinnedAt = null;
      // 取消固定 → **重新计满**一个完整的自动消失时长（不恢复剩余时间）
      instance.view.setPinned(false);
      instance.view.repaint();
    },

    close(id): void {
      const instance = find(id);
      if (!instance) {
        return;
      }
      dispose(instance);
    },

    destroyAll(): void {
      for (const instance of instances.slice()) {
        dispose(instance);
      }
    },

    refreshAll(): void {
      for (const instance of instances.slice()) {
        instance.view.refresh();
      }
    },
  };

  return manager;
}
