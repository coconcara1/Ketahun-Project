# Project Roadmap

## Project identity

This repository branch should focus on the **public online 2D river platform**, not the heavy offline computation workflow.

Your two-track strategy is strong:

- **Offline expert modeling track**: HEC-HMS, HEC-RAS, MATLAB, Python, Qual2Kw
- **Online public platform track**: web map, spatial database, collaboration, portfolio, public communication

That separation is healthy because it avoids turning the public app into a slow, hard-to-maintain scientific computing system.

## Core product goal

Build a public web application that explains and organizes river-related spatial intelligence for Indonesia, starting from the Ketahun River watershed.

## What this public app should do

- show watershed polygons and river-related points
- link spatial objects to practical metadata
- provide public visibility and collaboration value
- remain simple enough for free-tier infrastructure

## What this app should not do at first

- real-time flood simulation
- heavy raster processing inside the web server
- large numerical model execution on Render free tier
- advanced nationwide computation before the data schema is stable

## Recommended architecture

### 1. Frontend

- public map view
- watershed detail page
- legend and layer toggles
- basin search
- station / polygon information panel

### 2. Node.js server

- serve static frontend
- expose lightweight JSON APIs
- validate request parameters
- centralize data access to Supabase

### 3. Supabase/PostGIS

Suggested core tables:

- `watersheds`
- `river_segments`
- `monitoring_stations`
- `surface_water_polygons`
- `administrative_areas`

Suggested shared fields:

- `id`
- `code`
- `name`
- `basin_name`
- `province`
- `status`
- `source`
- `updated_at`
- `geom`

## Ketahun pilot scope

For version 1, keep the spatial story narrow and clear:

- one watershed boundary for Ketahun
- a few river segments
- several sample monitoring points
- a small number of polygons relevant to surface water
- short descriptive attributes for every object

## Multiplication strategy for Indonesia

Do not expand by copying UI first. Expand by standardizing data first.

Priority order:

1. freeze one clean schema from Ketahun
2. define import templates for other watersheds
3. test multi-watershed filtering
4. add province / basin navigation
5. publish broader coverage

## Portfolio advantage

This project is powerful because it sits at the intersection of:

- environmental engineering
- hydrology
- water quality understanding
- GIS / spatial databases
- software engineering
- public digital infrastructure

That combination is rare and valuable. The app should make that story visible.
