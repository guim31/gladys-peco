// -----------------------------------------------------------------------------
// The integration, wired on a Gladys client (the real one in index.js, the
// SDK's fake Gladys in the tests).
//
// Refresh: the devices are published without core polling (the period is 5 to
// 120 minutes, outside the core's list, and Gladys#3198). The container ticks
// every minute on its own timer; a tick reads the map when the configured
// period has passed, and only when a device is added, the outage trigger has
// a threshold, or a dashboard showed the widget in the last hour. A read:
//   - fetches currentState (a few hundred bytes); when its data interval is the
//     one already read, the report is not fetched again;
//   - fetches the alert of the map when one is deployed;
//   - fires the triggers, publishes the states that changed (each value sent
//     again at least every 6 hours: heartbeat). Nothing is published from a
//     failed read or from figures older than 3 hours.
// The core's onPoll, should a core poll anyway, only runs a tick when the
// timer missed one: it is the fallback.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { normalizeConfig } from './config.js';
import { COUNTIES, TOTAL } from './counties.js';
import { buildDevices, countyIds, countyStates, fresh, totalIds, totalStates } from './devices.js';
import { MESSAGES, TEXT, formatTime, pick } from './i18n.js';
import { createIssueLog } from './issues.js';
import { fetchAlert, fetchCurrentState, fetchReport } from './kubra.js';
import { Store } from './store.js';
import { MAP_ALERT, OUTAGE_ABOVE, TRIGGER_KEYS, alertEvent, outageEvents } from './triggers.js';
import { WIDGET_KEY, buildWidgetContent, normalizeSettings } from './widgets.js';

const logger = createLogger({ name: 'peco' });

export const TICK_MS = 60 * 1000;
export const HEARTBEAT_MS = 6 * 60 * 60 * 1000;
/** A widget shown in the last hour keeps the map read without any device. */
const WIDGET_INTEREST_MS = 60 * 60 * 1000;
/** A widget, an added device or the action read again at most this often. */
const MIN_GAP_MS = 60 * 1000;

export const ACTION_KEY = 'test_connection';
export { TRIGGER_KEYS };

/** A failure shown in red by Gladys: the message is the multi-language object. */
export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}

/**
 * @param {object} gladys GladysIntegration, or the SDK's fake Gladys
 * @param {object} [options]
 * @param {typeof fetch} [options.fetch]
 * @param {Store} [options.store]
 * @param {() => number} [options.now]
 * @param {boolean} [options.timers] run the minute timer
 * @param {string} [options.timeZone] for the times shown (Gladys' TZ by default)
 */
