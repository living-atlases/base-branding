// Bundles app/js/widgets/echarts-lib.js (ECharts with what the home pies need) into one classic
// script, which vite.config.js copies to dist/js/echarts/echarts.js. vite.config.js calls it, so
// dev, build, demo and screenshots all get it; it only rebuilds when ECharts or the entry change.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const entry = path.join(root, 'app/js/widgets/echarts-lib.js');
export const echartsDir = path.join(root, 'node_modules/.cache/la-echarts');
export const echartsFile = path.join(echartsDir, 'echarts.js');

export function ensureECharts() {
  const { version } = JSON.parse(fs.readFileSync(path.join(root, 'node_modules/echarts/package.json'), 'utf8'));
  const key = crypto.createHash('sha1').update(version).update(fs.readFileSync(entry)).digest('hex');
  const stamp = path.join(echartsDir, 'key');
  if (fs.existsSync(echartsFile) && fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8') === key) return echartsFile;
  buildSync({
    entryPoints: [entry],
    outfile: echartsFile,
    bundle: true,
    minify: true,
    format: 'iife',
    target: 'es2017',
    legalComments: 'none',
    banner: { js: `/*! ECharts ${version} (pie, title, tooltip, SVG) | Apache-2.0 | https://echarts.apache.org */` },
    define: { 'process.env.NODE_ENV': '"production"', __DEV__: 'false' },
    logLevel: 'warning'
  });
  fs.writeFileSync(stamp, key);
  return echartsFile;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(ensureECharts());
