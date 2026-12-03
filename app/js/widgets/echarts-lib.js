// Entry of js/echarts/echarts.js, the ECharts the home charts load on demand (charts.js):
// only what two pies need, drawn as SVG. scripts/build-echarts.mjs bundles it as a classic
// script, so it loads cross-origin without CORS, as init.js does. It goes on a global of its own
// so a page that has its own window.echarts keeps it.
import * as echarts from 'echarts/core';
import { PieChart } from 'echarts/charts';
import { TitleComponent, TooltipComponent } from 'echarts/components';
import { LabelLayout } from 'echarts/features';
import { SVGRenderer } from 'echarts/renderers';

echarts.use([PieChart, TitleComponent, TooltipComponent, LabelLayout, SVGRenderer]);
window.__laECharts = echarts;
