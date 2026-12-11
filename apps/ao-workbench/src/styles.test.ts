import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('.', import.meta.url));

const PALETTE = new Set([
  '#ffffff',
  '#fafafa',
  '#f5f5f5',
  '#e5e5e5',
  '#d4d4d4',
  '#a3a3a3',
  '#666666',
  '#525252',
  '#404040',
  '#262626',
  '#171717',
  '#0a0a0a',
  '#6d28d9',
  '#5b21b6',
  '#f5f3ff',
  '#15803d',
  '#f0fdf4',
  '#b91c1c',
  '#fef2f2',
]);

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return walk(path);
    return statSync(path).isFile() ? [path] : [];
  });
}

const files = walk(SRC).filter((path) => /\.(css|tsx)$/.test(path) && !path.endsWith('.test.tsx'));
const cssFiles = files.filter((path) => path.endsWith('.css'));

describe('克制 UI 静态门禁', () => {
  it('只使用冻结中性色 + 1 品牌色 + 2 状态色，无渐变/阴影/循环动画', () => {
    const forbidden = /linear-gradient|radial-gradient|box-shadow|text-shadow|drop-shadow|@keyframes|animation:/i;
    for (const path of files) {
      const content = readFileSync(path, 'utf8');
      for (const match of content.matchAll(/#[0-9a-fA-F]{3,8}/g)) {
        expect(PALETTE.has(match[0].toLowerCase()), `${path} 出现非令牌颜色 ${match[0]}`).toBe(true);
      }
      expect(forbidden.test(content), `${path} 出现渐变/阴影/动画`).toBe(false);
      expect(/[\u{1f300}-\u{1faff}\u{2600}-\u{27bf}\u{fe0f}]/u.test(content), `${path} 出现装饰 emoji`).toBe(false);
      expect(/style=\{\{[^}]*?(color|background|fontSize|fontWeight)/.test(content), `${path} 内联原始颜色或字号`).toBe(false);
    }
  });

  it('字号仅 12/14/16/18px，字重仅 400/500/700，间距落在 4px 网格', () => {
    for (const path of cssFiles) {
      const content = readFileSync(path, 'utf8');
      for (const match of content.matchAll(/font-size:\s*([^;]+);/g)) {
        const value = (match[1] ?? '').trim();
        if (value.startsWith('var(') || value === 'inherit') continue;
        const px = /^(\d+)px$/.exec(value);
        expect(px, `${path} 非法字号 ${value}`).not.toBeNull();
        expect([12, 14, 16, 18]).toContain(Number(px?.[1]));
      }
      for (const match of content.matchAll(/font-weight:\s*([^;]+);/g)) {
        const value = (match[1] ?? '').trim();
        if (value.startsWith('var(')) continue;
        expect([400, 500, 700]).toContain(Number(value));
      }
      for (const match of content.matchAll(/(?:padding|margin|gap|row-gap|column-gap)[a-z-]*:\s*([^;]+);/g)) {
        const value = match[1] ?? '';
        for (const number of value.matchAll(/(\d+)px/g)) {
          expect(Number(number[1]) % 4, `${path} 间距 ${value} 不在 4px 网格`).toBe(0);
        }
      }
    }
  });

  it('零外部 CDN / 图片 / 遥测：index.html 与源码不引用外网资源', () => {
    const html = readFileSync(fileURLToPath(new URL('../index.html', import.meta.url)), 'utf8');
    expect(/https?:\/\//.test(html)).toBe(false);
    for (const path of files) {
      const content = readFileSync(path, 'utf8');
      expect(/https?:\/\//.test(content), `${path} 引用外网地址`).toBe(false);
      expect(/<img|\.png|\.jpg|\.svg/.test(content), `${path} 引入图片资源`).toBe(false);
    }
  });
});