// -----------------------------------------------------------------------------
// Every text the integration shows, in the four languages of the Gladys
// interface (en, fr, de, es). German says "du", Spanish says "usted", like the
// rest of guim31's integrations. Brands and county names (PECO, Bucks,
// Philadelphia…) stay as is.
//
//   - NAMES    : device and feature names, written once in the language of
//                the configuration (Gladys freezes them when a device is added);
//   - TEXT     : the fixed texts (widget, configuration screen, actions);
//   - MESSAGES : the texts built from a value, numbers in the local format.
//
// test/i18n.test.js checks that every entry carries exactly the four
// languages, with no empty text and no polite German.
// -----------------------------------------------------------------------------

import { LANGUAGES } from './config.js';

export { LANGUAGES };

/** Device and feature names, by language then key. */
export const NAMES = {
  en: {
    total: 'PECO outages (all counties)',
    county: 'PECO outages',
    customers_out: 'Customers out',
    customers_served: 'Customers served',
    percent_out: 'Share of customers out',
    outage_count: 'Outages in progress',
    alert: 'Alert on the outage map',
    alert_title: 'Outage map alert',
  },
  fr: {
    total: 'Pannes PECO (tous les comtés)',
    county: 'Pannes PECO',
    customers_out: 'Clients privés de courant',
    customers_served: 'Clients desservis',
    percent_out: 'Part des clients coupés',
    outage_count: 'Pannes en cours',
    alert: 'Alerte sur la carte des pannes',
    alert_title: 'Alerte de la carte des pannes',
  },
  de: {
    total: 'PECO-Ausfälle (alle Countys)',
    county: 'PECO-Ausfälle',
    customers_out: 'Kunden ohne Strom',
    customers_served: 'Versorgte Kunden',
    percent_out: 'Anteil der Kunden ohne Strom',
    outage_count: 'Laufende Ausfälle',
    alert: 'Warnung auf der Störungskarte',
    alert_title: 'Meldung der Störungskarte',
  },
  es: {
    total: 'Cortes de PECO (todos los condados)',
    county: 'Cortes de PECO',
    customers_out: 'Clientes sin luz',
    customers_served: 'Clientes atendidos',
    percent_out: 'Proporción de clientes sin luz',
    outage_count: 'Cortes en curso',
    alert: 'Alerta en el mapa de cortes',
    alert_title: 'Aviso del mapa de cortes',
  },
};

/** Fixed texts, by key then language. */
export const TEXT = {
  customersOut: {
    en: 'Customers out',
    fr: 'Clients coupés',
    de: 'Kunden ohne Strom',
    es: 'Clientes sin luz',
  },
  percentOut: { en: 'Share out', fr: 'Part coupée', de: 'Anteil ohne Strom', es: 'Proporción' },
  outages: { en: 'Outages', fr: 'Pannes', de: 'Ausfälle', es: 'Cortes' },
  chart: {
    en: 'Customers out, 24 h',
    fr: 'Clients coupés sur 24 h',
    de: 'Ohne Strom, 24 h',
    es: 'Sin luz, 24 h',
  },
  noAlert: {
    en: 'No alert on the map',
    fr: 'Aucune alerte sur la carte',
    de: 'Keine Warnung auf der Karte',
    es: 'Ninguna alerta en el mapa',
  },
  waiting: {
    en: 'Waiting for the first figures of the PECO outage map.',
    fr: 'En attente des premiers chiffres de la carte des pannes PECO.',
    de: 'Warte auf die ersten Zahlen der PECO-Störungskarte.',
    es: 'Esperando las primeras cifras del mapa de cortes de PECO.',
  },
  unreachable: {
    en: 'The PECO outage map cannot be read right now.',
    fr: 'La carte des pannes PECO est illisible pour le moment.',
    de: 'Die PECO-Störungskarte ist gerade nicht lesbar.',
    es: 'El mapa de cortes de PECO no se puede leer ahora.',
  },
  mapDown: {
    en: 'The PECO outage map cannot be read: see the integration logs.',
    fr: 'La carte des pannes PECO est illisible : voir les journaux de l’intégration.',
    de: 'Die PECO-Störungskarte ist nicht lesbar: sieh in die Protokolle der Integration.',
    es: 'El mapa de cortes de PECO no se puede leer: consulte los registros de la integración.',
  },
  stale: {
    en: 'The PECO outage map has not been updated for more than 3 hours.',
    fr: 'La carte des pannes PECO n’a pas été mise à jour depuis plus de 3 heures.',
    de: 'Die PECO-Störungskarte wurde seit über 3 Stunden nicht aktualisiert.',
    es: 'El mapa de cortes de PECO no se actualiza desde hace más de 3 horas.',
  },
  initFailed: {
    en: 'Initialization failed, check the integration logs.',
    fr: "L'initialisation a échoué, consultez les journaux de l'intégration.",
    de: 'Die Initialisierung ist fehlgeschlagen, sieh in die Protokolle der Integration.',
    es: 'La inicialización ha fallado, consulte los registros de la integración.',
  },
};

const locale = (language) => (LANGUAGES.includes(language) ? language : 'en');

/** A number in the format of a language. */
export function formatNumber(value, language, digits = 0) {
  return value.toLocaleString(locale(language), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/** "08:51", in the given time zone (Gladys' TZ by default). */
export function formatTime(at, language, timeZone) {
  return new Date(at).toLocaleTimeString(locale(language), {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    ...(timeZone ? { timeZone } : {}),
  });
}

/** The text of a language, English when missing. */
export const pick = (text, language) => text[language] ?? text.en;

const each = (build) =>
  Object.fromEntries(LANGUAGES.map((language) => [language, build(language)]));

/** Texts built from values: each returns the four languages. */
export const MESSAGES = {
  /** "Map of 08:51". */
  updatedAt: (time) => ({
    en: `PECO map of ${time}`,
    fr: `Carte PECO de ${time}`,
    de: `PECO-Karte von ${time}`,
    es: `Mapa de PECO de las ${time}`,
  }),
  /** A county row of the widget: "16 / 230,991 · 0.01 %". */
  countyRow: ({ out, served, percent }) =>
    each(
      (language) =>
        `${formatNumber(out, language)} / ${formatNumber(served, language)} · ${formatNumber(percent, language, 2)} %`,
    ),
  /** The answer of the test action. */
  testOk: ({ out, served, percent, outages, time, alertTitle }) => {
    const alert = alertTitle ? `"${alertTitle.slice(0, 60)}"` : null;
    return each((language) => {
      const o = formatNumber(out, language);
      const s = formatNumber(served, language);
      const p = formatNumber(percent, language, 2);
      const n = formatNumber(outages, language);
      return {
        en: `PECO map of ${time}: ${o} customers out of ${s} without power (${p} %), ${n} outages. ${alert ? `Alert: ${alert}.` : 'No alert.'}`,
        fr: `Carte PECO de ${time} : ${o} clients sur ${s} privés de courant (${p} %), ${n} pannes. ${alert ? `Alerte : ${alert}.` : 'Aucune alerte.'}`,
        de: `PECO-Karte von ${time}: ${o} von ${s} Kunden ohne Strom (${p} %), ${n} Ausfälle. ${alert ? `Warnung: ${alert}.` : 'Keine Warnung.'}`,
        es: `Mapa de PECO de las ${time}: ${o} de ${s} clientes sin luz (${p} %), ${n} cortes. ${alert ? `Alerta: ${alert}.` : 'Ninguna alerta.'}`,
      }[language];
    });
  },
};
