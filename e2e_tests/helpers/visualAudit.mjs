import fs from 'node:fs';
import path from 'node:path';
import { expect } from '@playwright/test';
import { SCREENSHOTS_DIR } from './env.mjs';

export function attachErrorCollectors(page) {
  const consoleErrors = [];
  const pageErrors = [];
  const serverErrors = [];
  const hardcodedPortRequests = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });

  page.on('pageerror', (err) => {
    pageErrors.push(err?.message || String(err));
  });

  page.on('response', (res) => {
    const url = res.url();
    if (res.status() >= 500) {
      serverErrors.push(`${res.status()} ${url}`);
    }
  });

  page.on('request', (req) => {
    const url = req.url();
    if (/^https?:\/\/(localhost|127\.0\.0\.1):8000\b/i.test(url)) {
      hardcodedPortRequests.push(url);
    }
  });

  return {
    consoleErrors,
    pageErrors,
    serverErrors,
    hardcodedPortRequests,
    reset() {
      consoleErrors.length = 0;
      pageErrors.length = 0;
      serverErrors.length = 0;
      hardcodedPortRequests.length = 0;
    },
    assertClean(
      contextLabel = 'page',
      { allowConsole404 = false, allowConsole401 = false, allowedConsolePatterns = [] } = {}
    ) {
      const filteredConsole = consoleErrors.filter((e) => {
        if (allowConsole404 && /\b404\b/.test(e)) return false;
        if (allowConsole401 && (/\b401\b/.test(e) || /unauthorized/i.test(e) || /auth initialization failed/i.test(e))) {
          return false;
        }
        for (const pat of allowedConsolePatterns) {
          if (pat instanceof RegExp ? pat.test(e) : e.includes(String(pat))) {
            return false;
          }
        }
        return true;
      });
      expect(pageErrors, `${contextLabel} uncaught pageErrors`).toEqual([]);
      expect(serverErrors, `${contextLabel} HTTP >=500 responses`).toEqual([]);
      expect(hardcodedPortRequests, `${contextLabel} hardcoded :8000 requests`).toEqual([]);
      expect(filteredConsole, `${contextLabel} console.error`).toEqual([]);
    },
  };
}

export async function assertCrispVectorLogo(page) {
  const result = await page.evaluate(() => {
    const rasterLogo = document.querySelector('img[src*="verified-icon"]');
    const brokenImgs = Array.from(document.querySelectorAll('img')).filter((img) => {
      const style = window.getComputedStyle(img);
      const visible = style.display !== 'none' && style.visibility !== 'hidden' && img.offsetParent !== null;
      return visible && (!img.complete || img.naturalWidth === 0);
    });

    const isElementAndAncestorsVisible = (el) => {
      let cur = el;
      while (cur && cur.nodeType === 1) {
        const cs = window.getComputedStyle(cur);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) {
          return false;
        }
        cur = cur.parentElement;
      }
      return true;
    };

    const svgs = Array.from(document.querySelectorAll('svg')).filter((svg) => {
      if (svg.closest('button[aria-label*="close" i], button[aria-label*="menu" i], button[aria-label*="navigation" i]')) {
        return false;
      }
      if (!isElementAndAncestorsVisible(svg)) return false;
      const rect = svg.getBoundingClientRect();
      const onViewport =
        rect.width >= 16 &&
        rect.height >= 16 &&
        rect.right > 0 &&
        rect.left < window.innerWidth &&
        rect.bottom > 0 &&
        rect.top < window.innerHeight;
      if (!onViewport) return false;

      const aria = (svg.getAttribute('aria-label') || '').toLowerCase();
      if (aria.includes('verified')) return true;

      // Fallback for brand SVG without aria-label: must not be a Lucide/small icon button and must sit inside a brand wrapper containing "VerifiED"
      const cls = typeof svg.className?.baseVal === 'string' ? svg.className.baseVal : '';
      if (/\blucide\b/i.test(cls) || svg.closest('button')) return false;
      const wrapperText = (svg.parentElement?.parentElement?.textContent || '').toLowerCase();
      const viewBox = svg.getAttribute('viewBox') || '';
      return wrapperText.includes('verified') && (viewBox === '0 0 100 100' || svg.querySelectorAll('path, circle').length >= 2);
    });

    return {
      hasRasterLogo: Boolean(rasterLogo),
      brokenImgSrcs: brokenImgs.map((i) => i.getAttribute('src')),
      logoSvgCount: svgs.length,
      logoRects: svgs.map((s) => {
        const r = s.getBoundingClientRect();
        return { width: r.width, height: r.height, left: r.left, top: r.top };
      }),
    };
  });

  expect(result.hasRasterLogo, 'Must not render raster img[src*="verified-icon"]').toBe(false);
  expect(result.brokenImgSrcs, 'Visible <img> elements must load cleanly').toEqual([]);
  expect(result.logoSvgCount, 'Must render at least one visible, on-viewport crisp inline <svg> brand logo').toBeGreaterThan(0);
  expect(result.logoRects[0].width).toBeGreaterThanOrEqual(16);
  expect(result.logoRects[0].height).toBeGreaterThanOrEqual(16);
}

