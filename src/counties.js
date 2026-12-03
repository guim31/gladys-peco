// -----------------------------------------------------------------------------
// The counties of the PECO service area, as named by the outage report (upper
// case). The key is the platform id of a county device: frozen once published.
// "TOTAL" stands for the whole of PECO in the trigger filter and events.
// -----------------------------------------------------------------------------

/** Report name → display name (a proper noun: the same in every language). */
export const COUNTIES = {
  BUCKS: 'Bucks',
  CHESTER: 'Chester',
  DELAWARE: 'Delaware',
  MONTGOMERY: 'Montgomery',
  PHILADELPHIA: 'Philadelphia',
  YORK: 'York',
};

export const COUNTY_IDS = Object.keys(COUNTIES);

/** The whole service area, in the trigger filter and events. */
export const TOTAL = 'TOTAL';
