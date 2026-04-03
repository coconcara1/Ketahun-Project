import express from 'express';
import { supabase } from '../supabaseClient.js';

const router = express.Router();

function normalizeCandidates(rows = []) {
  return rows
    .map((row) => ({
      namaDas: row.nama_das || row.namadas || row.namaDas || 'Unnamed DAS',
      wilKerja: row.wil_kerja || row.wilKerja || '-',
      feature: row.feature,
      properties: row.feature?.properties || {}
    }))
    .filter((row) => row.feature);
}

router.get('/search', async (req, res) => {
  const query = String(req.query.q || '').trim();
  const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 8, 1), 20);

  if (query.length < 2) {
    return res.json({ candidates: [] });
  }

  const { data, error } = await supabase.rpc('search_batas_das_klhk', {
    search_text: query,
    feature_limit: limit
  });

  if (error) {
    return res.status(500).json({
      error: 'Failed to search DAS candidates.',
      details: error.message,
      hint: 'Run the catchment helper functions in docs/supabase-layer-setup.sql.'
    });
  }

  res.json({ query, candidates: normalizeCandidates(data) });
});

router.post('/query', async (req, res) => {
  const { mode, point, geometry, limit } = req.body || {};
  const featureLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 10, 1), 30);

  if (mode === 'point') {
    if (!point || Number.isNaN(Number(point.lat)) || Number.isNaN(Number(point.lng))) {
      return res.status(400).json({ error: 'Point query requires { point: { lat, lng } }.' });
    }

    const { data, error } = await supabase.rpc('find_batas_das_klhk_by_point', {
      input_lng: Number(point.lng),
      input_lat: Number(point.lat),
      feature_limit: featureLimit
    });

    if (error) {
      return res.status(500).json({
        error: 'Failed to find DAS by point.',
        details: error.message,
        hint: 'Run the catchment helper functions in docs/supabase-layer-setup.sql.'
      });
    }

    return res.json({ mode, candidates: normalizeCandidates(data) });
  }

  if (mode === 'geometry') {
    if (!geometry) {
      return res.status(400).json({ error: 'Geometry query requires a GeoJSON geometry payload.' });
    }

    const { data, error } = await supabase.rpc('find_batas_das_klhk_by_geometry', {
      selection_geometry: geometry,
      feature_limit: featureLimit
    });

    if (error) {
      return res.status(500).json({
        error: 'Failed to find DAS by geometry.',
        details: error.message,
        hint: 'Run the catchment helper functions in docs/supabase-layer-setup.sql.'
      });
    }

    return res.json({ mode, candidates: normalizeCandidates(data) });
  }

  return res.status(400).json({ error: 'Unsupported query mode. Use "point" or "geometry".' });
});

router.post('/hydrology', async (req, res) => {
  const { catchmentGeometry } = req.body || {};

  if (!catchmentGeometry) {
    return res.status(400).json({ error: 'Hydrology query requires catchmentGeometry.' });
  }

  const { data, error } = await supabase.rpc('get_hydrology_for_catchment', {
    catchment_geometry: catchmentGeometry,
    simplify_tolerance_m: 25,
    per_table_limit: 1200
  });

  if (error) {
    return res.status(500).json({
      error: 'Failed to load hydrology for the selected DAS.',
      details: error.message,
      hint: 'Run the catchment helper functions in docs/supabase-layer-setup.sql.'
    });
  }

  const grouped = { water: [], waterways: [] };

  (data || []).forEach((row) => {
    if (!row?.feature) {
      return;
    }

    const target = row.layer_name === 'waterways' ? 'waterways' : 'water';
    grouped[target].push(row.feature);
  });

  res.json({
    water: {
      type: 'FeatureCollection',
      name: 'selected-das-water',
      features: grouped.water
    },
    waterways: {
      type: 'FeatureCollection',
      name: 'selected-das-waterways',
      features: grouped.waterways
    }
  });
});

export default router;

