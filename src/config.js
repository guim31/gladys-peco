// -----------------------------------------------------------------------------
// Integration configuration.
//
// Filled in by the user in Gladys from the `config_schema` of
// `gladys-assistant-integration.json`. This module provides the defaults and
// normalizes the received object, so the rest of the code never deals with
// `undefined` or with a value typed by hand with stray spaces.
// -----------------------------------------------------------------------------

import { COUNTIES } from './counties.js';

/** The languages of the Gladys interface, every text exists in all four. */
export const LANGUAGES = ['en', 'fr', 'de', 'es'];

/** The map refreshes about every quarter of an hour: five minutes at the least. */
export const MIN_REFRESH_MINUTES = 5;
export const MAX_REFRESH_MINUTES = 120;

// Defaults: they MUST stay consistent with the `default` values declared in the
// `config_schema` of the manifest (test/manifest.test.js checks it).
export const DEFAULT_CONFIG = {
  // Counties followed, one device each. No default in the manifest (a multi_select).
  counties: [],
  // How often the map is read, in minutes.
  refresh_minutes: 15,
  // Customers out above which the "outage above threshold" trigger fires. Empty: off.
  outage_threshold: null,
  // Language of the device and feature names (frozen when a device is added)
  // and of the texts the container produces where Gladys does not say the
  // user's language (scene events, configuration messages).
  language: 'fr',
};

/**
 * Merge the user config with the defaults.
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const language = String(raw.language ?? DEFAULT_CONFIG.language);
  const minutes = toNumber(raw.refresh_minutes);
  const threshold = toNumber(raw.outage_threshold);
  return {
    counties: normalizeCounties(raw.counties),
    refresh_minutes:
      minutes === null
        ? DEFAULT_CONFIG.refresh_minutes
        : Math.min(MAX_REFRESH_MINUTES, Math.max(MIN_REFRESH_MINUTES, Math.round(minutes))),
    outage_threshold: threshold === null ? null : Math.max(1, Math.round(threshold)),
    language: LANGUAGES.includes(language) ? language : DEFAULT_CONFIG.language,
  };
}

/** A number field, possibly typed as text ("12,5"); empty → null. */
export function toNumber(raw) {
  if (raw === null || raw === undefined || String(raw).trim() === '') {
    return null;
  }
  const value = Number(String(raw).trim().replace(',', '.'));
  return Number.isFinite(value) ? value : null;
}

/**
 * The counties chosen: an array from the multi_select (a comma-separated
 * string is accepted too, any case), unknown names dropped, once each, in the
 * order of the list.
 * @param {unknown} raw
 * @returns {string[]}
 */
function normalizeCounties(raw) {
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : [];
  const ids = new Set(list.map((id) => String(id).trim().toUpperCase()));
  return Object.keys(COUNTIES).filter((id) => ids.has(id));
}
