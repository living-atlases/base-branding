// The home page (dist/index.html): hero carousel and the optional widgets of settings.homeWidgets.
//
// The charts are ECharts pies drawn as SVG (js/echarts/echarts.js, loaded on demand). The taxonomic
// one drills down on a click: these tests click the slices with the mouse, as a visitor does.
//
// Served through page.route under the base URL of the build, with the services stubbed.
// Run after `npm run build`.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import settings from '../../app/js/settings.js';
import { homeOf, widgetsOf } from '../../app/js/utils/defaults.js';
import { pickRendition } from '../../app/js/home/hero-carousel.js';
import { root, readDist, brandingBase, distFile, serviceStub, KINGDOMS, PHYLA, INSTITUTIONS } from './helpers.js';

const on = widgetsOf(settings);
const home = homeOf(settings);

async function openHome(page, { kingdoms, institutions, lang = 'en' } = {}) {
  const base = brandingBase();
  // window.open(...).focus() is what a slice does; record it instead.
  await page.addInitScript(() => {
    window.__opened = [];
    window.open = url => { window.__opened.push(url); return { focus() {} }; };
  });
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    const stub = serviceStub(url, { kingdoms, institutions });
    if (stub) return route.fulfill(stub);
    const file = distFile(url.origin + url.pathname, base);
    if (file) return route.fulfill(file);
    return route.abort();
  });
  await page.goto(`${base}/?lang=${lang}`);
  await page.waitForLoadState('load');
  return { base };
}

// What the ECharts instance of a container draws: the slices (name, fill, the point in the
// middle of each one, in viewport coordinates), the title and the size of the pie and its box
const pie = (page, container) => page.evaluate(id => {
  const box = document.querySelector(`#${id} .la-chart__canvas`);
  const chart = box && window.__laECharts && window.__laECharts.getInstanceByDom(box);
  const series = chart && chart.getModel().getSeriesByIndex(0);
  if (!series) return { slices: [] };
  const data = series.getData();
  const rect = box.getBoundingClientRect();
  const slices = data.mapArray(i => {
    const l = data.getItemLayout(i);
    const a = (l.startAngle + l.endAngle) / 2;
    return {
      name: data.getName(i), fill: data.getItemVisual(i, 'style').fill,
      x: rect.left + l.cx + Math.cos(a) * l.r * 0.6,
      y: rect.top + l.cy + Math.sin(a) * l.r * 0.6,
      r: l.r
    };
  });
  return {
    slices, title: chart.getOption().title[0].text,
    diameter: slices.length ? slices[0].r * 2 : 0, box: Math.min(chart.getWidth(), chart.getHeight())
  };
}, container);
const sliceCount = async (page, container) => (await pie(page, container)).slices.length;

// The pie grows into place with an entry animation, and for its first frames the middle of a
// slice may be empty: wait until the slice is drawn under that point and click it there.
const clickSlice = async (page, container, n = 0) => {
  await page.locator(`#${container}`).scrollIntoViewIfNeeded();
  let slice;
  await expect.poll(async () => {
    slice = (await pie(page, container)).slices[n];
    if (!slice) return false;
    return page.evaluate(({ id, x, y, fill }) => {
      const el = document.elementFromPoint(x, y);
      return Boolean(el && el.closest(`#${id}`) && el.tagName === 'path' && el.getAttribute('fill') === fill);
    }, { id: container, ...slice });
  }, { message: 'the pie slice never grew past its entry animation' }).toBe(true);
  await page.mouse.click(slice.x, slice.y);
};

