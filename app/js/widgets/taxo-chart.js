import i18n from 'i18next';
import { biocacheService, hubQuery, label, pieColors, getJSON, openRecords, pieOption, mountChart, loadingText } from './charts.js';

// Records by kingdom, drilling down rank by rank to species; a species slice, or the records
// button of a drilled level, opens those records in the occurrence search

const ranks = ['kingdom', 'phylum', 'class', 'order', 'family', 'genus', 'species'];
const breakdown = (rank, name) => `${biocacheService}/breakdown.json?${hubQuery}`
  + `${name !== undefined ? `&name=${encodeURIComponent(name)}` : ''}&fq=rank:(species%20OR%20subspecies)&rank=${rank}`;
const points = taxa => (taxa || []).map(t => ({ name: label(t.label), raw: t.label, value: t.count }));
const fqOf = (rank, name) => `${ranks[rank]}%3A${encodeURIComponent(`"${name}"`)}`;

const button = (cls, onClick) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.hidden = true;
  b.addEventListener('click', onClick);
  return b;
};

export function drawTaxoChart(echarts, container) {
  return getJSON(breakdown('kingdom')).then(data => {
    const chart = mountChart(echarts, container);
    const colors = pieColors('taxo');
    // The levels drilled into, the one shown last: the rank of its slices, its name (the taxon
    // its slices belong to) and its slices
    const levels = [{ rank: 0, name: i18n.t('index.charts.kingdoms'), data: points(data.taxa) }];
    const current = () => levels[levels.length - 1];

    const nav = document.createElement('div');
    nav.className = 'la-chart__nav';
    const records = button('la-chart__records', () => openRecords(fqOf(current().rank - 1, current().name)));
    records.textContent = i18n.t('index.stats.records');
    const back = button('la-chart__back', () => {
      levels.pop();
      show();
    });
    nav.append(records, back);
    container.append(nav);

    const show = () => {
      const level = current();
      const drilled = levels.length > 1;
      records.hidden = !drilled;
      back.hidden = !drilled;
      if (drilled) back.textContent = `◁ ${i18n.t('index.charts.back')} ${levels[levels.length - 2].name}`;
      chart.setOption(pieOption({
        title: i18n.t('index.stats.taxonomies'), seriesName: level.name, data: level.data, colors
      }), { replaceMerge: ['series'] });
    };

    chart.on('click', ({ data: point }) => {
      const level = current();
      if (!point || !point.raw) return; // the nameless bucket has nothing to drill into
      if (level.rank === ranks.length - 1) {
        openRecords(fqOf(level.rank, point.raw));
        return;
      }
      chart.showLoading('default', loadingText());
      getJSON(breakdown(ranks[level.rank], point.raw)).then(d => {
        chart.hideLoading();
        levels.push({ rank: level.rank + 1, name: point.raw, data: points(d.taxa) });
        show();
      }).catch(err => { chart.hideLoading(); console.error(err); });
    });
    show();
  });
}
