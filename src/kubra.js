// -----------------------------------------------------------------------------
// The public PECO outage map, hosted by Kubra Storm Center. No account, no key:
// the same three JSON files the map page reads, over HTTPS.
//
//   1. currentState: the id of the latest data interval, the time of that
//      data (`updatedAt`) and the id of the alert deployed on the map, if any;
//   2. the summary report of that interval: customers out and served, and the
//      number of outages, per county and for the whole of PECO;
//   3. the deployed alert (title and HTML text), only when the map shows one.
//
// Ids and URLs from the `peco` library used by Home Assistant (IceBotYT,
// MIT), checked against the live map on 2026-12-03.
//
// The report masks small figures for the map ("< 5 %": `percent_cust_a` is
// 4.99999 with `mask: 5`), so the percentage is computed here from the
// customer counts, never taken from the report.
// -----------------------------------------------------------------------------

import { HttpError, requestJson } from './http.js';

const INSTANCE = '39e6d9f3-fdea-4539-848f-b8631945da6f';
const VIEW = '74de8a50-3f45-4f6a-9483-fd618bb9165d';
const REPORT = 'a36a6292-1c55-44de-a6a9-44fedf9482ee';

export const STATE_URL = `https://kubra.io/stormcenter/api/v1/stormcenters/${INSTANCE}/views/${VIEW}/currentState?preview=false`;
export const reportUrl = (interval) =>
  `https://kubra.io/${interval}/public/reports/${REPORT}_report.json`;
export const alertUrl = (deployment) =>
  `https://kubra.io/stormcenter/api/v1/stormcenters/${INSTANCE}/alerts/deployed?id=${encodeURIComponent(deployment)}&viewId=${VIEW}`;

/** The text of an alert kept for a trigger variable. */
export const ALERT_TEXT_MAX = 500;
/** The title kept for a text feature. */
export const ALERT_TITLE_MAX = 200;

/** The answer is not what the map serves. */
export class BadDataError extends Error {
  constructor(message) {
    super(message);
    this.name = 'BadDataError';
  }
}

/**
 * The current state of the map.
 * @param {typeof fetch} fetchImpl
 * @returns {Promise<{ interval: string, at: string, alertId: string | null }>}
 */
export async function fetchCurrentState(fetchImpl) {
  return parseCurrentState(await requestJson(fetchImpl, STATE_URL, 'The PECO outage map'));
}

/** @param {any} body */
export function parseCurrentState(body) {
  const interval = body?.data?.interval_generation_data;
  // A path such as "data/092938e2-…": checked before it is put in a URL.
  if (typeof interval !== 'string' || !/^data\/[0-9a-f-]{36}$/i.test(interval)) {
    throw new BadDataError('The PECO outage map answered without a data interval');
  }
  const updatedAt = Number(body.updatedAt);
  if (!Number.isFinite(updatedAt) || updatedAt <= 0) {
    throw new BadDataError('The PECO outage map answered without an update time');
  }
  const alertId = body.controlCenter?.alertDeploymentId;
  return {
    interval,
    at: new Date(updatedAt).toISOString(),
    alertId: typeof alertId === 'string' && alertId !== '' ? alertId : null,
  };
}

/**
 * The summary report of an interval.
 * @param {typeof fetch} fetchImpl
 * @param {string} interval
 */
export async function fetchReport(fetchImpl, interval) {
  return parseReport(await requestJson(fetchImpl, reportUrl(interval), 'The PECO outage report'));
}

/** A count of the report: `{ val }` or a plain number. */
function count(value, what) {
  const number = typeof value === 'object' && value !== null ? value.val : value;
  if (typeof number !== 'number' || !Number.isFinite(number) || number < 0) {
    throw new BadDataError(`The PECO outage report has no valid ${what}`);
  }
  return Math.round(number);
}

/** Customers out, served, outages and the share out (%, two decimals). */
function figures(entry, what) {
  const out = count(entry?.cust_a, `${what} customers out`);
  const served = count(entry?.cust_s, `${what} customers served`);
  const outages = count(entry?.n_out, `${what} outage count`);
  const percent = served > 0 ? Math.round((out / served) * 10000) / 100 : 0;
  return { out, served, outages, percent: Math.min(100, percent) };
}

/**
 * @param {any} body
 * @returns {{ total: ReturnType<typeof figures>, counties: Record<string, ReturnType<typeof figures>> }}
 */
export function parseReport(body) {
  const data = body?.file_data;
  if (!data || !Array.isArray(data.areas) || !data.totals) {
    throw new BadDataError('The PECO outage report has no areas or totals');
  }
  const counties = {};
  for (const area of data.areas) {
    if (area?.key !== 'county' || typeof area.name !== 'string') {
      continue;
    }
    counties[area.name.trim().toUpperCase()] = figures(area, area.name);
  }
  return { total: figures(data.totals, 'total'), counties };
}

/** HTML of an alert → plain text, paragraphs kept as line breaks. */
export function plainText(html) {
  return String(html ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

const cut = (text, max) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

/**
 * The alert deployed on the map; `{ active: false }` when there is none.
 * @param {typeof fetch} fetchImpl
 * @param {string | null} alertId
 * @returns {Promise<{ active: boolean, title: string, text: string }>}
 */
export async function fetchAlert(fetchImpl, alertId) {
  if (!alertId) {
    return { active: false, title: '', text: '' };
  }
  return parseAlert(await requestJson(fetchImpl, alertUrl(alertId), 'The PECO map alert'));
}

/** @param {any} body */
export function parseAlert(body) {
  const list = body?._embedded?.deployedAlertResourceList;
  const alert = Array.isArray(list) ? list[0]?.data?.[0] : undefined;
  if (!alert) {
    return { active: false, title: '', text: '' };
  }
  const title = cut(plainText(alert.bannerTitle), ALERT_TITLE_MAX);
  const text = cut(plainText(alert.content), ALERT_TEXT_MAX);
  return { active: title !== '' || text !== '', title, text };
}

export { HttpError };
