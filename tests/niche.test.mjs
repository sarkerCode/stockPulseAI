import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BUYER_COUNTRIES,
  SEASONAL_KEYWORDS,
  buyerMeanInterest,
  deltaPct,
  estimateSearchVolume,
  formatVolume,
  geoLabelFor,
  mapApifyTrendItem,
  monthScore,
  parseRisingValue,
  parseSerpApiGeoMap,
  parseSerpApiRelated,
  parseSerpApiTimeline,
  parseWidgetTimeline,
  peakMonth,
  risingScore,
  scoreRows,
} from '../src/shared/trends.ts';

function points(values, startIso = '2026-01-05T00:00:00.000Z', stepDays = 7) {
  const start = new Date(startIso).getTime();
  return values.map((v, i) => ({ t: start + i * stepDays * 86400000, v }));
}

function row(overrides = {}) {
  return {
    rank: 0,
    keyword: 'coffee',
    avgInterest: 80,
    deltaPct90: 20,
    risingPct: 250,
    breakout: false,
    peakMonth: 12,
    topCountry: 'United States',
    points: [],
    adobe: null,
    competition: 'unknown',
    opportunity: null,
    opportunityParts: null,
    ...overrides,
  };
}

test('parseRisingValue handles Breakout and +250% formats', () => {
  assert.deepEqual(parseRisingValue('Breakout'), { pct: null, breakout: true });
  assert.deepEqual(parseRisingValue('+250%'), { pct: 250, breakout: false });
  assert.deepEqual(parseRisingValue('1,200%'), { pct: 1200, breakout: false });
  assert.deepEqual(parseRisingValue(undefined), { pct: null, breakout: false });
  assert.equal(risingScore(null, true), 100);
  assert.equal(risingScore(250, false), 50);
});

test('deltaPct compares last 90d window vs previous 90d', () => {
  const pts = points([...Array(39).fill(10), ...Array(13).fill(40)]); // weekly: final ~91d at 40 vs prior ~91d at 10
  const d = deltaPct(pts, 90);
  assert.ok(d != null && d > 80, `expected strong positive delta, got ${d}`);
  assert.equal(deltaPct(points([5, 5]), 90), null);
});

test('peakMonth and monthScore find seasonal peaks', () => {
  // Weekly points over a year with a December spike.
  const values = Array.from({ length: 52 }, (_, i) => (i >= 47 ? 100 : 10));
  const pts = points(values);
  assert.equal(peakMonth(pts), 12);
  const score = monthScore(pts, 12);
  assert.ok(score != null && score > 3, `expected Dec score >3, got ${score}`);
});

test('scoreRows ranks high-interest low-supply keywords first and labels competition', () => {
  const winner = row({
    keyword: 'rising niche',
    avgInterest: 90,
    deltaPct90: 120,
    risingPct: 5000,
    breakout: true,
    adobe: { keyword: 'rising niche', supply: 200, topDownloads: 500, totalDownloadsTop10: 2000, topCreatorShare: 0.2, topCategory: 'Graphic Resources', aiShare: 0.5, fetchedAt: '2026-12-12T00:00:00Z' },
  });
  const loser = row({
    keyword: 'saturated',
    avgInterest: 40,
    deltaPct90: -10,
    risingPct: null,
    adobe: { keyword: 'saturated', supply: 900000, topDownloads: 50, totalDownloadsTop10: 300, topCreatorShare: 0.1, topCategory: 'Photos', aiShare: 0.1, fetchedAt: '2026-12-12T00:00:00Z' },
  });
  const scored = scoreRows([loser, winner]);
  assert.equal(scored[0].keyword, 'rising niche');
  assert.equal(scored[0].rank, 1);
  assert.equal(scored[0].competition, 'low');
  assert.equal(scored[1].competition, 'high');
  assert.ok(scored[0].opportunity > scored[1].opportunity);
  assert.ok(scored[0].opportunityParts.signal ?? scored[0].opportunityParts);
});

test('mapApifyTrendItem maps actor output incl. rising breakout', () => {
  const terms = mapApifyTrendItem({
    type: 'result',
    terms: ['coffee', 'tea'],
    averageInterest: { coffee: 24, tea: 19 },
    interestOverTime: {
      points: [
        { date: '2025-10-12T00:00:00.000Z', values: { coffee: 24, tea: 19 } },
        { date: '2025-10-19T00:00:00.000Z', values: { coffee: 30, tea: 10 } },
      ],
    },
    interestByRegion: {
      resolution: 'REGION',
      regions: [
        { geoCode: 'DE-HE', geoName: 'Hesse', values: { coffee: 65, tea: 35 } },
        { geoCode: 'US', geoName: 'United States', values: { coffee: 40, tea: 60 } },
      ],
    },
    relatedQueries: {
      coffee: {
        top: [{ query: 'coffee machine', value: 100 }],
        rising: [{ query: 'coffee gadgets', formattedValue: 'Breakout' }, { query: 'coffee deals', formattedValue: '+250%' }],
      },
      tea: { top: [], rising: [] },
    },
    trendsUrl: 'https://trends.google.com/trends/explore?q=coffee',
  });
  assert.equal(terms.length, 2);
  assert.equal(terms[0].avgInterest, 24);
  assert.equal(terms[0].points.length, 2);
  assert.equal(terms[0].regions[0].name, 'Hesse');
  assert.equal(terms[0].relatedRising[0].breakout, true);
  assert.equal(terms[0].relatedRising[1].pct, 250);
  assert.equal(terms[0].relatedTop[0].query, 'coffee machine');
});

