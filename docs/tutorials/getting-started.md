---
title: Getting Started With the Catchment Workspace
summary: A simple walkthrough for loading a DAS, reading hydrology layers, and using the map tools.
order: 1
updated: 2026-04-03
---

# Getting Started

The Ketahun Spatial Workspace is designed around one main object: the **catchment area**. Start by searching a DAS by `nama_das` or `wil_kerja`, then choose the most relevant candidate from the list.

## Basic Workflow

- Open the search bar from the toolbar.
- Type part of a DAS name or work-area name.
- Choose one candidate from the results.
- Review the highlighted catchment boundary.
- Inspect water area and waterway features loaded for that DAS.

## Useful Tools

### Identify

Use **Identify** when you want to click a visible feature and read its attributes in the Info panel.

### Find DAS by Point

Use **Find DAS by Point** to click a location and ask the system which catchment contains that point.

### Find DAS by Area

Use **Find DAS by Area** when you want to sketch an area and retrieve intersecting catchment candidates.

### Measure Tools

Use the measurement tools for quick distance or area checks. Every vertex can be adjusted after drawing, so you can refine the geometry without restarting.

## Current Notes

- `batas_das_klhk` is the main reference layer for catchment selection.
- Heavy layers are best loaded after a DAS has been selected.
- Complementary layers should stay lightweight so the map remains responsive.

## Next Direction

This tutorial page is Markdown-based, so it can grow into a lightweight project blog, field manual, or training portal without changing the map application itself.
