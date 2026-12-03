// -----------------------------------------------------------------------------
// The "PECO outages" dashboard widget: customers out, the share out and the
// outages in progress for the whole of PECO as tiles, the alert of the map, a
// 24-hour chart of the customers out from the history Gladys keeps (once the
// "all counties" device is added), and one status row per county (every
// county of the report: no device needed).
//
// Budget (core): 8 components, 2 texts. This content uses at most 3 tiles,
// 1 text (the alert), 1 chart, 1 status and 1 caption, in the order of
// importance (the core drops from the end). The alert, the chart and the
// counties each have a setting to hide them.
// -----------------------------------------------------------------------------

import {
  WIDGET_CHART_INTERVALS,
  WIDGET_CHART_TYPES,
  WIDGET_COLORS,
} from '@gladysassistant/integration-sdk';
import { COUNTIES } from './counties.js';
import { MESSAGES, TEXT, formatTime, pick } from './i18n.js';

export const WIDGET_KEY = 'outages';

/** The content is cached by the core: refetched every 5 minutes at most. */
export const WIDGET_TTL_SECONDS = 300;

/**
 * Green without outage, orange from 0.5 % of customers out (or over the
 * threshold of the trigger), red from 5 %.
 * @param {{ out: number, percent: number }} figures
 * @param {number | null} threshold
 */
export function outageColor({ out, percent }, threshold) {
  if (out === 0) {
    return WIDGET_COLORS.SUCCESS;
  }
  if (percent >= 5) {
    return WIDGET_COLORS.DANGER;
  }
  if (percent >= 0.5 || (threshold !== null && out > threshold)) {
    return WIDGET_COLORS.WARNING;
  }
  return undefined;
}

/** The widget settings, normalized: every block shown by default. */
export function normalizeSettings(settings = {}) {
  return {
    showAlert: settings.show_alert !== false,
    showChart: settings.show_chart !== false,
    showCounties: settings.show_counties !== false,
  };
}

/**
 * Build the widget content.
 * @param {object} options
 * @param {{ at: string, total: object, counties: Record<string, object> } | null} options.report fresh enough to show
 * @param {{ active: boolean, title: string } | null} options.alert
 * @param {ReturnType<typeof normalizeSettings>} options.settings
 * @param {number | null} options.threshold
 * @param {string | null} options.chartFeature the customers-out feature, once its device exists
 * @param {boolean} options.failing the map cannot be read right now
 * @param {string} options.language
 * @param {string} [options.timeZone]
 */
export function buildWidgetContent({
  report,
  alert,
  settings,
  threshold,
  chartFeature,
  failing,
  language,
  timeZone,
}) {
  const components = [];
  if (!report) {
    components.push({
      type: 'text',
      variant: 'body',
      text: pick(failing ? TEXT.unreachable : TEXT.waiting, language),
    });
    return { ttl_seconds: WIDGET_TTL_SECONDS, components };
  }
  const { total } = report;
  const color = outageColor(total, threshold);
  components.push(
    {
      type: 'value',
      label: pick(TEXT.customersOut, language),
      value: total.out,
      icon: 'zap-off',
      ...(color ? { color } : {}),
    },
    {
      type: 'value',
      label: pick(TEXT.percentOut, language),
      value: total.percent,
      unit: '%',
      icon: 'percent',
    },
    {
      type: 'value',
      label: pick(TEXT.outages, language),
      value: total.outages,
      icon: 'alert-triangle',
    },
  );
  if (settings.showAlert && alert?.active) {
    components.push({
      type: 'text',
      variant: 'body',
      text: alert.title || alert.text.slice(0, 200),
    });
  }
  if (settings.showChart && chartFeature) {
    components.push({
      type: 'chart',
      device_features: [chartFeature],
      interval: WIDGET_CHART_INTERVALS.LAST_DAY,
      chart_type: WIDGET_CHART_TYPES.LINE,
      title: pick(TEXT.chart, language),
    });
  }
  if (settings.showCounties) {
    const items = Object.keys(COUNTIES)
      .filter((county) => report.counties[county])
      .map((county) => {
        const figures = report.counties[county];
        const rowColor = outageColor(figures, threshold);
        return {
          label: COUNTIES[county],
          value: pick(MESSAGES.countyRow(figures), language),
          ...(rowColor ? { color: rowColor } : {}),
        };
      });
    if (items.length > 0) {
      components.push({ type: 'status', items });
    }
  }
  components.push({
    type: 'text',
    variant: 'caption',
    text: pick(MESSAGES.updatedAt(formatTime(report.at, language, timeZone)), language),
  });
  return { ttl_seconds: WIDGET_TTL_SECONDS, components };
}
