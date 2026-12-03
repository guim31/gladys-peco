// -----------------------------------------------------------------------------
// The integration end to end, against the SDK's fake Gladys and a fake Kubra
// serving the real answers of the PECO map: devices, states (never from a
// failed or stale read), the container's own timer, the triggers (once per
// crossing, kept across a restart), the alert, the widget and the action.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { ACTION_KEY, TICK_MS } from '../src/app.js';
import { DATA_MAX_AGE_MS } from '../src/devices.js';
import { WIDGET_KEY } from '../src/widgets.js';
import {
  ALERT_ID,
  INTERVAL,
  REPORT,
  START,
  createAll,
  createClock,
  createFakeKubra,
  createWorld,
  countyId,
  json,
  nextState,
  reportWith,
  totalId,
} from './helpers/world.js';

const MINUTE = 60 * 1000;
const widget = (world, settings = {}, language = 'fr') =>
  world.fake
    .widgetGet(WIDGET_KEY, { settings, language, units: 'metric' })
    .then((ack) => ({ ...ack, data: ack.data?.content }));

/** Serve a new interval of the map with the given figures. */
function serve(world, changes, options = {}) {
  const state = nextState(options);
  world.kubra.state = state;
  world.kubra.reports[state.data.interval_generation_data] = reportWith(changes);
  return state;
}

/** Let the timers and the promises they start run. */
async function settle() {
  for (let i = 0; i < 20; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

test('discovery: the whole of PECO, and one device per county followed', async (t) => {
  const world = await createWorld({ config: { language: 'en', counties: ['york', ' BUCKS'] } });
  t.after(() => world.app.stop());
  const devices = world.fake.discoveredDevices;
  assert.deepEqual(
    devices.map((d) => d.name),
    ['PECO outages (all counties)', 'PECO outages Bucks', 'PECO outages York'],
  );
  assert.match(devices[0].external_id, /:total:peco$/);
  assert.equal(devices[1].external_id, countyId(world.gladys, 'BUCKS').device);
  assert.match(devices[1].external_id, /peco-bucks$/);
  for (const device of devices) {
    assert.equal(device.should_poll, false);
    assert.equal(device.poll_frequency, undefined);
  }
});

test('added devices get every figure at once; the share is computed, not the masked one', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  assert.equal(world.fake.states.length, 0, 'nothing added yet: nothing published');
  await createAll(world);
  const total = totalId(world.gladys);
  const bucks = countyId(world.gladys, 'BUCKS');
  assert.equal(world.fake.lastState(total.feature('customers_out')), 53);
  assert.equal(world.fake.lastState(total.feature('customers_served')), 1704347);
  assert.equal(world.fake.lastState(total.feature('outage_count')), 26);
  // The report says 4.99999 (masked "< 5 %"): 53 of 1,704,347 is 0.003 %.
  assert.equal(world.fake.lastState(total.feature('percent_out')), 0);
  assert.equal(world.fake.lastState(bucks.feature('customers_out')), 16);
  assert.equal(world.fake.lastState(bucks.feature('customers_served')), 230991);
  assert.equal(world.fake.lastState(bucks.feature('percent_out')), 0.01);
  assert.equal(world.fake.lastState(bucks.feature('outage_count')), 7);
  assert.equal(world.fake.lastState(total.feature('alert')), 0);
  assert.equal(world.fake.lastState(total.feature('alert_title')), 'Aucune alerte sur la carte');
  assert.ok(world.fake.widgetRefreshes.includes(WIDGET_KEY));
  assert.equal(world.fake.connectionStatus.connected, true);
});

test('only the changes are published; an interval already read is not fetched again', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  await createAll(world);
  const out = countyId(world.gladys, 'BUCKS').feature('customers_out');
  const count = world.fake.states.length;
  const reports = world.kubra.count('report');
  world.clock.advance(15 * MINUTE);
  await world.app.tick();
  assert.equal(world.kubra.count('report'), reports, 'same interval: report not fetched');
  assert.equal(world.fake.states.length, count, 'same figures: nothing sent');

  serve(world, { BUCKS: { out: 1200, outages: 9 } });
  world.clock.advance(15 * MINUTE);
  await world.app.tick();
  assert.equal(world.fake.lastState(out), 1200);
  assert.equal(world.fake.states.length - count, 3, 'customers out, share and outages of Bucks');
});

