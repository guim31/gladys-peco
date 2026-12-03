// -----------------------------------------------------------------------------
// Reading the PECO map files: the real answers of 2026-12-03, broken answers,
// the masked percentages, the alert text.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BadDataError,
  STATE_URL,
  alertUrl,
  fetchAlert,
  parseAlert,
  parseCurrentState,
  parseReport,
  plainText,
  reportUrl,
} from '../src/kubra.js';
import { COUNTY_IDS } from '../src/counties.js';
import { ALERT, REPORT, STATE, json } from './helpers/world.js';

test('the current state gives the data interval, its time and no alert', () => {
  assert.deepEqual(parseCurrentState(STATE), {
    interval: 'data/092938e2-87ca-46dd-bbf6-147bb72207be',
    at: '2026-12-03T08:51:34.000Z',
    alertId: null,
  });
  assert.equal(
    reportUrl('data/092938e2-87ca-46dd-bbf6-147bb72207be'),
    'https://kubra.io/data/092938e2-87ca-46dd-bbf6-147bb72207be/public/reports/a36a6292-1c55-44de-a6a9-44fedf9482ee_report.json',
  );
  assert.match(STATE_URL, /^https:\/\/kubra\.io\/stormcenter\/api\/v1\/stormcenters\//);
});

test('a current state without interval or time, or with a strange path, is refused', () => {
  const broken = [
    {},
    { ...STATE, data: { interval_generation_data: null } },
    { ...STATE, data: { interval_generation_data: '../../evil' } },
    { ...STATE, updatedAt: 'soon' },
  ];
  for (const body of broken) {
    assert.throws(() => parseCurrentState(body), BadDataError);
  }
});

test('the report: every county and the totals, the share computed from the counts', () => {
  const report = parseReport(REPORT);
  assert.deepEqual(Object.keys(report.counties).sort(), [...COUNTY_IDS].sort());
  assert.deepEqual(report.total, { out: 53, served: 1704347, outages: 26, percent: 0 });
  assert.deepEqual(report.counties.BUCKS, { out: 16, served: 230991, outages: 7, percent: 0.01 });
  // York: 4 customers out, masked "< 5" on the map; the real count is kept.
  assert.deepEqual(report.counties.YORK, { out: 4, served: 4115, outages: 1, percent: 0.1 });
});

test('a report with a missing or negative count is refused', () => {
  assert.throws(() => parseReport({}), BadDataError);
  const negative = structuredClone(REPORT);
  negative.file_data.totals.cust_a.val = -1;
  assert.throws(() => parseReport(negative), /customers out/);
  const missing = structuredClone(REPORT);
  delete missing.file_data.areas[0].cust_s;
  assert.throws(() => parseReport(missing), /BUCKS customers served/);
});

test('the alert: title and plain text, cut to their limits', () => {
  assert.deepEqual(parseAlert(ALERT), {
    active: true,
    title: 'Severe weather in the PECO region',
    text:
      'Thunderstorms have caused outages across our service area.\n' +
      'Crews are working to restore power as quickly and safely as possible.\n' +
      'Stay away from downed wires.',
  });
  assert.deepEqual(parseAlert({}), { active: false, title: '', text: '' });
  const long = structuredClone(ALERT);
  long._embedded.deployedAlertResourceList[0].data[0].content = 'x'.repeat(2000);
  assert.equal(parseAlert(long).text.length, 500);
  assert.equal(plainText('A &amp; B<br/>C &lt;D&gt;'), 'A & B\nC <D>');
});

test('no alert deployed: nothing is fetched', async () => {
  let calls = 0;
  const alert = await fetchAlert(async () => {
    calls += 1;
    return json(200, ALERT);
  }, null);
  assert.deepEqual(alert, { active: false, title: '', text: '' });
  assert.equal(calls, 0);
  assert.match(alertUrl('a b'), /id=a%20b&viewId=/);
});

test('HTTP errors and non-JSON answers name the source and the status', async () => {
  await assert.rejects(
    fetchAlert(async () => json(401, {}), 'x'),
    { name: 'HttpError', status: 401, message: 'The PECO map alert answered HTTP 401' },
  );
  await assert.rejects(
    fetchAlert(async () => new Response('<html>', { status: 200 }), 'x'),
    /not JSON/,
  );
  await assert.rejects(
    fetchAlert(async () => {
      throw new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } });
    }, 'x'),
    /unreachable \(ENOTFOUND\)/,
  );
});
