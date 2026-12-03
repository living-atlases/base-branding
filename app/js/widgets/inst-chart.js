import i18n from 'i18next';
import { biocacheService, hubQuery, label, pieColors, getJSON, openRecords, pieOption, mountChart } from './charts.js';

// Records by institution; a slice opens that institution's records in the occurrence search

export function drawInstChart(echarts, container) {
  return getJSON(`${biocacheService}/occurrence/facets?${hubQuery}&facets=institution_uid&pageSize=0`).then(data => {
    const fieldResult = (data[0] && data[0].fieldResult) || [];
    const chart = mountChart(echarts, container);
    chart.setOption(pieOption({
      title: i18n.t('index.stats.institutions'),
      seriesName: i18n.t('index.stats.records'),
      colors: pieColors('inst'),
      data: fieldResult.map(r => ({ name: label(r.label), fq: r.fq, value: r.count })),
      // With dozens of long institution names the labels would not fit: the pie keeps its size,
      // only slices over 3% get a label (the tooltip names the rest) and long names wrap
      series: {
        minShowLabelAngle: 360 * 0.03,
        // aligned to the edges of the box, so a long name wraps there and is not cut by the box
        label: {
          color: '#1c2a30', fontSize: 11, fontWeight: 600, width: 120, overflow: 'break', lineHeight: 13,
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
