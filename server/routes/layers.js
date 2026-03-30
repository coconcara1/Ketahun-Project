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
  'sumatera_osm_waterways_free_1'
];

const allowedLayers = new Set(layerTables);

function getLayerViewName(layerName) {
  return `${layerName}_geojson`;
}

router.get('/', (req, res) => {
  res.json({
    layers: layerTables.map((table) => ({
      id: table,
      table,
      view: getLayerViewName(table),
      apiPath: `/api/layers/${table}`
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

export { layerTables };
export default router;