test('a county missing from the report gets no state; the others do', async (t) => {
  const kubra = createFakeKubra();
  const report = structuredClone(REPORT);
  report.file_data.areas = report.file_data.areas.filter((area) => area.name !== 'YORK');
  kubra.reports[INTERVAL] = report;
  const world = await createWorld({
    kubra,
    config: { language: 'fr', counties: ['YORK', 'BUCKS'] },
  });
  t.after(() => world.app.stop());
  await createAll(world);
  const york = countyId(world.gladys, 'YORK');
  assert.equal(world.fake.lastState(york.feature('customers_out')), undefined);
  assert.equal(world.fake.lastState(countyId(world.gladys, 'BUCKS').feature('customers_out')), 16);
});

test('the map down: nothing published, the status says so in four languages, then recovers', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  await createAll(world);
  const count = world.fake.states.length;
  world.kubra.stateAnswer = () => json(503, { message: 'down' });
  world.clock.advance(15 * MINUTE);
  await world.app.tick();
  assert.equal(world.fake.connectionStatus.connected, false);
  assert.deepEqual(Object.keys(world.fake.connectionStatus.message), ['en', 'fr', 'de', 'es']);
  assert.match(world.fake.connectionStatus.message.fr, /illisible/);
  const content = await widget(world);
  assert.equal(content.success, true);

  world.kubra.stateAnswer = () => json(200, world.kubra.state);
  serve(world, { totals: { out: 60 } });
  world.clock.advance(15 * MINUTE);
  await world.app.tick();
  assert.equal(world.fake.connectionStatus.connected, true);
  assert.ok(world.fake.states.length > count);
});

test('a report that is not one of the map: nothing published', async (t) => {
  const world = await createWorld({ connect: false });
  t.after(() => world.app.stop());
  world.kubra.reports[INTERVAL] = { file_data: { areas: 'nope' } };
  await world.gladys.connect();
  await createAll(world);
  assert.equal(
    world.fake.states.filter((s) => /customers_out/.test(s.device_feature_external_id)).length,
    0,
  );
  assert.equal(world.fake.connectionStatus.connected, false);
});

test('figures older than 3 hours are not published, and the status says so', async (t) => {
  const world = await createWorld({ clock: createClock(START + DATA_MAX_AGE_MS + MINUTE) });
  t.after(() => world.app.stop());
  await createAll(world);
  const total = totalId(world.gladys);
  assert.equal(world.fake.lastState(total.feature('customers_out')), undefined);
  assert.equal(world.fake.connectionStatus.connected, false);
  assert.match(world.fake.connectionStatus.message.en, /more than 3 hours/);
  const ack = await world.fake.action(ACTION_KEY, {});
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /plus de 3 heures/);
});

test('the container reads the map on its own timer, at the configured period', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const clock = createClock();
  const world = await createWorld({
    clock,
    timers: true,
    config: { language: 'fr', counties: ['BUCKS'], refresh_minutes: 10 },
  });
  t.after(() => world.app.stop());
  await createAll(world);
  const reads = world.kubra.count('state');
  for (let i = 0; i < 20; i += 1) {
    clock.advance(TICK_MS);
    t.mock.timers.tick(TICK_MS);
    await settle();
  }
  // No onPoll, no manual tick: the timer alone, one read per 10 minutes.
  assert.equal(world.kubra.count('state'), reads + 2);
});

test('the core poll is only a fallback of the timer', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  await createAll(world);
  const reads = world.kubra.count('state');
  await world.fake.poll(world.fake.discoveredDevices[0]);
  assert.equal(world.kubra.count('state'), reads);
  world.clock.advance(15 * MINUTE);
  await world.fake.poll(world.fake.discoveredDevices[0]);
  assert.equal(world.kubra.count('state'), reads + 1);
});

test('nothing added: the map is still read, and the alert trigger fires', async (t) => {
  const world = await createWorld({ config: { language: 'fr' } });
  t.after(() => world.app.stop());
  const reads = world.kubra.count('state');
  serve(world, {}, { alertId: ALERT_ID });
  world.clock.advance(15 * MINUTE);
  await world.app.tick();
  assert.equal(world.kubra.count('state'), reads + 1);
  assert.deepEqual(
    world.fake.sceneEvents.map((e) => e.key),
    ['map_alert'],
  );
  assert.equal(world.fake.states.length, 0, 'no device: no state');
});

test('an alert without title: its text stands for the title', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  await createAll(world);
  const alert = structuredClone(world.kubra.alert);
  alert._embedded.deployedAlertResourceList[0].data[0].bannerTitle = '';
  world.kubra.alert = alert;
  serve(world, {}, { alertId: ALERT_ID });
  world.clock.advance(15 * MINUTE);
  await world.app.tick();
  const total = totalId(world.gladys);
  assert.equal(world.fake.lastState(total.feature('alert')), 1);
  assert.match(world.fake.lastState(total.feature('alert_title')), /^Thunderstorms have caused/);
});

