# Homeagent

A static property comparison interface for GitHub Pages. Search live listings from [Grundviden](https://grundviden.dk/api), or import a JSON dataset. Settings and imported listings are stored in the browser on the current device.

## Important limitations

Live search uses Grundviden's public API, which provides the first page of results per area without a key: typically up to 20 listings out of a potentially much larger result set. It may not contain the best or all matching homes. Overlapping results are deduplicated when the provider supplies an ID or URL; the reported provider totals can include overlap. Address coordinates are looked up gradually after search. Requests are spaced out and subject to Grundviden's rate limits, so searches across many areas take longer and use more of the daily allowance. The browser sends the locations and search criteria to Grundviden. The response is attributed to Grundviden and listing links point to the original estate agent.

The public listing response does not provide a photo URL, so results have none. Noise, school, sea-flood and district-heating information is added from other sources (see below). Public-transport journeys need your own Google Maps key. The app does not fetch DinGeo data; each result links to that address's own DinGeo page, built from the address and not checked in advance. Boligsiden and DinGeo require written permission for automated collection; do not scrape them without it.

The **Boligsiden — search links** source adds one link per location that opens Boligsiden's own search with the property types, maximum price, minimum size and minimum rooms (rounded up). No Boligsiden listings are fetched, shown or ranked in the app, and the energy rating and result limit are not applied there. Roskilde, Greve and Gentofte open the municipality, Valby and Søborg the postcode; other names are assumed to be Boligsiden city pages, so enter a postcode if a link finds nothing.

Noise, flood and school data are not independently verified. Confirm them before relying on them. Scores are heuristic comparisons, not advice or safety assessments.

## Use

1. Publish the repository with GitHub Pages (Settings → Pages → deploy from the `main` branch, root folder).
2. Open the gear, set criteria and destination, then select **Search**.
3. Use the source checkboxes to search live listings, an imported authorized JSON dataset, or both. Imports automatically enable the imported source. When both are enabled, results from different sources are not deduplicated against each other.

Settings automatically become the defaults for subsequent visits in the same browser. Reset settings restores the original defaults. Clearing browser data also removes settings and listings.

To save the daily allowance, the browser also keeps each address's noise, school, flood and district-heating results and coordinates for 30 days, and Grundviden listing searches for 12 hours. The status line says when listings come from a saved copy. If Grundviden refuses a request or cannot be reached, an older saved copy is used when there is one. **Clear saved lookups** in settings forces everything to be fetched again. Google travel times are never saved, because Google's terms do not allow it.

Filtering excludes listings missing a field required by an active filter. Select quick-location checkboxes and/or enter cities, neighborhoods, municipalities or four-digit postcodes separated by commas. Both are searched together; leave both empty to search all Denmark. `Gentoft` and `Gentofte` refer to the same quick location. The status shows the provider area used for each name, including any unambiguous correction of a missing final letter. Check these resolutions: city and municipality boundaries can differ. The default destination is Nordea Bank Headquarters, latitude 55.6555803 and longitude 12.5907872; change the name and coordinates together in settings. Distance is a straight-line estimate using listing coordinates, **not** road or transit distance. Each result links to Google Maps public-transport directions; manually set the shown next Monday and 07:10 departure there.

By default, the result limit is on and selects up to 10 highest-scoring matches per searched location and source. Change the number or turn the limit off in settings. Live listings are selected before their coordinate lookups, so their initial scores do not include distance. A listing in overlapping locations counts toward each location's limit and is shown once per source. Imported JSON is treated as one source. With no location selected, all Denmark is one group per source. Turning the limit off does not bypass Grundviden's first-page restriction.

Imported routes match the configured destination name, ignoring case and surrounding whitespace, and must have a departure at **07:10 next Monday** in Copenhagen local time. "Next Monday" is strictly in the future, including when searching on a Monday. The date must appear at the start of the departure in `YYYY-MM-DD` form. If multiple routes match, the first is used. The app does not convert imported departure time zones. Missing or unmatched routes and walking time are shown as unknown, never estimated. Source data may become outdated; re-import updated data as needed.

## Google Maps travel times

Paste a Google Maps API key under **Travel times** in settings. Each shown home then gets its journey time, number of changes, walking time and distance, route distance and line names (marked as bus, train, metro, tram or ferry) from the [Routes API](https://developers.google.com/maps/documentation/routes/transit-route), departing next Monday at 07:10. These values count toward the score and replace an imported route for the same home.

A [Maps Demo Key](https://developers.google.com/maps/billing-and-pricing/demo-key-setup) is free, needs a personal Google account and no billing, and allows 100 requests a day; it is meant for testing. A standard key needs the Routes API and billing enabled; restrict it to that API and to your site's address. Every search makes one request per shown home, so keep the result limit on. Routes are not saved.

The key stays in this browser's storage and is never part of the repository. Home addresses and the destination coordinates are sent to Google. Use of this feature is subject to the [Google Maps terms](https://cloud.google.com/maps-platform/terms) and [Google's privacy policy](https://policies.google.com/privacy).

## Noise, schools, flood risk and district heating

After coordinates are found, each shown home is checked against these sources. They need no key. A failed service is named in the status line and its values stay unknown. Values already in an imported listing are kept.

- **Noise:** Miljøstyrelsen's 2022 road and rail noise maps (Lden, 1.5 m height). The app reads the map colour within 15 m of the address and shows the loudest band from the maps' legends: from 53–58 dB to over 73 dB for roads, and 54–59 dB to over 74 dB for rail. "Under 53 dB" means no noise colour was found, which can also mean the spot was not mapped; the maps do not cover every road, and airport noise is not included. For the score, such homes count as 52 dB.
- **School:** the 0.–9. class district from GeoDanmark's school district data, the district school's 9th-class grade average, and the straight-line distance to the school. Scores come from [schools.json](schools.json), a snapshot of Ministry of Children and Education figures taken from Grundviden for Copenhagen and 20 surrounding municipalities. Elsewhere only the district name is shown. Refresh it with `node scripts/update-schools.mjs`. A grade average reflects pupil background as well as teaching. Hovering over (or tabbing to) the School box shows the grade against the national average, the lift compared with what pupil backgrounds predict, well-being and pupil numbers, where published. On a touch screen, tap the box to open the school page instead.
- **Sea flood risk:** the lowest water level, in 10 cm steps up to 290 cm above normal, at which the government's sea-level layers put water within 15 m of the address. The app calls 200 cm or less **high**, above that **medium**, and no water at 290 cm **low**. These thresholds are the app's own. Cloudburst, stream and groundwater flooding are **not** included. Miljøstyrelsen's viewer for these sea-level layers says they are no longer updated; its [KAMP tool](https://www.klimatilpasning.dk/vaerktoejer/kamp/) is the current alternative.
- **District heating:** "Yes" or "No" is the heating source registered in BBR, found with Grundviden's filters; unmatched homes stay unknown. "Area served" or "area planned" means the address is in a district-heating supply area, not that the home is connected. These checks add up to four Grundviden requests per location, which counts toward its daily allowance; turn off **District heating lookups** in settings to skip them. Results already saved for an address are still shown. They apply to live listings only.

The distance from the address point to a mapped colour or water is approximate. Open the source maps before making a decision.

The **Energy**, **District heating**, **Noise**, **School** and **Sea flood risk** boxes link to where the value can be checked: Grundviden's address page (energy), its district-heating map, Miljøstyrelsen's noise map centred on the home, Grundviden's school page (ministry figures), and Miljøstyrelsen's sea-level map at the level that reaches the home (290 cm if none does). The sea-level map asks you to accept a notice first. The noise and sea-level links need coordinates, and address-based links are not checked in advance.

### Other open sources (not connected)

| Information | Service | Access |
| --- | --- | --- |
| Soil contamination (V1/V2) | `https://jord.miljoeportal.dk/geo/wfs` | No key |
| Geology and boreholes | `https://data.geus.dk/geusmap/ows/25832.jsp` | No key |
| Cloudburst, groundwater, elevation | Dataforsyningen / Datafordeler | Account and token or API key |
| Building data, sales prices | Datafordeler | API key or OAuth |

DAWA [closed on 1 October 2026](https://www.klimadatastyrelsen.dk/om-klimadatastyrelsen/nyheder/nyhedsarkiv/2026/jul/dawa-lukker-d-1-oktober-2026), and the old Datafordeler services [end on 15 January 2027](https://www.klimadatastyrelsen.dk/om-klimadatastyrelsen/nyheder/nyhedsarkiv/2026/jun/paralleldrift-paa-datafordeleren-ophoerer-den-15-januar-2027); do not build on either.

## Scoring

The score is a fixed-weight average over available fields; it is **not** a probability or a comparison against market value. Its coverage percentage shows how much of the weight has data. Consequently, scores based on different amounts of data should not be compared without reviewing coverage. Lower price, noise, school distance, flood risk, distance, travel time, changes and walking time improve the score; larger homes, more rooms, better energy labels and a higher school grade average improve it.

Energy badge colours follow the [Danish Energy Agency's label scale](https://ens.dk/analyser-og-statistik/det-viser-energimaerket); an unspecified `A` uses the A2010 colour. An unknown rating is not coloured.

## JSON format

Provide either an array or `{ "listings": [...] }`. Each item requires an `address` and a `type` (`house`, `townhouse`, or `apartment`). All numeric fields are non-negative JSON numbers; optional fields may be omitted or set to `null`.

```json
{
  "listings": [{
    "address": "Example address",
    "location": "Example municipality",
    "type": "townhouse",
    "url": "https://example.com/listing",
    "imageUrl": "https://example.com/photo.jpg",
    "source": "Licensed provider",
    "price": 3500000,
    "area": 110,
    "rooms": 4,
    "energy": "B",
    "districtHeating": true,
    "noiseDb": 52,
    "schoolDistanceKm": 0.8,
    "schoolName": "Example school",
    "schoolGrade": 7.4,
    "floodRisk": "low",
    "areaDataSource": "Source and date for area data",
    "latitude": 55.66,
    "longitude": 12.59,
    "routes": [{
      "destination": "Nordea Bank Headquarters",
      "departure": "2026-01-05 07:10 Europe/Copenhagen",
      "travelMinutes": 42,
      "transfers": 1,
      "walkingMinutes": 10
    }]
  }]
}
```

Energy ratings are `A2020`, `A2015`, `A2010`, `A`, `B`, `C`, `D`, `E`, `F`, or `G`. `districtHeating` is `true`, `false`, or unknown (`null`/omitted). Flood risk is `low`, `medium`, or `high`. Provide latitude and longitude together in decimal degrees. The chosen flood categories and school-distance methodology must be consistent across the imported dataset. The browser requests `imageUrl` directly from its host.

## Development

Run `npm test` with Node.js. Serve the repository with any static web server; JavaScript modules may not load from `file:` URLs.
