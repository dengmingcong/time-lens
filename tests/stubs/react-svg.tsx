import { createElement, type SVGProps } from 'react';

/**
 * `react:*.svg` 在 Vitest 下的替身。
 *
 * Plasmo 的 `react:` 管线把 SVG 源码转成 React 组件；Vite 不认识这个管线，
 * 所以在 `vitest.config.ts` 里把它别名到本文件。
 *
 * ⚠️ 这里刻意**只透传 props、不补 `viewBox`** —— 真实的 Plasmo 产物同样没有
 * `viewBox`（Parcel 的 SVGO 会剥掉它，见 research.md §16.6）→ 这样
 * 「组件 MUST 自己补上 viewBox，否则内联的 SVG 只会裁剪、不会缩放」
 * 这条断言在单测里才**真的有意义**（而不是被替身兜住）。
 */
export default function SvgStub(props: SVGProps<SVGSVGElement>) {
  return createElement('svg', props);
}
