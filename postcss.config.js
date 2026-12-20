/**
 * PostCSS 配置 —— Plasmo 官方文档化的 Tailwind v3 接入方式。
 *
 * ⚠️ 文件名 MUST 是 `.js`，MUST NOT 是 `.cjs` —— `.cjs` 会被 Parcel 误当 JSON 解析而失败
 * （research.md D6 / D8 约束 7）。
 *
 * ⚠️ 本项目 `package.json` 声明了 `"type": "module"` → `.js` 即 ESM，
 * 因此这里 MUST 用 `export default`（MUST NOT 用 `module.exports`）。
 */
export default {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
};