export function registerHandlers(
  gladys,
  {
    fetch: fetchImpl = globalThis.fetch,
    store = new Store(),
    now = () => Date.now(),
    timers = true,
    timeZone,
  } = {},
) {
  let config = normalizeConfig(gladys.config ?? {});
  /** What /data keeps: `{ triggers: { outage_above: …, map_alert: … } }`. */
  let persisted = { triggers: {} };
  /** The last report read: `{ at, interval, total, counties }`. */
  let report = null;
  /** The alert of the last read; null until a read gave it. */
  let alert = null;
  let attemptAt = -Infinity;
  let widgetShownAt = -Infinity;
  let lastTickAt = -Infinity;
  let lastStatus = null;
  let firstRead = true;
  let timer = null;
  let stopped = false;
  let ticking = null;

  const mapIssues = createIssueLog(logger.child('map'));
  const alertIssues = createIssueLog(logger.child('alert'));
  const gladysIssues = createIssueLog(logger);

  const ready = store.load().then((data) => {
    persisted = {
      triggers: data.triggers && typeof data.triggers === 'object' ? data.triggers : {},
    };
  });

  const isCreated = (id) => (gladys.devices ?? []).some((device) => device.external_id === id);
  const isTotalCreated = () => isCreated(totalIds(gladys).device);
  const isCountyCreated = (county) => isCreated(countyIds(gladys, county).device);
  const widgetWanted = () => now() - widgetShownAt < WIDGET_INTEREST_MS;
  const wanted = () =>
    isTotalCreated() ||
    config.counties.some(isCountyCreated) ||
    config.outage_threshold !== null ||
    widgetWanted();
  const periodMs = () => config.refresh_minutes * 60 * 1000;

  // --- Reading the map ----------------------------------------------------------

  /** Read the map; true when the figures are known (fresh or not). */
  async function refresh() {
    attemptAt = now();
    let state;
    try {
      state = await fetchCurrentState(fetchImpl);
      // A new interval only: the report of an interval never changes.
      if (state.interval !== report?.interval) {
        const next = await fetchReport(fetchImpl, state.interval);
        // Never replace a report with an older one.
        if (!report || Date.parse(state.at) >= Date.parse(report.at)) {
          report = { at: state.at, interval: state.interval, ...next };
          logger.debug(
            `PECO map of ${state.at}: ${report.total.out} customers out of ${report.total.served}`,
          );
        }
      }
      mapIssues.ok('read', 'The PECO outage map answers again');
      if (firstRead) {
        firstRead = false;
        logger.info(`PECO outage map reachable: data of ${state.at}`);
      }
    } catch (err) {
      mapIssues.fail('read', `The PECO outage map cannot be read: ${err.message}`);
      return false;
    }
    try {
      alert = await fetchAlert(fetchImpl, state.alertId);
      alertIssues.ok('read', 'The PECO map alert answers again');
    } catch (err) {
      // The figures are still good: the alert stays unknown until next time.
      alert = null;
      alertIssues.fail('read', `The PECO map alert cannot be read: ${err.message}`);
    }
    const current = fresh(report, now());
    if (current) {
      await fireOutageTriggers(current);
    }
    if (alert) {
      await fireAlertTrigger(alert);
    }
    return true;
  }

  // --- Triggers ---------------------------------------------------------------

  // A crossing is remembered even when Gladys refuses the event: it fires once
  // per crossing, never in a loop against a Gladys that is down.
  async function sendEvent(key, data) {
    try {
      await gladys.publishSceneEvent(key, data);
      logger.debug(`Trigger ${key}: ${JSON.stringify(data)}`);
    } catch (err) {
      gladysIssues.fail('scene-event', `Trigger ${key} not sent to Gladys: ${err.message}`);
    }
  }

  async function fireOutageTriggers(current) {
    const { state, events } = outageEvents(persisted.triggers, current, config.outage_threshold);
    saveTriggers(state);
    for (const { area, figures } of events) {
      await sendEvent(OUTAGE_ABOVE, {
        area,
        area_name: area === TOTAL ? 'PECO' : COUNTIES[area],
        customers_out: figures.out,
        customers_served: figures.served,
        percent_out: figures.percent,
        outage_count: figures.outages,
        threshold: config.outage_threshold,
      });
    }
  }

  async function fireAlertTrigger(read) {
    const { state, fire } = alertEvent(persisted.triggers, read);
    saveTriggers(state);
    if (fire) {
      logger.info(`Alert on the PECO outage map: ${read.title || '(untitled)'}`);
      await sendEvent(MAP_ALERT, {
        title: read.title || read.text.slice(0, 80),
        text: read.text || read.title,
      });
    }
  }

  /** Written only on change. */
  function saveTriggers(state) {
    if (JSON.stringify(state) !== JSON.stringify(persisted.triggers)) {
      persisted.triggers = state;
      store.save(persisted);
    }
  }

  // --- States -----------------------------------------------------------------

  async function publishStates() {
    const current = fresh(report, now());
    const states = [
      ...(isTotalCreated() ? totalStates(gladys, current, alert, config.language) : []),
      ...config.counties
        .filter(isCountyCreated)
        .flatMap((county) => countyStates(gladys, county, current)),
    ];
    if (states.length === 0) {
      return;
    }
    try {
      const { count } = await gladys.publishChangedStates(states, { heartbeat: HEARTBEAT_MS });
      if (count > 0) {
        logger.debug(`${count} state(s) published`);
      }
      gladysIssues.ok('states', 'States accepted by Gladys again');
    } catch (err) {
      gladysIssues.fail('states', `States not accepted by Gladys: ${err.message}`);
    }
  }

  /** The application status of the Configuration screen, sent on change only. */
  async function reportStatus() {
    let status = { connected: true };
    if (mapIssues.isFailing('read')) {
      status = { connected: false, message: TEXT.mapDown };
    } else if (report && !fresh(report, now())) {
      status = { connected: false, message: TEXT.stale };
    }
    const key = JSON.stringify(status);
    if (key === lastStatus) {
      return;
    }
    try {
      // The four languages: the core 5.2+ refuses a plain string.
      await gladys.setConnectionStatus(status.connected, status.message);
      lastStatus = key;
    } catch (err) {
      logger.debug(`Connection status not sent: ${err.message}`);
    }
  }

  // --- The tick ---------------------------------------------------------------

  /**
   * Read the map when due, publish what changed. One tick at a time: a second
   * caller waits for the one in progress.
   * @param {object} [options]
   * @param {boolean} [options.force] read now
   */
  async function tick({ force = false } = {}) {
    while (force && ticking) {
      await ticking.catch(() => {});
    }
    if (ticking) {
      return ticking;
    }
    ticking = (async () => {
      lastTickAt = now();
      if (gladys.connected === false) {
        logger.debug('Gladys unreachable: tick skipped');
        return;
      }
      let read = false;
      if (force || (wanted() && now() - attemptAt >= periodMs())) {
        await refresh();
        read = true;
      }
      await publishStates();
      await reportStatus();
      if (read && widgetWanted()) {
        gladys.requestWidgetRefresh(WIDGET_KEY);
      }
    })().finally(() => {
      ticking = null;
    });
    return ticking;
  }

  function schedule() {
    clearTimeout(timer);
    timer = null;
    if (!timers || stopped) {
      return;
    }
    timer = setTimeout(async () => {
      timer = null;
      try {
        await tick();
      } catch (err) {
        logger.error(`Refresh failed (${err.message})`);
      } finally {
        schedule();
      }
    }, TICK_MS);
  }

  /** (Re)start: publish the devices, read the map, then every minute. */
  async function start() {
    await ready;
    stopped = false;
    lastStatus = null;
    try {
      await gladys.publishDiscoveredDevices(buildDevices(gladys, config));
    } catch (err) {
      logger.error(`Publishing the devices failed: ${err.message}`);
    }
    schedule();
    await tick({ force: true });
  }

  // --- Handlers ---------------------------------------------------------------

  gladys.onScanRequest(async () => {
    await gladys.publishDiscoveredDevices(buildDevices(gladys, config));
  });

  gladys.onPoll(async () => {
    if (now() - lastTickAt < TICK_MS * 0.9) {
      return;
    }
    await tick();
  });

  // A device just added: every state again now (the core dropped the ones it
  // received before the feature existed; the SDK forgets the values it
  // remembered for that device), and the widget gains its chart.
  const onDeviceAdded = async () => {
    if (!fresh(report, now()) && now() - attemptAt >= MIN_GAP_MS) {
      await refresh();
    }
    await publishStates();
    gladys.requestWidgetRefresh(WIDGET_KEY);
  };
  gladys.onDeviceCreated(onDeviceAdded);
  gladys.onDeviceUpdated(onDeviceAdded);
  gladys.onDeviceDeleted(() => gladys.requestWidgetRefresh(WIDGET_KEY));

  gladys.onAction(ACTION_KEY, async () => {
    logger.info('Action: test the PECO outage map');
    const ok = await refresh();
    await publishStates();
    await reportStatus();
    if (!ok) {
      throw new ActionFailure(TEXT.mapDown);
    }
    const current = fresh(report, now());
    if (!current) {
      throw new ActionFailure(TEXT.stale);
    }
    const message = MESSAGES.testOk({
      ...current.total,
      time: formatTime(current.at, config.language, timeZone),
      alertTitle: alert?.active ? alert.title || alert.text : null,
    });
    return pick(message, config.language);
  });

  gladys.onWidgetGet(WIDGET_KEY, async ({ settings, language }) => {
    widgetShownAt = now();
    if (!fresh(report, now()) && now() - attemptAt >= MIN_GAP_MS) {
      await refresh();
    }
    return buildWidgetContent({
      report: fresh(report, now()),
      alert,
      settings: normalizeSettings(settings),
      threshold: config.outage_threshold,
      chartFeature: isTotalCreated() ? totalIds(gladys).feature('customers_out') : null,
      failing: mapIssues.isFailing('read'),
      language,
      timeZone,
    });
  });

  gladys.onConfigUpdated(async (raw) => {
    config = normalizeConfig(raw);
    logger.info('New configuration received');
    await start();
  });

  gladys.on('connected', async () => {
    try {
      config = normalizeConfig(await gladys.getConfig());
      await start();
    } catch (err) {
      logger.error(`Post-connection initialization failed: ${err.message}`);
      await gladys.setConnectionStatus(false, TEXT.initFailed).catch(() => {});
    }
  });

  return {
    ready,
    tick,
    /** For the tests: what the integration holds. */
    get report() {
      return report;
    },
    get alert() {
      return alert;
    },
    get triggers() {
      return persisted.triggers;
    },
    /** Stop the timer and wait for the last write under /data. */
    async stop() {
      stopped = true;
      clearTimeout(timer);
      timer = null;
      await ticking?.catch(() => {});
      await store.flush();
    },
  };
}
