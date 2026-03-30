# Ketahun River Platform

This app is the public, national-scale web platform for your river and watershed portfolio.

It is intentionally different from the offline modeling workflow:

- `01 HEC-RAS Project` and `02 Qual2KW Project` stay focused on deep hydrology and water quality modeling.
- `mainFrontSite` is the public-facing web application that turns spatial river information into an accessible collaboration and portfolio product.

## Vision

Start with one watershed, the **Ketahun River**, then expand gradually into a reusable Indonesia-scale platform.

The public app should:

- visualize watershed-related spatial data in 2D
- expose river objects such as polygons, monitoring points, and administrative overlays
- support simple public access and portfolio storytelling
- stay lightweight enough for free-tier deployment on Render and Supabase

## Suggested product phases

1. **Ketahun pilot**
   - publish watershed boundary
   - show river segments, stations, and key polygons
   - add short metadata and status tags

2. **Bengkulu / nearby basins expansion**
   - prove the schema works across multiple watersheds
   - improve filtering and search

3. **Indonesia platform**
   - add basin index and national navigation
   - standardize data ingestion rules
   - prepare collaboration with higher-computation models later

## Stack

- Node.js + Express
- vanilla frontend with a map-ready interface
- Supabase PostgreSQL / PostGIS as the spatial backend
- Render free tier for deployment

## Local run

1. Copy `.env.example` to `.env`
2. Fill in your Supabase values
3. Install packages:

```bash
npm install
```

4. Start the app:

```bash
npm run dev
```

Then open `http://localhost:3000`.

## Initial API endpoints

- `GET /api/health`
- `GET /api/watersheds`
- `GET /api/river-segments`
- `GET /api/stations`

If Supabase is not configured yet, the server falls back to local sample data so you can keep building the UI first.
