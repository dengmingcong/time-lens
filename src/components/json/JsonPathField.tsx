import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { cn } from '@/lib/utils';
import {
  collectAllFieldSuggestions,
  collectFieldSuggestions,
  resolveBaseNode,
  type JsonFieldSuggestion,
  type JsonFieldType,
} from '@/lib/json-preview';

/**
 * JMESPath 表达式输入框 —— 字段自动补全 + 括号/引号**自动配对**。
 *
 * 契约：specs/005-brand-refresh/contracts/json-page.md §2.2。
 *
 * ## 四条约束
 *
 * 1. **补全候选来自「已解析的 JSON」** —— 没有 JSON（解析失败 / 空）时
 *    MUST NOT 给候选（凭空猜字段名只会误导人）。
 * 2. **自动配对**：`{` `[` `(` `"` `'` 输入后自动补上闭合符；光标停在中间。
 *    在闭合符上再按一次闭合符 → **只移动光标**（不重复插入）。
 * 3. **键盘**：↑ / ↓ 选候选，Enter / Tab 采用，`Esc` 关闭；输入框里
 *    没有候选打开时，Enter = 提交转换。
 * 4. **光标位置 MUST 用 React 的方式还原** —— 记在 `pendingCaretRef` 里，
 *    由 `useLayoutEffect` 在新值落地后设置。MUST NOT 依赖
 *    `requestAnimationFrame` / `setTimeout` 的时序（标签页在后台时
 *    rAF 可能根本不触发）。
 */

/** 一对括号。 */
const PAIRS: Record<string, string> = {
  '{': '}',
  '[': ']',
  '(': ')',
  '"': '"',
  "'": "'",
};

/** 可以「越位覆盖」的闭合符。 */
const CLOSE_CHARS = new Set(['}', ']', ')', '"', "'"]);

/** 标识符片段（用于判断「光标前是不是一个字段名的开头」）。 */
const IDENTIFIER_PATTERN = /^[A-Za-z0-9_]*$/;

/** 建议列表里最多显示多少条。 */
const MAX_SUGGESTIONS = 12;

/** 原型里的短类型标签。 */
const TYPE_LABEL: Record<JsonFieldType, string> = {
  timestamp: 'ts',
  string: 'str',
  number: 'num',
  boolean: 'boolean',
  null: 'null',
  array: 'array',
  object: 'object',
};

/** 补全的**上下文** —— 由光标前的文本推出来。 */
interface SuggestionContext {
  /** 基准路径（要在这个节点里找字段）。 */
  basePath: string;
  /** 用户已经敲出来的前缀。 */
  prefix: string;
  /** 是否在 `{...}` 投影里。 */
  inHashEntry: boolean;
  /** 插入时用 `key: key` 还是只用 `key`。 */
  useAlias: boolean;
}

/**
 * 从光标前的文本推出补全上下文。
 *
 * 认得两种形状：
 *
 * - `events[*].ty` → 基准路径 `events[*]`，前缀 `ty`；
 * - `events[*].{ty` → 基准路径 `events[*]`，前缀 `ty`，**在投影里**。
 */
function deriveContext(before: string): SuggestionContext | null {
  // 投影里：`{` 之后、当前这一段还没写冒号
  const lastOpen = before.lastIndexOf('{');
  const lastClose = before.lastIndexOf('}');
  if (lastOpen > lastClose) {
    const basePath = before
      .slice(0, lastOpen)
      .replace(/\.\s*$/, '')
      .trim();
    const segment =
      before
        .slice(lastOpen + 1)
        .split(',')
        .pop() ?? '';
    const afterColon = segment.includes(':');
    const prefix = (afterColon ? (segment.split(':').pop() ?? '') : segment).trim();
    if (!IDENTIFIER_PATTERN.test(prefix)) {
      return null;
    }
    return { basePath, prefix, inHashEntry: true, useAlias: !afterColon };
  }

  // 普通路径：最后一个点之后的那一段
  const dotIndex = before.lastIndexOf('.');
  if (dotIndex === -1) {
    return null;
  }
  const basePath = before.slice(0, dotIndex).trim();
  const prefix = before.slice(dotIndex + 1);
  if (!IDENTIFIER_PATTERN.test(prefix)) {
    return null;
  }

  return { basePath, prefix, inHashEntry: false, useAlias: false };
}

