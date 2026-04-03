import express from 'express';
import { supabase } from '../supabaseClient.js';

const router = express.Router();

const layerTables = [
  'jawa_osm_natural_a_free_1',
  'jawa_osm_natural_free_1',
  'jawa_osm_water_a_free_1',
  'jawa_osm_waterways_free_1',
  'kalimantan_osm_landuse_a_free_1',
  'kalimantan_osm_natural_a_free_1',
  'kalimantan_osm_natural_free_1',
  'kalimantan_osm_water_a_free_1',
  'kalimantan_osm_waterways_free_1',
  'maluku_osm_landuse_a_free_1',
  'maluku_osm_natural_a_free_1',
  'maluku_osm_natural_free_1',
  'maluku_osm_water_a_free_1',
  'maluku_osm_waterways_free_1',
  'nuteng_osm_natural_a_free_1',
  'nuteng_osm_natural_free_1',
  'nuteng_osm_water_a_free_1',
  'papua_osm_landuse_a_free_1',
  'papua_osm_natural_a_free_1',
  'papua_osm_natural_free_1',
  'papua_osm_water_a_free_1',
  'papua_osm_waterways_free_1',
  'sulawesi_osm_landuse_a_free_1',
  'sulawesi_osm_natural_a_free_1',
  'sulawesi_osm_natural_free_1',
  'sulawesi_osm_waterways_free_1',
  'sumatera_osm_landuse_a_free_1',
  'sumatera_osm_natural_a_free_1',
  'sumatera_osm_natural_free_1',
  'sumatera_osm_water_a_free_1',
  'sumatera_osm_waterways_free_1',
  '20260131-area-terdampak',
  'batas_das_klhk'
];

const allowedLayers = new Set(layerTables);
const bboxLoadedLayers = new Set(['batas_das_klhk']);

function getLayerViewName(layerName) {
  return `${layerName}_geojson`;
}

function parseBBox(rawBbox) {
  if (!rawBbox) {
    return null;
  }

  const parts = String(rawBbox).split(',').map((value) => Number.parseFloat(value));
  if (parts.length !== 4 || parts.some((value) => Number.isNaN(value))) {
    return null;
  }

  const [minLng, minLat, maxLng, maxLat] = parts;
  if (minLng >= maxLng || minLat >= maxLat) {
    return null;
  }

  return { minLng, minLat, maxLng, maxLat };
}

function getSimplifyToleranceMeters(zoom) {
  const numericZoom = Number.parseFloat(zoom);

  if (Number.isNaN(numericZoom)) {
    return 1500;
  }

  if (numericZoom <= 5) return 5000;
  if (numericZoom <= 6) return 3000;
  if (numericZoom <= 7) return 1800;
  if (numericZoom <= 8) return 900;
  if (numericZoom <= 10) return 350;
  return 80;
}

async function loadBboxLayer(layerName, bbox, zoom) {
  if (layerName !== 'batas_das_klhk') {
    throw new Error(`No bbox loader configured for ${layerName}`);
  }

  const { data, error } = await supabase.rpc('get_batas_das_klhk_geojson', {
    min_lng: bbox.minLng,
    min_lat: bbox.minLat,
    max_lng: bbox.maxLng,
    max_lat: bbox.maxLat,
    simplify_tolerance_m: getSimplifyToleranceMeters(zoom),
    feature_limit: 600
  });

  if (error) {
    return {
      error,
      hint: 'Run the SQL helper that creates public.get_batas_das_klhk_geojson(...) in Supabase.'
    };
  }

  return {
    data: (data || []).map((row) => row.feature).filter(Boolean)
  };
}

router.get('/', (req, res) => {
  res.json({
    layers: layerTables.map((table) => ({
      id: table,
      table,
      view: getLayerViewName(table),
      apiPath: `/api/layers/${table}`,
      loadingStrategy: bboxLoadedLayers.has(table) ? 'bbox' : 'full'
    }))
  });
});

router.get('/:layerName', async (req, res) => {
  const { layerName } = req.params;

  if (!allowedLayers.has(layerName)) {
    return res.status(404).json({
      error: `Unknown layer "${layerName}".`
    });
  }

  if (bboxLoadedLayers.has(layerName)) {
    const bbox = parseBBox(req.query.bbox);

    if (!bbox) {
      return res.status(400).json({
        error: `Layer "${layerName}" requires bbox loading.`,
        hint: 'Pass ?bbox=minLng,minLat,maxLng,maxLat&zoom=currentZoom'
      });
    }

    const result = await loadBboxLayer(layerName, bbox, req.query.zoom);
    if (result.error) {
      return res.status(500).json({
        error: `Failed to load bounded GeoJSON for "${layerName}".`,
        details: result.error.message,
        hint: result.hint
      });
    }

    return res.json({
      type: 'FeatureCollection',
      name: layerName,
      bbox: [bbox.minLng, bbox.minLat, bbox.maxLng, bbox.maxLat],
      features: result.data
    });
  }

  const viewName = getLayerViewName(layerName);
  const { data, error } = await supabase.from(viewName).select('feature');

  if (error) {
    return res.status(500).json({
      error: `Failed to load GeoJSON for "${layerName}".`,
      details: error.message,
      hint: `Make sure the view public.${viewName} exists in Supabase.`
    });
  }

  res.json({
    type: 'FeatureCollection',
    name: layerName,
    features: (data || []).map((row) => row.feature).filter(Boolean)
  });
});

export { bboxLoadedLayers, layerTables };
export default router;