test('outage trigger: once per crossing, re-armed at 80 %, every county and the total', async (t) => {
  const world = await createWorld({
    config: { language: 'fr', counties: [], outage_threshold: 1000 },
  });
  t.after(() => world.app.stop());
  assert.equal(world.fake.sceneEvents.length, 0, 'calm map: nothing');

  serve(world, { BUCKS: { out: 1500, outages: 40 } }, { minutes: 15, index: 1 });
  world.clock.advance(15 * MINUTE);
  await world.app.tick();
  assert.deepEqual(world.fake.sceneEvents, [
    {
      key: 'outage_above',
      data: {
        area: 'BUCKS',
        area_name: 'Bucks',
        customers_out: 1500,
        customers_served: 230991,
        percent_out: 0.65,
        outage_count: 40,
        threshold: 1000,
      },
    },
  ]);

  // Still above, then just below (900 > 800): no new event.
  serve(world, { BUCKS: { out: 1300 } }, { minutes: 30, index: 2 });
  world.clock.advance(15 * MINUTE);
  await world.app.tick();
  serve(world, { BUCKS: { out: 900 } }, { minutes: 45, index: 3 });
  world.clock.advance(15 * MINUTE);
  await world.app.tick();
  serve(world, { BUCKS: { out: 1100 } }, { minutes: 60, index: 4 });
  world.clock.advance(15 * MINUTE);
  await world.app.tick();
  assert.equal(world.fake.sceneEvents.length, 1);

  // Back under 800, then above again: fires again. The total crosses too.
  serve(world, { BUCKS: { out: 700 } }, { minutes: 75, index: 5 });
  world.clock.advance(15 * MINUTE);
  await world.app.tick();
  serve(world, { BUCKS: { out: 2500 }, totals: { out: 2600 } }, { minutes: 90, index: 6 });
  world.clock.advance(15 * MINUTE);
  await world.app.tick();
  assert.deepEqual(
    world.fake.sceneEvents.map((e) => [e.data.area, e.data.customers_out]),
    [
      ['BUCKS', 1500],
      ['BUCKS', 2500],
      ['TOTAL', 2600],
    ],
  );
  assert.equal(world.fake.sceneEvents[2].data.area_name, 'PECO');
});

test('a crossing is remembered across a restart', async (t) => {
  const kubra = createFakeKubra();
  const clock = createClock();
  const config = { language: 'fr', counties: [], outage_threshold: 12 };
  const first = await createWorld({ kubra, clock, config });
  assert.equal(first.fake.sceneEvents.length, 3, 'Bucks (16), Philadelphia (15), the total (53)');
  await first.app.stop();
  const second = await createWorld({ kubra, clock, config, dataDir: first.dataDir });
  t.after(() => second.app.stop());
  assert.equal(second.fake.sceneEvents.length, 0);
  // A new threshold starts afresh.
  await second.fake.configUpdated({ ...config, outage_threshold: 15 });
  assert.deepEqual(
    second.fake.sceneEvents.map((e) => e.data.area),
    ['BUCKS', 'TOTAL'],
  );
});

test('an alert on the map: device, trigger once, widget; its loss keeps the figures', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  await createAll(world);
  const total = totalId(world.gladys);
  serve(world, {}, { alertId: ALERT_ID });
  world.clock.advance(15 * MINUTE);
  await world.app.tick();
  assert.equal(world.fake.lastState(total.feature('alert')), 1);
  assert.equal(
    world.fake.lastState(total.feature('alert_title')),
    'Severe weather in the PECO region',
  );
  assert.equal(world.fake.sceneEvents.length, 1);
  const event = world.fake.sceneEvents[0];
  assert.equal(event.key, 'map_alert');
  assert.equal(event.data.title, 'Severe weather in the PECO region');
  assert.match(event.data.text, /^Thunderstorms have caused outages[^<]*\nCrews are working/);
  assert.doesNotMatch(event.data.text, /</);

  const content = await widget(world, {}, 'en');
  assert.ok(content.data.components.some((c) => c.text === 'Severe weather in the PECO region'));

  // Same alert at the next read: no new event.
  serve(world, { totals: { out: 80 } }, { minutes: 30, index: 2, alertId: ALERT_ID });
  world.clock.advance(15 * MINUTE);
  await world.app.tick();
  assert.equal(world.fake.sceneEvents.length, 1);

  // The alert cannot be read: the figures are still published, the alert is not.
  world.kubra.alert = null;
  const before = world.fake.states.filter(
    (s) => s.device_feature_external_id === total.feature('alert'),
  ).length;
  serve(world, { totals: { out: 90 } }, { minutes: 45, index: 3, alertId: ALERT_ID });
  world.clock.advance(15 * MINUTE);
  await world.app.tick();
  assert.equal(world.fake.lastState(total.feature('customers_out')), 90);
  assert.equal(
    world.fake.states.filter((s) => s.device_feature_external_id === total.feature('alert')).length,
    before,
  );

  // The alert removed from the map.
  serve(world, {}, { minutes: 60, index: 4 });
  world.clock.advance(15 * MINUTE);
  await world.app.tick();
  assert.equal(world.fake.lastState(total.feature('alert')), 0);
});