/** 组件属性。 */
interface JsonPathFieldProps {
  /** 当前表达式。 */
  value: string;
  /** 表达式变化。 */
  onValueChange: (value: string) => void;
  /** 提交（Enter / 点「Convert」）。 */
  onSubmit: () => void;
  /** 已解析的 JSON —— 补全候选的来源；解析失败时传 `undefined`。 */
  data: unknown;
  /** 输入框是否禁用。 */
  disabled?: boolean;
  /** 输入框的 placeholder。 */
  placeholder?: string;
}

export default function JsonPathField({
  value,
  onValueChange,
  onSubmit,
  data,
  disabled = false,
  placeholder,
}: JsonPathFieldProps): React.JSX.Element {
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  /** 新值落地后要还原的光标位置。 */
  const pendingCaretRef = useRef<number | null>(null);
  /** 新值落地后要刷新的补全上下文（自动配对 `{` 后立即展开候选）。 */
  const pendingSuggestRef = useRef<{ text: string; caret: number } | null>(null);
  /** 算候选时的光标位置（采用候选时要用它切前缀）。 */
  const caretRef = useRef(0);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const [context, setContext] = useState<SuggestionContext | null>(null);

  /**
   * 候选清单 —— 优先用「基准节点」的字段；基准节点定位不到时，
   * 退回「整份文档里出现过的字段名」。
   */
  const candidates = useMemo<JsonFieldSuggestion[]>(() => {
    if (data === undefined || context === null) {
      return [];
    }

    const node = resolveBaseNode(data, context.basePath);
    const scoped = node === undefined ? [] : collectFieldSuggestions(node);
    const source = scoped.length > 0 ? scoped : collectAllFieldSuggestions(data);

    const filtered = source.filter((item) =>
      item.key.toLowerCase().startsWith(context.prefix.toLowerCase()),
    );
    return filtered.slice(0, MAX_SUGGESTIONS);
  }, [context, data]);

  /** 候选变化后，把选中项复位到第一条。 */
  useEffect(() => {
    setSelectedIndex(0);
  }, [candidates]);

  /** 键盘切换候选时把高亮项滚入可视区域。 */
  useEffect(() => {
    if (!open) {
      return;
    }
    const active = dropdownRef.current?.querySelector<HTMLElement>('.ac-item.selected');
    active?.scrollIntoView({ block: 'nearest' });
  }, [open, selectedIndex]);

  /** 关掉候选列表。 */
  const closeSuggestions = useCallback(() => {
    setOpen(false);
    setContext(null);
  }, []);

  /**
   * 依据「文本 + 光标」刷新候选。
   *
   * ⚠️ MUST 传**文本与光标**进来，MUST NOT 回头去读 DOM ——
   *    受控输入框在新值落地前，DOM 里的值还是旧的。
   */
  const updateSuggestions = useCallback(
    (text: string, caret: number): void => {
      caretRef.current = caret;
      const nextContext = deriveContext(text.slice(0, caret));
      if (nextContext === null) {
        closeSuggestions();
        return;
      }
      setContext(nextContext);
      setOpen(true);
    },
    [closeSuggestions],
  );

  /** 新值落地后还原光标（自动配对 / 采用候选之后）。 */
  useLayoutEffect(() => {
    const pending = pendingCaretRef.current;
    const input = inputRef.current;
    if (pending !== null && input !== null) {
      pendingCaretRef.current = null;
      input.setSelectionRange(pending, pending);
    }
    const pendingSuggest = pendingSuggestRef.current;
    if (pendingSuggest !== null) {
      pendingSuggestRef.current = null;
      updateSuggestions(pendingSuggest.text, pendingSuggest.caret);
    }
  }, [updateSuggestions, value]);

  /** 采用一条候选。 */
  const applySuggestion = useCallback(
    (index: number) => {
      const chosen = candidates[index];
      if (chosen === undefined || context === null) {
        closeSuggestions();
        return;
      }

      const caret = caretRef.current;
      const before = value.slice(0, caret);
      const after = value.slice(caret);
      const insertion = context.useAlias ? `${chosen.key}: ${chosen.key}` : chosen.key;
      const nextValue = `${before.slice(0, before.length - context.prefix.length)}${insertion}${after}`;

      onValueChange(nextValue);
      pendingCaretRef.current = before.length - context.prefix.length + insertion.length;
      closeSuggestions();
      inputRef.current?.focus();
    },
    [candidates, closeSuggestions, context, onValueChange, value],
  );

  /** 输入框的键盘处理。 */
  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>): void => {
    if (open && candidates.length > 0) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setSelectedIndex((current) => (current + 1) % candidates.length);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setSelectedIndex((current) => (current - 1 + candidates.length) % candidates.length);
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        applySuggestion(selectedIndex);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        closeSuggestions();
        return;
      }
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      closeSuggestions();
      event.currentTarget.blur();
      onSubmit();
      return;
    }

    const input = event.currentTarget;
    const start = input.selectionStart ?? 0;
    const end = input.selectionEnd ?? 0;
    const text = input.value;
    const nextChar = text[start];

    // Backspace：光标夹在一对括号中间 → 两个一起删
    if (event.key === 'Backspace' && start === end && start > 0) {
      const previous = text[start - 1];
      if (PAIRS[previous] !== undefined && PAIRS[previous] === nextChar) {
        event.preventDefault();
        onValueChange(`${text.slice(0, start - 1)}${text.slice(end + 1)}`);
        pendingCaretRef.current = start - 1;
        return;
      }
    }

    // 在闭合符上再按一次 → 只越过它，不重复插入
    if (CLOSE_CHARS.has(event.key) && start === end && nextChar === event.key) {
      event.preventDefault();
      input.setSelectionRange(start + 1, start + 1);
      return;
    }

    // 自动配对
    const closing = PAIRS[event.key];
    if (closing !== undefined && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      const selected = text.slice(start, end);
      const nextText = `${text.slice(0, start)}${event.key}${selected}${closing}${text.slice(end)}`;
      const nextCaret = start + 1;
      onValueChange(nextText);
      pendingCaretRef.current = nextCaret;
      pendingSuggestRef.current = { text: nextText, caret: nextCaret };
    }
  };

  const showDropdown = open && candidates.length > 0;

  return (
    <div className="path-input-wrap">
      <div className="path-input-group">
        <span className="path-prefix">JMESPath</span>
        <input
          ref={inputRef}
          type="text"
          className="path-input"
          value={value}
          spellCheck={false}
          autoComplete="off"
          disabled={disabled}
          placeholder={placeholder}
          aria-label="JMESPath expression"
          aria-autocomplete="list"
          aria-controls="acDropdown"
          aria-expanded={showDropdown}
          onChange={(event) => {
            const input = event.currentTarget;
            onValueChange(input.value);
            updateSuggestions(input.value, input.selectionStart ?? input.value.length);
          }}
          onKeyDown={handleKeyDown}
          onBlur={() => window.setTimeout(closeSuggestions, 120)}
        />
      </div>

      {showDropdown ? (
        <div
          ref={dropdownRef}
          id="acDropdown"
          className="ac-dropdown open"
          role="listbox"
          aria-label="Field suggestions"
        >
          <div className="ac-head">
            <span>Fields</span>
            <span>↑↓ · Enter</span>
          </div>
          {candidates.map((item, index) => (
            <button
              key={item.key}
              type="button"
              role="option"
              aria-selected={index === selectedIndex}
              className={cn('ac-item', index === selectedIndex && 'selected')}
              onMouseDown={(event) => {
                event.preventDefault();
                applySuggestion(index);
              }}
            >
              <span className="ac-key">{item.key}</span>
              <span className={cn('ac-type', item.type === 'timestamp' && 'ts')}>
                {TYPE_LABEL[item.type]}
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
