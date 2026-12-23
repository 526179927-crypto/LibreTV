/**
 * Cloudflare Workers (workerd) 专用 undici 适配层，仅在 CF_WORKERS_BUILD=1 时通过
 * next.config.ts 的 webpack alias 替换 Node 版 undici。
 *
 * 原因：Node 版 undici 在模块加载时会调用 WebAssembly.compile() 编译 llhttp 解析器，
 * 而 workerd 禁止运行时 WASM 代码生成（CompileError: Wasm code generation disallowed
 * by embedder）。LibreTV 所有出网请求已在 src/lib/ssrf.ts 的
 * checkUpstreamAllowed / checkLiveUrlAllowed（字面量 + node:dns DoH + 逐跳重定向）
 * 完成 SSRF 校验；Workers 原生 fetch 负责实际联网，功能与安全语义均保留。
 *
 * Node.js / Docker 构建不会使用本文件，仍使用官方 undici 的连接级 DNS Rebinding 防护。
 */

export class Agent {
  constructor(_options = {}) {}
  async close() {}
  async destroy() {}
}

export class ProxyAgent {
  constructor(_options = {}) {}
  async close() {}
  async destroy() {}
}

export function buildConnector(_options = {}) {
  return () => {};
}

// 在 ssrf.ts 包装 globalThis.fetch 之前捕获原生实现，避免包装器递归调用自身
const nativeFetch = globalThis.fetch.bind(globalThis);

export function fetch(input, init = {}) {
  const { dispatcher: _dispatcher, ...rest } = init || {};
  return nativeFetch(input, rest);
}

export default { Agent, ProxyAgent, buildConnector, fetch };
