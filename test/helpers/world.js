// -----------------------------------------------------------------------------
// A complete test world: the SDK's fake Gladys, a fake Kubra (the real answers
// of the PECO outage map recorded on 2026-12-03, behind one fake `fetch`), a
// temporary /data and a manual clock, with the integration wired on top
// through registerHandlers. No timer runs unless `timers: true`: the tests
// call `app.tick()`. No test touches the network.
// -----------------------------------------------------------------------------

import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { Store } from '../../src/store.js';
import { STATE_URL, alertUrl, reportUrl } from '../../src/kubra.js';
import { countyIds, totalIds } from '../../src/devices.js';

// The integration logs its lifecycle; keep the test output readable.
process.env.LOG_LEVEL ??= 'silent';

export const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));

/** Real answers of the PECO map, 2026-12-03 08:51 UTC (a calm morning). */
export const STATE = fixture('kubra-peco-current-state.json');
export const REPORT = fixture('kubra-peco-report.json');
/** An alert in the shape the map serves (see README: no alert was live). */
export const ALERT = fixture('kubra-peco-alert.json');
export const INTERVAL = STATE.data.interval_generation_data;
export const UPDATED_AT = STATE.updatedAt;
export const ALERT_ID = '5f1c2b3a-0d4e-4f60-8a7b-9c0d1e2f3a4b';

/** Three minutes after the data of the map. */
export const START = UPDATED_AT + 3 * 60 * 1000;
export const TIME_ZONE = 'America/New_York';

export const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

/** A manual clock. */
export function createClock(start = START) {
  const clock = {
    time: start,
    now: () => clock.time,
    advance(ms) {
      clock.time += ms;
    },
  };
  return clock;
}

/** A copy of the report with other figures: `{ BUCKS: { out, served?, outages? }, totals: {…} }`. */
export function reportWith(changes) {
  const body = structuredClone(REPORT);
  for (const area of body.file_data.areas) {
    const change = changes[area.name];
    if (change) {
      area.cust_a = { val: change.out };
      area.cust_s = change.served ?? area.cust_s;
      area.n_out = change.outages ?? area.n_out;
    }
  }
  if (changes.totals) {
    body.file_data.totals.cust_a = { val: changes.totals.out };
    body.file_data.totals.n_out = changes.totals.outages ?? body.file_data.totals.n_out;
  }
  return body;
}

/** A new map interval: a new data id, a new update time. */
export function nextState({ minutes = 15, index = 1, alertId = null } = {}) {
  const state = structuredClone(STATE);
  state.updatedAt = UPDATED_AT + minutes * 60 * 1000;
  state.data.interval_generation_data = `data/00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
  state.controlCenter.alertDeploymentId = alertId;
  return state;
}

/**
 * A fake Kubra. Its answers can be changed between two calls; every call is
 * recorded (url, headers).
 */
export function createFakeKubra() {
  const kubra = {
    calls: [],
    state: STATE,
    /** interval → report body */
    reports: { [INTERVAL]: REPORT },
    alert: ALERT,
    stateAnswer: () => json(200, kubra.state),
    /** @type {typeof fetch} */
    fetch: async (url, init = {}) => {
      const request = { url: String(url), headers: init.headers ?? {} };
      kubra.calls.push(request);
      if (request.url === STATE_URL) {
        return kubra.stateAnswer();
      }
      for (const [interval, body] of Object.entries(kubra.reports)) {
        if (request.url === reportUrl(interval)) {
          return json(200, body);
        }
      }
      if (request.url === alertUrl(ALERT_ID)) {
        return kubra.alert ? json(200, kubra.alert) : json(401, { message: 'Unauthorized' });
      }
      if (request.url.startsWith('https://kubra.io/')) {
        return json(403, { message: 'Forbidden' });
      }
      throw new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } });
    },
    count: (kind) =>
      kubra.calls.filter((c) =>
        kind === 'state'
          ? c.url === STATE_URL
          : kind === 'report'
            ? c.url.includes('/public/reports/')
            : c.url.includes('/alerts/'),
      ).length,
  };
  return kubra;
}

/**
 * @param {object} [options]
 * @param {object} [options.config] raw integration config
 * @param {Array} [options.devices] devices already created in Gladys
 * @param {boolean} [options.connect]
 * @param {boolean} [options.timers]
 */
export async function createWorld({
  clock = createClock(),
  kubra = createFakeKubra(),
  config = { language: 'fr', counties: ['BUCKS'] },
  devices = [],
  connect = true,
  dataDir = mkdtempSync(join(tmpdir(), 'gladys-peco-')),
  timers = false,
} = {}) {
  const gladys = createFakeGladys({ config, devices });
  const app = registerHandlers(gladys, {
    fetch: kubra.fetch,
    store: new Store(dataDir),
    now: clock.now,
    timers,
    timeZone: TIME_ZONE,
  });
  if (connect) {
    await gladys.connect();
  }
  return { gladys, fake: gladys.fake, kubra, app, clock, dataDir };
}

export const totalId = (gladys) => totalIds(gladys);
export const countyId = (gladys, county) => countyIds(gladys, county);

/** Add every discovered device in Gladys, as the user would. */
export async function createAll(world) {
  for (const device of world.fake.discoveredDevices) {
    await world.fake.deviceCreated(device);
  }
}

/** The discovered devices of a configuration. */
export async function discoveredDevices(config) {
  const world = await createWorld({ config, connect: true });
  const devices = world.fake.discoveredDevices;
  await world.app.stop();
  return devices;
}