test('parseWidgetTimeline splits parallel value arrays per term', () => {
  const parsed = parseWidgetTimeline(
    [
      { time: '2026-01-05', value: [10, 50] },
      { time: '2026-01-12', value: [20, 40] },
    ],
    ['coffee', 'tea'],
  );
  assert.equal(parsed[0].points[1].v, 20);
  assert.equal(parsed[1].points[0].v, 50);
});

test('SerpApi parsers: timeline, geo map and related queries', () => {
  const timeline = parseSerpApiTimeline(
    {
      interest_over_time: {
        timeline_data: [
          { date: 'Dec 29, 2024 – Jan 4, 2025', timestamp: '1735430400', values: [{ query: 'coffee', extracted_value: 8 }, { query: 'tea', extracted_value: 20 }] },
          { date: 'Jan 5 – 11, 2025', timestamp: '1736035200', values: [{ query: 'coffee', extracted_value: 16 }, { query: 'tea', extracted_value: 10 }] },
        ],
      },
    },
    ['coffee', 'tea'],
  );
  assert.equal(timeline.get('coffee')[1].v, 16);
  assert.equal(timeline.get('tea')[0].v, 20);

  const geoSingle = parseSerpApiGeoMap(
    { interest_by_region: { geo_map_data: [{ geo: 'US', geo_name: 'United States', extracted_value: 100 }, { geo: 'GB', geo_name: 'United Kingdom', extracted_value: 40 }] } },
    ['coffee'],
  );
  assert.equal(geoSingle.get('coffee')[0].name, 'United States');

  const geoMulti = parseSerpApiGeoMap(
    { interest_by_region: { geo_map_data: [{ geo: 'US', geo_name: 'United States', values: [{ query: 'coffee', extracted_value: 90 }, { query: 'tea', extracted_value: 30 }] }] } },
    ['coffee', 'tea'],
  );
  assert.equal(geoMulti.get('tea')[0].value, 30);

  const related = parseSerpApiRelated({
    related_queries: {
      top: [{ query: 'coffee machine', value: '100', extracted_value: 100 }],
      rising: [{ query: 'coffee gadgets', value: 'Breakout' }, { query: 'coffee deals', value: '+250%' }],
    },
  });
  assert.equal(related.top[0].query, 'coffee machine');
  assert.equal(related.rising[0].breakout, true);
  assert.equal(related.rising[1].pct, 250);
});

test('buyerMeanInterest averages selected countries and finds top region', () => {
  const regions = [
    { code: 'US', name: 'United States', value: 100 },
    { code: 'GB', name: 'United Kingdom', value: 50 },
    { code: 'DE', name: 'Germany', value: 80 },
    { code: 'IN', name: 'India', value: 10 },
  ];
  const all = buyerMeanInterest(regions, ['US', 'GB', 'DE']);
  assert.equal(Math.round(all.mean), 77); // (100+50+80)/3
  assert.equal(all.topName, 'United States');
  const single = buyerMeanInterest(regions, ['IN']);
  assert.equal(single.mean, 10);
  assert.equal(buyerMeanInterest(regions, []).mean, null);
});

test('geoLabelFor describes worldwide / single / all-buyer selections', () => {
  const names = new Map(BUYER_COUNTRIES.map((c) => [c.code, c.name]));
  assert.equal(geoLabelFor([], names), 'Worldwide');
  assert.equal(geoLabelFor(['US'], names), 'United States');
  assert.equal(geoLabelFor(BUYER_COUNTRIES.map((c) => c.code), names), 'All 15 buyer countries');
  assert.match(geoLabelFor(['US', 'GB', 'DE', 'FR'], names), /\+1 more/);
});

test('estimateSearchVolume scales with interest and geo size; formatVolume labels estimates', () => {
  assert.equal(estimateSearchVolume(50, ['US']), 5_000_000);
  assert.equal(estimateSearchVolume(100, []), 25_000_000);
  assert.equal(estimateSearchVolume(null, ['US']), null);
  assert.equal(formatVolume(500_000, 'rss-traffic'), '500K+');
  assert.equal(formatVolume(1_200_000, 'estimate'), '~1.2M');
  assert.equal(formatVolume(null, null), '—');
});

test('reference data: 15 buyer countries and 12 seasonal months', () => {
  assert.equal(BUYER_COUNTRIES.length, 15);
  assert.ok(BUYER_COUNTRIES.some((c) => c.code === 'US' && c.name === 'United States'));
  assert.ok(BUYER_COUNTRIES.some((c) => c.code === 'BD'));
  for (let m = 1; m <= 12; m++) assert.ok(SEASONAL_KEYWORDS[m].length >= 10, `month ${m} needs candidates`);
  assert.ok(SEASONAL_KEYWORDS[2].some((k) => k.includes('valentine')));
});
