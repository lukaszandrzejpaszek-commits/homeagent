# Homeagent

A static property comparison interface for GitHub Pages. Settings and imported listings are stored in the browser on the current device. Select **Search & rank** to apply the current criteria.

## Important limitations

This version does **not** search live property websites or automatically retrieve noise, school, flood, or transit data. It requires a JSON file from sources you are permitted to use. It does not provide DinGeo data or calculate public-transport journeys. Boligsiden and DinGeo require written permission for automated collection. Do not scrape them without it.

Noise, flood and school data are displayed exactly as supplied; no independent verification is performed. Confirm sources, dates and methodology before relying on them. Scores are heuristic comparisons, not advice or safety assessments.

## Use

1. Publish the repository with GitHub Pages (Settings → Pages → deploy from the `main` branch, root folder).
2. Open the published site and choose an authorized JSON file.
3. Enter criteria, destination and ranking weights, then select **Search & rank**.

Settings automatically become the defaults for subsequent visits in the same browser. Reset settings restores the original defaults. Clearing browser data also removes settings and listings.

Filtering excludes listings missing a field required by an active filter. Route limits require a destination. Routes are matched by destination text, ignoring case and surrounding whitespace; the first matching route is used. Import only routes for the desired day and departure time and check the displayed departure. Missing or unmatched routes are never estimated. Source data may become outdated; re-import updated data as needed.

The score is a weighted average over available fields; it is **not** a probability or a comparison against market value. Its coverage percentage shows how much of the selected weight has data. Consequently, scores based on different amounts of data should not be compared without reviewing coverage. Lower price, noise, school distance, flood risk, travel time, changes and walking improve the score; larger homes, more rooms and better energy labels improve it. Factors with weight zero are ignored.

## JSON format

Provide either an array or `{ "listings": [...] }`. Each item requires an `address` and a `type` (`house`, `townhouse`, or `apartment`). All numeric fields are non-negative JSON numbers; optional fields may be omitted or set to `null`.

```json
{
  "listings": [{
    "address": "Example address",
    "location": "Example municipality",
    "type": "townhouse",
    "url": "https://example.com/listing",
    "source": "Licensed provider",
    "price": 3500000,
    "area": 110,
    "rooms": 4,
    "energy": "B",
    "noiseDb": 52,
    "schoolDistanceKm": 0.8,
    "floodRisk": "low",
    "areaDataSource": "Source and date for area data",
    "routes": [{
      "destination": "Example destination",
      "departure": "2026-01-05 08:00 Europe/Copenhagen",
      "travelMinutes": 42,
      "transfers": 1,
      "walkingMeters": 650
    }]
  }]
}
```

Energy ratings are `A2020`, `A2015`, `A2010`, `A`, `B`, `C`, `D`, `E`, `F`, or `G`. Flood risk is `low`, `medium`, or `high`. The chosen categories and school-distance methodology must be consistent across the imported dataset.

## Development

Run `npm test` with Node.js. Serve the repository with any static web server; JavaScript modules may not load from `file:` URLs.
