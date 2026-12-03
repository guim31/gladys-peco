# PECO Outage Counter for Gladys Assistant

A [Gladys Assistant](https://gladysassistant.com) external integration: the number of
[PECO](https://www.peco.com) customers without power (southeastern Pennsylvania), by county and for
the whole service area, from the public PECO outage map. No account, no key.

> Developed without a PECO account (the map is public): feedback welcome on the
> [Gladys forum](https://community.gladysassistant.com).

## Features

- **PECO outages (all counties)** device: customers out, customers served, share of customers out
  (computed from the counts, two decimals), outages in progress, and the alert PECO shows on its
  map during a storm (yes/no and its title).
- One device per **county** followed (Bucks, Chester, Delaware, Montgomery, Philadelphia, York):
  the same four figures.
- **Scene triggers**: customers out above a threshold, in any county or for the whole of PECO (once
  per crossing, re-armed at 80 % of the threshold, remembered across restarts), and a new alert on
  the map, with its title and text as variables.
- **Dashboard widget**: customers out, share, outages, the map alert, a 24-hour chart and one row
  per county; each optional block can be hidden.
- A **Test the PECO outage map** action.
- English, French, German and Spanish.

## Requirements

- Gladys Assistant 5.3.0 or later.
- Internet access from Gladys to `kubra.io`, the host of the PECO outage map.

## Installation

In Gladys: **Integrations → Install from GitHub**, then the address of this repository,
`https://github.com/guim31/gladys-peco`. Pick your counties in the configuration, then add the
devices from the Discovery tab. User documentation: [`docs/en.md`](docs/en.md)
([fr](docs/fr.md), [de](docs/de.md), [es](docs/es.md)).

## How it works

The PECO outage map is a Kubra Storm Center. The integration reads the same public JSON files as
the map page:

1. `currentState`: the id of the latest data interval, its time and the id of the alert deployed
   on the map, if any;
2. the summary report of that interval: customers out (`cust_a`), served (`cust_s`) and outages
   (`n_out`) per county and in total. It is fetched only when the interval changed;
3. the deployed alert, only when the map shows one.

The container reads the map on its own timer, every 15 minutes by default (5 to 120), and only
when a device is added, the trigger threshold is set or the widget was shown in the last hour. It
publishes only the values that changed, each value again at least every 6 hours, and nothing from
figures older than 3 hours. Under `/data` it keeps one small file: the trigger crossings and the
last alert seen.

The map masks small percentages ("< 5 %": `percent_cust_a` is 4.99999); the share is computed
from the counts instead.

## Limitations

- Figures are PECO's own estimates, a few minutes behind the field.
- No check of your own meter: the PECO "meter ping" of the Home Assistant library needs the phone
  number of an account, it is left out.
- No alert was live while this was written: the alert parsing follows the `peco` library and a
  reconstructed sample (`test/fixtures/kubra-peco-alert.json`), not a recorded answer.
- The other Exelon utilities (ComEd, BGE, Pepco, Delmarva, Atlantic City Electric) also use Kubra,
  but their map ids are not public in a stable place; they are not supported yet.

## Development

```bash
npm ci
npm run format:check
npm run lint
npm test
npx -y github:GladysAssistant/integration-store --skip-image-check .
```

The tests run against the SDK's fake Gladys and real answers of the PECO map recorded on
2026-12-03 (`test/fixtures/`, the report trimmed to two municipalities per county), never the
network. See [`CLAUDE.md`](CLAUDE.md) for the project rules. Versions, images and releases belong
to the Release workflow (Actions → Release).

## Credits

- The map ids and URLs come from [`peco`](https://github.com/IceBotYT/peco-outage-counter) by
  IceBotYT (MIT), the library of the Home Assistant
  [PECO integration](https://www.home-assistant.io/integrations/peco/) (Apache 2.0).
- Cover: the PECO logo from
  [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:PECO_logo.png) (public domain there,
  trademark of PECO).
- The architecture, the conformity and language tests follow
  [gladys-us-grid](https://github.com/guim31/gladys-us-grid) and
  [gladys-wled](https://github.com/guim31/gladys-wled).

## Disclaimer

This project is not affiliated with, endorsed or sponsored by PECO, Exelon or Kubra. The PECO name
and logo on the cover belong to PECO Energy Company, an Exelon company.

## License

Apache-2.0
