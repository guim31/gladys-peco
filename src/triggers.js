// -----------------------------------------------------------------------------
// The scene triggers.
//
//   outage_above  the customers out of a county (or of the whole of PECO)
//                 rise above `outage_threshold`. Every county is watched, a
//                 device is not needed: the report names them all. Once per
//                 crossing, re-armed once the count is back to 80 % of the
//                 threshold (hysteresis: an outage map moves every quarter of
//                 an hour, a scene must not fire at every reading).
//   map_alert     an alert appears on the outage map, or its text changes.
//                 Its title and text are variables of the scene.
//
// A Gladys scene can start on a device value, but only once the device is
// added and without hysteresis; it cannot pass the alert text either.
// What is "on" is kept under /data with its threshold: a restart does not
// fire again, a new threshold starts afresh (and fires if already crossed).
// -----------------------------------------------------------------------------

import { COUNTIES, TOTAL } from './counties.js';

export const OUTAGE_ABOVE = 'outage_above';
export const MAP_ALERT = 'map_alert';
export const TRIGGER_KEYS = [OUTAGE_ABOVE, MAP_ALERT];

/** Re-armed below this share of the threshold. */
export const REARM_RATIO = 0.8;

/** Every area the trigger watches: the counties, then the whole of PECO. */
export const AREAS = [...Object.keys(COUNTIES), TOTAL];

/**
 * The outage events due for a new report, and the new persisted state.
 * @param {object} state persisted `{ outage_above: { threshold, on: { AREA: true } } }`
 * @param {{ total: object, counties: Record<string, object> }} report
 * @param {number | null} threshold
 * @returns {{ state: object, events: Array<{ area: string, figures: object }> }}
 */
export function outageEvents(state, report, threshold) {
  const next = { ...state };
  if (threshold === null) {
    delete next[OUTAGE_ABOVE];
    return { state: next, events: [] };
  }
  const previous = next[OUTAGE_ABOVE];
  const entry =
    previous && previous.threshold === threshold
      ? { threshold, on: { ...previous.on } }
      : { threshold, on: {} };
  const events = [];
  for (const area of AREAS) {
    const figures = area === TOTAL ? report.total : report.counties[area];
    if (!figures) {
      continue; // not in this report: neither fired nor re-armed
    }
    if (entry.on[area]) {
      if (figures.out <= threshold * REARM_RATIO) {
        delete entry.on[area];
      }
    } else if (figures.out > threshold) {
      entry.on[area] = true;
      events.push({ area, figures });
    }
  }
  next[OUTAGE_ABOVE] = entry;
  return { state: next, events };
}

/** What identifies an alert: its title and text. */
export const alertSignature = (alert) => (alert.active ? `${alert.title}\n${alert.text}` : '');

/**
 * Whether a newly read alert fires the trigger, and the new persisted state.
 * @param {object} state persisted `{ map_alert: "<signature>" }`
 * @param {{ active: boolean, title: string, text: string }} alert
 */
export function alertEvent(state, alert) {
  const signature = alertSignature(alert);
  const next = { ...state };
  if (signature === '') {
    delete next[MAP_ALERT];
    return { state: next, fire: false };
  }
  next[MAP_ALERT] = signature;
  return { state: next, fire: state[MAP_ALERT] !== signature };
}