test.describe('hero', () => {
  test('shows the first slide with its credits behind the (i) button', async ({ page }) => {
    await openHome(page);
    const first = home.hero.slides[0];
    await expect(page.locator('.la-hero__slide.is-active')).toHaveCount(1);
    await expect(page.locator('.la-hero__slide').first()).toHaveAttribute('style', /background-image/);

    const credit = page.locator('#la-hero-credit');
    await expect(credit).toBeHidden();
    await page.locator('.la-credit__i').click();
    await expect(credit).toBeVisible();
    await expect(credit).toContainText(first.species);
    await expect(page.locator('.la-credit__i')).toHaveAttribute('aria-expanded', 'true');
  });

  test('with prefers-reduced-motion the slides do not move by themselves', async ({ page }) => {
    test.skip(home.hero.slides.length < 2, 'one slide only');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openHome(page);
    const active = () => page.locator('.la-hero__slide').evaluateAll(s => s.findIndex(e => e.classList.contains('is-active')));
    expect(await active()).toBe(0);
    await page.waitForTimeout(Math.max(3000, home.hero.interval) + 800);
    expect(await active()).toBe(0);
    // The dots still move it
    await page.locator('.la-hero__dot').nth(1).click();
    expect(await active()).toBe(1);
  });

  test('the slides move by themselves, and a tap on a phone does not stop them', async ({ browser }) => {
    test.skip(home.hero.slides.length < 2, 'one slide only');
    const page = await browser.newPage({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 800 } });
    await openHome(page);
    const active = () => page.locator('.la-hero__slide').evaluateAll(s => s.findIndex(e => e.classList.contains('is-active')));
    await page.locator('.la-hero p').tap();
    const before = await active();
    await expect.poll(active, { timeout: Math.max(3000, home.hero.interval) + 3000 }).not.toBe(before);
    await page.close();
  });

  // On a desktop the hero fills most of the screen: a mouse resting on it must not pause it, nor
  // a click on a dot (the dot keeps the focus)
  test('on a desktop the slides move with the mouse on the hero and after a dot is clicked', async ({ page }) => {
    test.skip(home.hero.slides.length < 3, 'needs three slides');
    await page.setViewportSize({ width: 1280, height: 800 });
    await openHome(page);
    const active = () => page.locator('.la-hero__slide').evaluateAll(s => s.findIndex(e => e.classList.contains('is-active')));
    const wait = { timeout: Math.max(3000, home.hero.interval) + 3000 };
    const box = await page.locator('.la-hero').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3);
    const first = await active();
    await expect.poll(active, wait).not.toBe(first);
    await page.locator('.la-hero__dot').nth(2).click();
    await expect.poll(active).toBe(2);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3);
    await expect.poll(active, wait).not.toBe(2);
  });

  test('the slides stay while the mouse is on the dots', async ({ page }) => {
    test.skip(home.hero.slides.length < 2, 'one slide only');
    await page.setViewportSize({ width: 1280, height: 800 });
    await openHome(page);
    const active = () => page.locator('.la-hero__slide').evaluateAll(s => s.findIndex(e => e.classList.contains('is-active')));
    await page.locator('.la-hero__dots').hover();
    const before = await active();
    await page.waitForTimeout(Math.max(3000, home.hero.interval) + 1500);
    expect(await active()).toBe(before);
  });

  test('a slide with renditions gets the narrow cut on a phone and the widest on a retina desktop', () => {
    const slide = {
      image: 'images/hero/x-{w}.webp', widths: [1280, 1920, 2560], ratio: 2.4,
      narrow: { image: 'images/hero/x-n-{w}.webp', widths: [600, 1260], ratio: 0.75 }
    };
    expect(pickRendition(slide, 390 * 3, 560 * 3)).toBe('images/hero/x-n-1260.webp');
    expect(pickRendition(slide, 1280, 640)).toBe('images/hero/x-1920.webp');
    expect(pickRendition(slide, 1440 * 2, 640 * 2)).toBe('images/hero/x-2560.webp');
    expect(pickRendition({ image: 'images/hero.jpg' }, 1280, 640)).toBe('images/hero.jpg');
  });

  test('the hub intro shows its text, and is left out when the locale has none', async ({ page }) => {
    await openHome(page);
    await page.waitForFunction(() => window.i18next && window.i18next.resolvedLanguage);
    const lang = await page.evaluate(() => window.i18next.resolvedLanguage);
    const texts = JSON.parse(fs.readFileSync(path.join(root, `app/assets/locales/${lang}/common`), 'utf8'));
    const intro = page.locator('#la-intro');
    if (texts['index.intro.title']) {
      await expect(intro).toBeVisible();
      await expect(intro.locator('.la-intro__text p').first()).not.toBeEmpty();
    } else {
      await expect(intro).toBeHidden();
    }
  });

  test('cards and partners come from settings.home', async ({ page }) => {
    await openHome(page);
    await expect(page.locator('#la-home-cards .la-card')).toHaveCount(home.cards.length);
    await expect(page.locator('#la-home-cards .la-card h3').first()).not.toBeEmpty();
    await expect(page.locator('#la-home-partners img')).toHaveCount(home.partners.length);
  });
});

