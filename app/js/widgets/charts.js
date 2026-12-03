import i18n from 'i18next';
import settings from '../settings';
import { resolveBrand, escapeHtml, mix } from '../utils/brand.js';
import { brandingBase } from '../utils/base-url.js';

// Shared bits of the home charts (taxo-chart.js, inst-chart.js).
//
// ECharts is not bundled: the first chart loads js/echarts/echarts.js from this branding, so
// pages without charts never download it. It is a classic script (scripts/build-echarts.mjs), so
// it loads cross-origin without CORS, and it sets window.__laECharts.

export const biocache = settings.services.biocache.url;
// With isDevel the charts read ALA's services, so a portal without data yet (or the demo) shows
// real charts; the numbers of stats.js are mocked instead
export const biocacheService = settings.isDevel ? 'https://biocache-ws.ala.org.au/ws' : settings.services.biocacheService.url;
export const collectory = settings.isDevel ? 'https://collections.ala.org.au' : settings.services.collectory.url;
const dh = settings.dataHub;

// The records the charts count: the whole portal, or settings.dataHub only
export const hubQuery = dh ? `q=data_hub_uid:${encodeURIComponent(dh)}` : 'q=*:*';

const loadScript = src => new Promise((resolve, reject) => {
  const s = document.createElement('script');
  s.src = src;
  s.onload = resolve;
  s.onerror = () => reject(new Error(`could not load ${src}`));
  document.head.append(s);
});

let loading = null;
export function loadECharts() {
  if (!loading) {
    loading = (window.__laECharts ? Promise.resolve() : loadScript(`${brandingBase}/js/echarts/echarts.js`))
      .then(() => window.__laECharts);
  }
  return loading;
}

// The palette that a number in settings.chartColors picks a colour of (the earlier hub settings
// gave an index of the Highcharts palette, these are its colours)
const palette = ['#2caffe', '#544fc5', '#00e272', '#fe6a35', '#6b8abc', '#d568fb', '#2ee0ca', '#fa4b42', '#feb56a', '#91e8e1'];

// Ten shades of one colour, from a bit darker to much lighter, and no further than that: a slice
// close to white reads as missing on a white page.
export const pieColors = which => {
  const custom = (settings.chartColors || {})[which];
  const { colors } = resolveBrand(settings);
  const base = typeof custom === 'number'
    ? palette[custom % palette.length]
    : custom || (which === 'inst' ? colors.accent : colors.primary);
  return Array.from({ length: 10 }, (v, i) => (i < 2
    ? mix(base, '#000000', 0.25 - i * 0.125)
    : mix(base, '#ffffff', ((i - 1) * 0.6) / 8)));
};

// ECharts draws labels and titles as text, so names from the API go as they are; only the
// tooltip is HTML, and its formatter escapes them
export const label = name => name || i18n.t('index.charts.unnamed');

export const getJSON = url => fetch(url).then(r => {
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
});

export const openRecords = fq => {
  const w = window.open(`${biocache}/occurrences/search?fq=${fq}`, '_blank');
  if (w) w.focus();
};

const number = () => new Intl.NumberFormat(i18n.resolvedLanguage || 'en');

// The options both pies share: title on top, a dark label on each slice, and a tooltip with the
// slice, the level it belongs to and its records
export function pieOption({ title, seriesName, data, colors, series = {} }) {
  const fmt = number();
  const font = getComputedStyle(document.body).getPropertyValue('--la-font').trim() || 'sans-serif';
  return {
    textStyle: { fontFamily: font },
    color: colors,
    title: { text: title, left: 'center', top: 6, textStyle: { fontSize: 20, fontWeight: 700, color: '#333333', fontFamily: font } },
    tooltip: {
      trigger: 'item',
      textStyle: { fontSize: 12, fontFamily: font },
      formatter: p => `${escapeHtml(p.name)}<br>${p.marker}${escapeHtml(p.seriesName)}: <b>${fmt.format(p.value)}</b>`
    },
    series: [{
      type: 'pie',
      name: seriesName,
      data,
      center: ['50%', '55%'],
      radius: '65%',
      selectedMode: 'single',
      selectedOffset: 10,
      cursor: 'pointer',
      itemStyle: { borderWidth: 0 },
      label: { color: '#1c2a30', fontSize: 11, fontWeight: 600 },
      labelLine: { length: 12, length2: 16 },
      emphasis: { scaleSize: 6 },
      ...series
    }]
  };
}

// An ECharts instance in its own box inside the container, so the container can hold controls
// too, and redrawn to the size of the box when it changes (ECharts does not follow it)
export function mountChart(echarts, container) {
  const box = document.createElement('div');
  box.className = 'la-chart__canvas';
  container.append(box);
  const chart = echarts.init(box, null, { renderer: 'svg' });
  if (window.ResizeObserver) new ResizeObserver(() => chart.resize()).observe(box);
  return chart;
}

export const loadingText = () => ({ text: i18n.t('index.charts.loading'), color: '#888888', textColor: '#333333', maskColor: 'rgba(255, 255, 255, 0.6)' });