export async function assertTrueBlackDarkMode(page) {
  const audit = await page.evaluate(() => {
    const htmlDark = document.documentElement.classList.contains('dark');
    const allElements = Array.from(document.querySelectorAll('*'));
    const forbiddenDarkClasses = [];
    const forbiddenBlueGrayComputed = [];
    let hasTrueBlackSurface = false;

    const forbiddenClassRe = /\b(?:dark:)?bg-(?:gray-900|gray-800|gray-950|slate-900|slate-800)\b/;
    const forbiddenRgbSet = new Set([
      '17,24,39', // gray-900 (#111827)
      '31,41,55', // gray-800 (#1f2937)
      '3,7,18',   // gray-950 (#030712)
      '15,23,42', // slate-900 (#0f172a)
      '30,41,59', // slate-800 (#1e293b)
    ]);

    const parseRgb = (str) => {
      const m = str && str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
      if (!m) return null;
      return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: m[4] === undefined ? 1 : Number(m[4]) };
    };

    for (const el of allElements) {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;

      const cls = typeof el.className === 'string' ? el.className : '';
      if (forbiddenClassRe.test(cls)) {
        forbiddenDarkClasses.push(`${el.tagName}.${cls.slice(0, 100)}`);
      }

      const rgb = parseRgb(style.backgroundColor);
      if (!rgb || rgb.a === 0) continue;

      const rgbKey = `${rgb.r},${rgb.g},${rgb.b}`;
      if (forbiddenRgbSet.has(rgbKey)) {
        forbiddenBlueGrayComputed.push(`${el.tagName}:${style.backgroundColor}`);
      }

      if (
        (el.tagName === 'BODY' ||
          el.tagName === 'MAIN' ||
          el.tagName === 'ASIDE' ||
          el.tagName === 'HEADER' ||
          el.tagName === 'DIV') &&
        rgb.r <= 24 &&
        rgb.g <= 24 &&
        rgb.b <= 27 &&
        Math.max(rgb.r, rgb.g, rgb.b) - Math.min(rgb.r, rgb.g, rgb.b) <= 4
      ) {
        hasTrueBlackSurface = true;
      }
    }

    return {
      htmlDark,
      forbiddenDarkClasses,
      forbiddenBlueGrayComputed,
      hasTrueBlackSurface,
    };
  });

  expect(audit.htmlDark, 'html.dark class must be active').toBe(true);
  expect(
    audit.forbiddenDarkClasses,
    'No visible element may use bg-gray-900, bg-gray-800, bg-gray-950, bg-slate-900, or bg-slate-800'
  ).toEqual([]);
  expect(
    audit.forbiddenBlueGrayComputed,
    'No visible element may compute to gray-900/gray-800/gray-950/slate-900/slate-800 RGB'
  ).toEqual([]);
  expect(audit.hasTrueBlackSurface, 'Dark mode must use true-black / neutral-950 / zinc-950 surfaces').toBe(true);
}

export async function assertNoHorizontalOverflow(page, label = 'page') {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `${label} horizontal overflow: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`
  ).toBeLessThanOrEqual(metrics.innerWidth + 1);
}

export async function assertMotionSettled(page) {
  await page.waitForTimeout(450);
  const hiddenMain = await page.evaluate(() => {
    const main = document.querySelector('main') || document.body;
    const style = window.getComputedStyle(main);
    return Number(style.opacity) === 0;
  });
  expect(hiddenMain, 'Main container must not remain stuck at opacity: 0').toBe(false);
}

export async function captureAuditScreenshot(page, viewportName, theme, slug) {
  const dir = path.join(SCREENSHOTS_DIR, viewportName, theme);
  fs.mkdirSync(dir, { recursive: true });
  await page.waitForTimeout(350);
  const targetPath = path.join(dir, `${slug}.png`);
  await page.screenshot({ path: targetPath, fullPage: true });
  return targetPath;
}
