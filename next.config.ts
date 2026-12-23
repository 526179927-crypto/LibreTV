import type { NextConfig } from 'next';
import fs from 'node:fs';
import path from 'node:path';

/** 版本号以 package.json 为单一来源，构建时注入 process.env.APP_VERSION（/api/status 使用） */
function readAppVersion(): string {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8')) as {
      version?: string;
    };
    return pkg.version || '0.0.0';
  } catch {
    return '0.0.0';
  }
}

const nextConfig: NextConfig = {
  // standalone 输出仅供 Docker 镜像构建使用（DOCKER_BUILD=1）；
  // 本地 next start 在 standalone 模式下不受支持，故按环境切换
  output: process.env.DOCKER_BUILD === '1' ? 'standalone' : undefined,
  reactStrictMode: true,
  env: { APP_VERSION: readAppVersion() },
  // 采集站/豆瓣等上游地址在运行时由用户配置，构建期无法枚举，关闭图片优化改用 <img>
  images: { unoptimized: true },
  // 仅在 Cloudflare Workers 构建（CF_WORKERS_BUILD=1）下替换 Node 专用 undici：
  // 其 llhttp WASM 在 workerd 中无法编译，详见 cloudflare/undici-workerd-stub.mjs。
  // 普通 next build / Docker 构建不设置该变量，行为与官方完全一致。
  ...(process.env.CF_WORKERS_BUILD === '1'
    ? {
        webpack(config: { resolve?: { alias?: Record<string, unknown> } }) {
          config.resolve = config.resolve || {};
          config.resolve.alias = {
            ...config.resolve.alias,
            undici$: path.join(process.cwd(), 'cloudflare/undici-workerd-stub.mjs'),
          };
          return config;
        },
      }
    : {}),
};

export default nextConfig;
