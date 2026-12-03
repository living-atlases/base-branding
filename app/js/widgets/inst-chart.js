import i18n from 'i18next';
import { biocacheService, hubQuery, label, pieColors, getJSON, openRecords, pieOption, mountChart } from './charts.js';

// Records by institution; a slice opens that institution's records in the occurrence search

const MAX_LABELS = 8; // labels at most
const MIN_SHARE = 0.03; // of the records, for a slice to get one

export function drawInstChart(echarts, container) {
  return getJSON(`${biocacheService}/occurrence/facets?${hubQuery}&facets=institution_uid&pageSize=0`).then(data => {
    const fieldResult = (data[0] && data[0].fieldResult) || [];
    const total = fieldResult.reduce((n, r) => n + r.count, 0);
    // With dozens of long institution names not all of them fit: the pie keeps its size and only
    // the biggest slices get a label, the tooltip names the rest
    const labelled = new Set(fieldResult
      .filter(r => r.count > total * MIN_SHARE)
      .sort((x, y) => y.count - x.count)
      .slice(0, MAX_LABELS));
    const chart = mountChart(echarts, container);
    chart.setOption(pieOption({
      title: i18n.t('index.stats.institutions'),
      seriesName: i18n.t('index.stats.records'),
      colors: pieColors('inst'),
      data: fieldResult.map(r => ({
        name: label(r.label), fq: r.fq, value: r.count,
        ...(labelled.has(r) ? {} : { label: { show: false }, labelLine: { show: false } })
      })),
      series: {
        // Aligned to the edges of the box, so a long name wraps there and is not cut by the box;
        // two lines at most (the tooltip has the whole name)
        label: {
          color: '#1c2a30', fontSize: 11, fontWeight: 600, lineHeight: 13,
          width: 120, overflow: 'break', height: 26, lineOverflow: 'truncate',
          alignTo: 'edge', edgeDistance: 8
        },
        labelLine: { length: 10, length2: 0 },
        labelLayout: { hideOverlap: true }
      }
    }));
    chart.on('click', ({ data: point }) => {
      if (point && point.fq) openRecords(encodeURIComponent(point.fq));
    });
  });
}
