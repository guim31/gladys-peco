// -----------------------------------------------------------------------------
// The devices and their states.
//
//   - "PECO outages (all counties)" (always offered), the whole service area:
//       counter-sensor/integer ×4   customers out, customers served, share of
//                                   customers out (%, two decimals), outages in
//                                   progress
//       input/binary                an alert is shown on the outage map
//       text/text                   its title ("No alert on the map" otherwise)
//   - one "PECO outages <County>" per county followed: the same four counters.
//
// Gladys has no generic count nor percentage sensor: counter-sensor/integer
// is the couple its front draws for a count (us-grid does the same for its
// shares). Ids are built from fixed platform ids ("peco", "peco-bucks"):
// they must never change.
//
// No core polling: the map is read on the container's own timer, every 5 to
// 120 minutes (src/app.js), so `should_poll` is false and no `poll_frequency`
// is published.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';
import { COUNTIES } from './counties.js';
import { NAMES, TEXT } from './i18n.js';

export const TOTAL_TYPE = 'total';
export const COUNTY_TYPE = 'county';
const UTILITY = 'peco';

/** Feature keys: frozen once published (Gladys keys history and scenes on them). */
export const COUNTER_FEATURES = [
  'customers_out',
  'customers_served',
  'percent_out',
  'outage_count',
];
export const TOTAL_FEATURES = [...COUNTER_FEATURES, 'alert', 'alert_title'];

/** Figures older than this are not published: better no value than a stale one. */
export const DATA_MAX_AGE_MS = 3 * 60 * 60 * 1000;

/** PECO serves about 1.7 million customers: one display bound for every count. */
const CUSTOMERS_MAX = 3_000_000;
const OUTAGES_MAX = 100_000;

export const totalIds = (gladys) => gladys.externalIds(TOTAL_TYPE, UTILITY);
export const countyIds = (gladys, county) =>
  gladys.externalIds(COUNTY_TYPE, `${UTILITY}-${county.toLowerCase()}`);

const base = { read_only: true, has_feedback: false, keep_history: true };

function feature(ids, key, name, definition) {
  return { ...base, ...definition, name, external_id: ids.feature(key) };
}

function counters(ids, names) {
  const count = (key, max) =>
    feature(ids, key, names[key], {
      category: DEVICE_FEATURE_CATEGORIES.COUNTER_SENSOR,
      type: DEVICE_FEATURE_TYPES.SENSOR.INTEGER,
      min: 0,
      max,
    });
  return [
    count('customers_out', CUSTOMERS_MAX),
    count('customers_served', CUSTOMERS_MAX),
    { ...count('percent_out', 100), unit: DEVICE_FEATURE_UNITS.PERCENT },
    count('outage_count', OUTAGES_MAX),
  ];
}

/**
 * The discovery payload: the whole of PECO always, a device per county followed.
 * @param {object} gladys
 * @param {ReturnType<import('./config.js').normalizeConfig>} config
 */
export function buildDevices(gladys, config) {
  const names = NAMES[config.language] ?? NAMES.fr;
  const total = totalIds(gladys);
  return [
    {
      name: names.total,
      external_id: total.device,
      should_poll: false,
      features: [
        ...counters(total, names),
        feature(total, 'alert', names.alert, {
          category: DEVICE_FEATURE_CATEGORIES.INPUT,
          type: DEVICE_FEATURE_TYPES.SENSOR.BINARY,
          min: 0,
          max: 1,
        }),
        // A title: no history.
        feature(total, 'alert_title', names.alert_title, {
          category: DEVICE_FEATURE_CATEGORIES.TEXT,
          type: DEVICE_FEATURE_TYPES.TEXT.TEXT,
          keep_history: false,
          min: 0,
          max: 0,
        }),
      ],
    },
    ...config.counties.map((county) => {
      const ids = countyIds(gladys, county);
      return {
        name: `${names.county} ${COUNTIES[county]}`,
        external_id: ids.device,
        should_poll: false,
        features: counters(ids, names),
      };
    }),
  ];
}

/** The data if fresh enough, else null. */
export const fresh = (data, now) =>
  data && now - Date.parse(data.at) <= DATA_MAX_AGE_MS ? data : null;

const counterStates = (ids, figures) => [
  { device_feature_external_id: ids.feature('customers_out'), state: figures.out },
  { device_feature_external_id: ids.feature('customers_served'), state: figures.served },
  { device_feature_external_id: ids.feature('percent_out'), state: figures.percent },
  { device_feature_external_id: ids.feature('outage_count'), state: figures.outages },
];

/**
 * The states of the whole-PECO device.
 * @param {object} gladys
 * @param {{ at: string, total: object } | null} report fresh enough to publish
 * @param {{ active: boolean, title: string } | null} alert null when unknown
 * @param {string} language
 */
export function totalStates(gladys, report, alert, language) {
  const ids = totalIds(gladys);
  const states = report ? counterStates(ids, report.total) : [];
  if (alert) {
    states.push(
      { device_feature_external_id: ids.feature('alert'), state: alert.active ? 1 : 0 },
      {
        device_feature_external_id: ids.feature('alert_title'),
        // Never empty: the core ignores an empty text.
        text: alert.active
          ? alert.title || alert.text.slice(0, 200)
          : (TEXT.noAlert[language] ?? TEXT.noAlert.en),
      },
    );
  }
  return states;
}

/**
 * The states of a county device; none when the report does not name it.
 * @param {object} gladys
 * @param {string} county
 * @param {{ counties: Record<string, object> } | null} report fresh enough to publish
 */
export function countyStates(gladys, county, report) {
  const figures = report?.counties[county];
  return figures ? counterStates(countyIds(gladys, county), figures) : [];
}