test.describe('home charts', () => {
  test.skip(!on.taxoChart || !on.instChart, 'settings.homeWidgets turns the charts off');

  test('the taxonomic pie renders the kingdoms it was given, with a translated title', async ({ page }) => {
    await openHome(page);
    await expect(page.locator('#la-home-charts')).toBeVisible();
    await expect.poll(() => sliceCount(page, 'taxo-container')).toBe(KINGDOMS.length);
    for (const container of ['taxo-container', 'inst-container']) {
      await expect.poll(async () => (await pie(page, container)).title || '').toMatch(/\S/);
      const { title } = await pie(page, container);
      expect(title).not.toContain('index.');
      await expect(page.locator(`#${container} svg text`).filter({ hasText: title })).toHaveCount(1);
    }
  });

  // The module pages set a small root font-size (10 or 14px): the labels must not follow it
  test('the data labels are readable, not shrunk by the page root size', async ({ page }) => {
    await openHome(page);
    await expect.poll(() => sliceCount(page, 'taxo-container')).toBe(KINGDOMS.length);
    const size = await page.locator('#taxo-container svg text').filter({ hasText: KINGDOMS[0].label }).first()
      .evaluate(e => parseFloat(getComputedStyle(e).fontSize));
    expect(size).toBeGreaterThanOrEqual(10);
  });

  test('clicking a kingdom drills into it, and the back button returns', async ({ page }) => {
    await openHome(page);
    await expect.poll(() => sliceCount(page, 'taxo-container')).toBe(KINGDOMS.length);
    await expect(page.locator('#taxo-container .la-chart__back')).toBeHidden();

    const drilled = page.waitForRequest(r => r.url().includes('/breakdown.json') && r.url().includes('name='));
    await clickSlice(page, 'taxo-container');
    expect((await drilled).url()).toContain('name=Plantae');
    await expect.poll(() => sliceCount(page, 'taxo-container')).toBe(PHYLA.length);

    // None of them may be white: the page behind is, so such a slice reads as missing.
    const washedOut = (await pie(page, 'taxo-container')).slices.map(s => s.fill).filter(fill => {
      const [r, g, b] = fill.match(/[\da-f]{2}/gi).map(h => parseInt(h, 16));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b > 240;
    });
    expect(washedOut, 'a slice is too pale to tell from the page behind it').toEqual([]);

    // The records button opens the search of the drilled level
    await page.locator('#taxo-container .la-chart__records').click();
    await expect.poll(() => page.evaluate(() => window.__opened.length)).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.__opened[0])).toContain('kingdom%3A%22Plantae%22');

    // The back button names the level it returns to and goes back to the kingdoms
    const back = page.locator('#taxo-container .la-chart__back');
    await expect(back).toBeVisible();
    await expect(back).not.toContainText('index.');
    await back.click();
    await expect.poll(() => sliceCount(page, 'taxo-container')).toBe(KINGDOMS.length);
    await expect(back).toBeHidden();
    await expect(page.locator('#taxo-container .la-chart__records')).toBeHidden();
  });

  test('the institutions pie renders and a slice opens its records search', async ({ page }) => {
    await openHome(page);
    await expect.poll(() => sliceCount(page, 'inst-container')).toBe(INSTITUTIONS.length);
    await clickSlice(page, 'inst-container');
    await expect.poll(() => page.evaluate(() => window.__opened)).toContain(
      `${settings.services.biocache.url}/occurrences/search?fq=${encodeURIComponent(INSTITUTIONS[0].fq)}`
    );
  });

  // With dozens of long institution names the pie must keep its size, not shrink to a coin in
  // the middle of its box to make room for the labels
  test('the institutions pie keeps its size with many long names', async ({ page }) => {
    const institutions = Array.from({ length: 40 }, (_, i) => ({
      label: `Departamento de Biología Vegetal ${i + 1}, Facultad de Ciencias, Universidad de Wakanda`,
      fq: `institution_uid:in${i + 1}`, count: 40000 - i * 900
    }));
    await openHome(page, { institutions });
    await expect.poll(() => sliceCount(page, 'inst-container')).toBe(institutions.length);
    const { diameter, box } = await pie(page, 'inst-container');
    expect(diameter).toBeGreaterThanOrEqual(box * 0.6);
    // Only the biggest slices get a label, of two lines at most: with all forty, or with long
    // names wrapped to five lines, they piled up and the biggest ones were left without one
    const labels = await page.evaluate(() => {
      const c = window.__laECharts.getInstanceByDom(document.querySelector('#inst-container .la-chart__canvas'));
      return c.getOption().series[0].data.filter(d => !(d.label && d.label.show === false)).map(d => d.name);
    });
    expect(labels).toEqual(institutions.slice(0, 8).map(i => i.label));
    const text = page.locator('#inst-container svg text');
    await expect(text.filter({ hasText: 'Biología Vegetal 1,' })).toHaveCount(1);
    await expect(text.filter({ hasText: 'Universidad de Wakanda' })).toHaveCount(0);
  });

  test('names from the API are shown as text, never as markup', async ({ page }) => {
    const evil = '<img src=x onerror="window.__xss=1">Evil';
    await openHome(page, { kingdoms: [{ label: evil, count: 10 }, ...KINGDOMS] });
    await expect.poll(() => sliceCount(page, 'taxo-container')).toBe(KINGDOMS.length + 1);
    await expect(page.locator('#taxo-container svg')).toContainText('Evil');
    // The label is text, and the tooltip (HTML) shows the name escaped
    await expect(page.locator('#taxo-container svg text').filter({ hasText: evil })).toHaveCount(1);
    await page.locator('#taxo-container').scrollIntoViewIfNeeded();
    const { slices } = await pie(page, 'taxo-container');
    await page.mouse.move(slices[0].x, slices[0].y);
    await expect(page.locator('#taxo-container')).toContainText('<img src=x');
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    expect(await page.locator('#taxo-container img').count()).toBe(0);
  });
});

