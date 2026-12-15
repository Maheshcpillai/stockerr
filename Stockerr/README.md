# Folio

A mobile-first Indian portfolio dashboard built with React, TypeScript, Tailwind CSS, Lucide icons and Recharts. Designed for 360–430px screens with a compact centered layout on desktop.

## Run

```sh
npm install
npm run dev
```

Open the local URL printed by Vite.

```sh
npm test
npm run build
```

## Explore

- Choose 1D, 1W, 1M, 6M, 1Y or ALL and tap/drag the chart to update the portfolio readout. A focused chart also supports arrow keys, Home, End and Escape. Select **Latest** to reset.
- Sort holdings by day change, total return or current value, in either direction.
- Filter stocks or mutual funds and tap an investment for a bottom-sheet breakdown.
- Use bottom navigation for Overview, Holdings and allocation Insights.
- Sheets use native modal dialogs with focus containment, Escape dismissal and focus restoration.

All holdings, prices and historical trends are **illustrative mock data**, with a fixed 14 December 2026 snapshot. They are not live quotes or investment advice. The day's percentage is calculated against the previous closing value. Mutual fund changes represent illustrative latest-NAV movement. Returns exclude fees and taxes; portfolio history does not model deposits or withdrawals.

## Structure

- `src/data/portfolio.ts`: typed holdings, calculations, sorting and deterministic history.
- `src/lib/format.ts`: Indian currency, signed returns and IST date formatting.
- `src/components/`: summary, interactive chart, holdings, detail and reusable dialog components.
- `src/App.tsx`: navigation and state orchestration.
- `src/styles.css`: Tailwind import and visual/component styling.
