/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';

/**
 * Production Content-Security-Policy: the page may load code, styles, images, sounds and data
 * only from its own origin. No third-party scripts, ad networks, trackers, frames or beacons can
 * load even if someone adds them later by mistake. Build-only, so Vite's dev server keeps working.
 */
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "font-src 'self'",
  "object-src 'none'",
  "frame-src 'none'",
  "worker-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

function contentSecurityPolicy(): Plugin {
  return {
    name: 'cat-hunt-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      // Right after <meta charset>, before any script or stylesheet it governs.
      handler: (html) =>
        html.replace(
          /(<meta charset="utf-8" \/>)/,
          `$1\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />\n    <meta name="referrer" content="no-referrer" />`,
        ),
    },
  };
}

// GitHub Pages serves the site from /<repo>/. CI passes BASE_PATH from actions/configure-pages;
// locally a relative base works for any sub-path.
export default defineConfig({
  base: process.env.BASE_PATH ? `${process.env.BASE_PATH.replace(/\/$/, '')}/` : './',
  build: { target: 'es2020', assetsInlineLimit: 0, modulePreload: { polyfill: false } },
  plugins: [contentSecurityPolicy()],
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
});
