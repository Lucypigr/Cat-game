/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

// GitHub Pages serves the site from /<repo>/. CI passes BASE_PATH from actions/configure-pages;
// locally a relative base works for any sub-path.
export default defineConfig({
  base: process.env.BASE_PATH ? `${process.env.BASE_PATH.replace(/\/$/, '')}/` : './',
  build: { target: 'es2020', assetsInlineLimit: 0 },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
});
