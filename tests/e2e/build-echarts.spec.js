// scripts/build-echarts.mjs: the ECharts bundle vite.config.js copies to js/echarts/echarts.js
// (drawing it is home.spec.js's job). No browser needed.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { root } from './helpers.js';
import { ensureECharts, echartsFile, echartsDir } from '../../scripts/build-echarts.mjs';

const { version } = JSON.parse(fs.readFileSync(path.join(root, 'node_modules/echarts/package.json'), 'utf8'));
const key = path.join(echartsDir, 'key');

test.describe.configure({ mode: 'serial' });

test('builds one classic script that sets its own global, with the licence', () => {
  expect(ensureECharts()).toBe(echartsFile);
  const js = fs.readFileSync(echartsFile, 'utf8');
  expect(js.startsWith(`/*! ECharts ${version} `)).toBe(true);
  expect(js).toContain('Apache-2.0');
  expect(js).toContain('__laECharts');
  expect(js).not.toMatch(/^\s*(import|export)\s/m); // a module would not load as a classic script
  expect(fs.statSync(echartsFile).size).toBeLessThan(700 * 1024); // the pie only, not the full ECharts
});

test('does not rebuild when ECharts and the entry are the same, and does when they change', () => {
  ensureECharts();
  const built = fs.statSync(echartsFile).mtimeMs;
  ensureECharts();
  expect(fs.statSync(echartsFile).mtimeMs).toBe(built);

  // Another ECharts version or another entry give another key: the stale bundle is rebuilt
  fs.writeFileSync(key, 'stale');
  ensureECharts();
  expect(fs.readFileSync(key, 'utf8')).not.toBe('stale');
  expect(fs.statSync(echartsFile).mtimeMs).toBeGreaterThan(built);
});

test('rebuilds a bundle that went missing', () => {
  fs.rmSync(echartsFile);
  ensureECharts();
  expect(fs.existsSync(echartsFile)).toBe(true);
});