test.describe('institutions', () => {
  test.skip(!on.institutions, 'settings.homeWidgets turns the institutions off');

  test('a long list shows a few cards, a filter and a button for the rest', async ({ page }) => {
    await openHome(page);
    const shown = Number(settings.institutionsShow) || 12;
    const cards = page.locator('#accordion-home-institutions .la-entity');
    await expect(cards).toHaveCount(30);
    await expect(page.locator('#accordion-home-institutions .la-entity:visible')).toHaveCount(shown);
    await page.locator('.la-entities__filter').fill('institution 2');
    await expect(page.locator('#accordion-home-institutions .la-entity:visible')).toHaveCount(10); // 20 to 29
    await page.locator('.la-entities__filter').fill('');
    await page.locator('.la-entities__more').click();
    await expect(page.locator('#accordion-home-institutions .la-entity:visible')).toHaveCount(30);
    await expect(page.locator('.la-entities__more')).toBeHidden();
  });
});

test.describe('data hub', () => {
  test.skip(!settings.dataHub, 'settings.dataHub is not set: the widgets count the whole portal');

  test('the charts and institutions ask for the data hub only, and its flagged members get the badge', async ({ page }) => {
    const asked = [];
    page.on('request', r => asked.push(decodeURIComponent(r.url())));
    await openHome(page);
    await expect(page.locator('#accordion-home-institutions .la-entity')).toHaveCount(30);
    await expect.poll(() => sliceCount(page, 'taxo-container')).toBeGreaterThan(0);
    expect(asked.some(u => u.includes(`/ws/dataHub/${settings.dataHub}`))).toBe(true);
    for (const u of asked.filter(x => x.includes('/breakdown.json') || x.includes('/occurrence/facets'))) {
      expect(u).toContain(`data_hub_uid:${settings.dataHub}`);
    }
    const badges = page.locator('#accordion-home-institutions .la-entity__badge');
    await expect(badges).toHaveCount(settings.dataHubToFlag ? 3 : 0);
  });
});

test.describe('stats', () => {
  test.skip(!on.stats, 'stats widget off in this build');

  // The numbers can arrive before i18next has resolved the language: they must still come out in it
  test('formats the numbers in the page language', async ({ page }) => {
    await openHome(page, { lang: 'es' });
    const occ = page.locator('#stats_occurrences.loaded_stats');
    await expect(occ).toHaveCount(1);
    const n = Number((await occ.textContent()).replace(/\D/g, ''));
    expect(await occ.textContent()).toBe(new Intl.NumberFormat('es').format(n));
  });
});

test('pages without chart containers never download ECharts', async ({ page }) => {
  expect(readDist('js/echarts/echarts.js')).toContain('ECharts');
  expect(readDist('js/init.js')).not.toContain('zrender');
  const requested = [];
  const base = brandingBase();
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    requested.push(url.pathname);
    const file = distFile(url.origin + url.pathname, base);
    return file ? route.fulfill(file) : route.abort();
  });
  await page.goto(`${base}/testPage.html?lang=en`);
  await page.waitForLoadState('load');
  await page.waitForFunction(() => window.i18next && window.i18next.isInitialized);
  expect(requested.filter(p => p.includes('echarts'))).toEqual([]);
});

// Highcharts needs a commercial licence; ECharts is Apache-2.0. Nothing may bring it back.
test('Highcharts is gone: not a dependency and not in the build', () => {
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  expect(lock.packages['node_modules/highcharts']).toBeUndefined();
  expect(fs.existsSync(path.join(root, 'dist/js/highcharts'))).toBe(false);
  for (const f of ['js/init.js', 'js/echarts/echarts.js']) expect(readDist(f)).not.toMatch(/Highcharts/);
});
