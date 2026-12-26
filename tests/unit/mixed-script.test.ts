import { cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import MixedScriptText from '../../src/components/MixedScriptText';
import { isCjkCharacter, splitByScript } from '../../src/lib/mixed-script';

/**
 * **中英混排**的间距（用户反馈第 2 条）。
 *
 * 「写日期时间格式化字符串的时候，英文和中文显得特别挤」——
 * 汉字是**全角**的，字形填满字宽 → 两侧几乎零留白，跟等宽英文贴在一起很挤。
 *
 * 修法：显示时把汉字**单独渲染**，给它们两侧留出余量。
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  cleanup();
});

describe('isCjkCharacter', () => {
  it('MUST 认出汉字、中文标点与全角符号', () => {
    expect(isCjkCharacter('年')).toBe(true);
    expect(isCjkCharacter('月')).toBe(true);
    expect(isCjkCharacter('。')).toBe(true);
    expect(isCjkCharacter('、')).toBe(true);
    expect(isCjkCharacter('（')).toBe(true);
  });

  it('MUST NOT 把英文 / 数字 / 半角符号当成汉字', () => {
    expect(isCjkCharacter('Y')).toBe(false);
    expect(isCjkCharacter('0')).toBe(false);
    expect(isCjkCharacter('-')).toBe(false);
    expect(isCjkCharacter(':')).toBe(false);
    expect(isCjkCharacter(' ')).toBe(false);
  });
});

describe('splitByScript', () => {
  it('MUST 把汉字段与英文段分开', () => {
    expect(splitByScript('YYYY年MM月DD日')).toEqual([
      { text: 'YYYY', cjk: false },
      { text: '年', cjk: true },
      { text: 'MM', cjk: false },
      { text: '月', cjk: true },
      { text: 'DD', cjk: false },
      { text: '日', cjk: true },
    ]);
  });

  it('相邻的汉字 MUST 合成**一段**（段与段的接缝才露不出来）', () => {
    expect(splitByScript('年月日')).toEqual([{ text: '年月日', cjk: true }]);
  });

  it('纯英文 MUST 只有一段', () => {
    expect(splitByScript('YYYY-MM-DD HH:mm:ss')).toEqual([
      { text: 'YYYY-MM-DD HH:mm:ss', cjk: false },
    ]);
  });

  it('空文本 MUST 返回一段空串（不返回空数组）', () => {
    expect(splitByScript('')).toEqual([{ text: '', cjk: false }]);
  });
});

describe('MixedScriptText', () => {
  it('MUST 把汉字段**单独渲染**，并给它两侧留出余量', () => {
    const { container } = render(createElement(MixedScriptText, { text: 'YYYY年MM月' }));

    const cjk = container.querySelector('[data-cjk="true"]');
    expect(cjk).not.toBeNull();
    expect(cjk?.textContent).toBe('年');
    // 两侧留白 + 字内间距
    expect(cjk?.getAttribute('class')).toContain('[padding-inline:0.26em]');
    expect(cjk?.getAttribute('class')).toContain('[letter-spacing:0.06em]');
  });

  it('MUST 保持**文字原样**（不增删字符）', () => {
    const { container } = render(
      createElement(MixedScriptText, { text: 'YYYY年MM月DD日 HH:mm:ss' }),
    );

    expect(container.textContent).toBe('YYYY年MM月DD日 HH:mm:ss');
  });

  it('纯英文 MUST NOT 被拆成一堆 span（保持紧凑）', () => {
    const { container } = render(createElement(MixedScriptText, { text: 'YYYY-MM-DD HH:mm:ss' }));

    expect(container.querySelectorAll('[data-cjk="true"]').length).toBe(0);
  });

  it('MUST 接受外层的类名（字体 / 字号 / 颜色照旧传给外层）', () => {
    const { container } = render(
      createElement(MixedScriptText, { text: '年', className: 'font-mono text-xs' }),
    );

    expect(container.firstElementChild?.getAttribute('class')).toContain('font-mono');
  });
});
