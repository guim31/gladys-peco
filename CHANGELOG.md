# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-03

### Added

- PECO Outage Counter: the customers without power at PECO (southeastern Pennsylvania), from the
  public PECO outage map, no account needed.
- A device for the whole of PECO (customers out, customers served, share out, outages in progress,
  alert on the map and its title) and one per county followed (Bucks, Chester, Delaware,
  Montgomery, Philadelphia, York).
- Scene triggers: customers out above a threshold in a county or for the whole of PECO, and a new
  alert on the outage map.
- A "PECO outages" dashboard widget and a "Test the PECO outage map" action.
- English, French, German and Spanish.

[Unreleased]: https://github.com/guim31/gladys-peco/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-peco/releases/tag/v1.0.0