test('widget: tiles, counties, caption, within the budget of the core', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const ack = await widget(world, {}, 'en');
  assert.equal(ack.success, true, ack.error);
  const content = ack.data;
  validateWidgetContent(content);
  const values = content.components.filter((c) => c.type === 'value');
  assert.deepEqual(
    values.map((c) => [c.label, c.value]),
    [
      ['Customers out', 53],
      ['Share out', 0],
      ['Outages', 26],
    ],
  );
  const status = content.components.find((c) => c.type === 'status');
  assert.equal(status.items.length, 6);
  assert.deepEqual(status.items[0], { label: 'Bucks', value: '16 / 230,991 · 0.01 %' });
  assert.equal(content.components.at(-1).text, 'PECO map of 03:51');
  assert.equal(content.components.filter((c) => c.type === 'chart').length, 0, 'no device yet');

  await createAll(world);
  const full = (await widget(world, {}, 'fr')).data;
  validateWidgetContent(full);
  const chart = full.components.find((c) => c.type === 'chart');
  assert.deepEqual(chart.device_features, [totalId(world.gladys).feature('customers_out')]);
  assert.ok(
    world.fake.discoveredDevices[0].features.some(
      (f) => f.external_id === chart.device_features[0],
    ),
  );
  assert.equal(
    full.components.find((c) => c.type === 'status').items[0].value,
    '16 / 230\u202f991 · 0,01 %',
  );

  const bare = (await widget(world, { show_chart: false, show_counties: false }, 'de')).data;
  assert.deepEqual(
    bare.components.map((c) => c.type),
    ['value', 'value', 'value', 'text'],
  );
});

test('widget: the map down before any read says so', async (t) => {
  const kubra = createFakeKubra();
  kubra.stateAnswer = () => json(500, {});
  const world = await createWorld({ kubra });
  t.after(() => world.app.stop());
  const content = (await widget(world, {}, 'es')).data;
  validateWidgetContent(content);
  assert.deepEqual(content.components, [
    { type: 'text', variant: 'body', text: 'El mapa de cortes de PECO no se puede leer ahora.' },
  ]);
});

test('action: the figures in green, a failure in red with the four languages', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const ok = await world.fake.action(ACTION_KEY, {});
  assert.equal(ok.success, true, ok.error);
  assert.equal(
    ok.data.message,
    'Carte PECO de 03:51 : 53 clients sur 1 704 347 privés de courant (0,00 %), 26 pannes. Aucune alerte.',
  );
  world.kubra.stateAnswer = () => {
    throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
  };
  const failed = await world.fake.action(ACTION_KEY, {});
  assert.equal(failed.success, false);
  assert.deepEqual(Object.keys(failed.error).sort(), ['de', 'en', 'es', 'fr']);
  assert.match(failed.error.fr, /illisible/);
});

test('every request names the integration, and no request goes elsewhere than Kubra', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  assert.ok(world.kubra.calls.length >= 2);
  for (const call of world.kubra.calls) {
    assert.match(call.url, /^https:\/\/kubra\.io\//);
    assert.match(call.headers['user-agent'], /^gladys-peco /);
  }
});

test('a new configuration re-publishes the devices and reads at once', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const reads = world.kubra.count('state');
  await world.fake.configUpdated({ language: 'en', counties: ['PHILADELPHIA', 'nowhere'] });
  assert.deepEqual(
    world.fake.discoveredDevices.map((d) => d.name),
    ['PECO outages (all counties)', 'PECO outages Philadelphia'],
  );
  assert.equal(world.kubra.count('state'), reads + 1);
  assert.ok(START > 0);
});
