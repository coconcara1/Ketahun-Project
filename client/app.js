const API_BASE = '';
const INDONESIA_VIEW = [-2.5, 118.0];
const INDONESIA_ZOOM = 5;
const EARTH_RADIUS_METERS = 6378137;

const TOOL_LABELS = {
  pan: 'Pan',
  identify: 'Identify',
  'add-point': 'Add Point',
  'draw-line': 'Draw Line',
  'draw-area': 'Draw Area',
  'measure-line': 'Measure Line',
  'measure-area': 'Measure Area'
};

const map = L.map('map', {
  zoomControl: true,
  doubleClickZoom: false
}).setView(INDONESIA_VIEW, INDONESIA_ZOOM);

const baseLayers = {
  'OpenStreetMap': L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  }),
  'Topographic': L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
    maxZoom: 17,
    attribution: 'Map data: &copy; OpenStreetMap contributors, SRTM | Map style: &copy; OpenTopoMap (CC-BY-SA)'
  }),
  'Satellite (Esri)': L.layerGroup([
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19,
      attribution: 'Tiles &copy; Esri, Maxar, Earthstar Geographics, and the GIS User Community'
    }),
    L.tileLayer('https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19,
      attribution: 'Labels &copy; Esri'
    })
  ])
};

baseLayers.OpenStreetMap.addTo(map);
L.control.layers(baseLayers, {}, { position: 'topright' }).addTo(map);

const loading = document.getElementById('loading');
const toolStatusEl = document.getElementById('tool-status');
const layerListEl = document.getElementById('layer-list');
const layerStatusEl = document.getElementById('layer-status');
const identifyStatusEl = document.getElementById('identify-status');
const identifyContentEl = document.getElementById('identify-content');
const analysisSummaryEl = document.getElementById('analysis-summary');
const toolButtons = Array.from(document.querySelectorAll('[data-tool]'));
const finishToolButton = document.getElementById('finish-tool');
const cancelToolButton = document.getElementById('cancel-tool');
const reloadLocationsButton = document.getElementById('reload-locations');
const runAnalysisButton = document.getElementById('run-analysis');
const clearAnalysisButton = document.getElementById('clear-analysis');
const printMapButton = document.getElementById('print-map');

const locationLayer = L.layerGroup().addTo(map);
const sketchLayer = L.layerGroup().addTo(map);
const measurementLayer = L.layerGroup().addTo(map);
const previewLayer = L.layerGroup().addTo(map);
const activeLayers = new Map();
const layerMeta = new Map();
let locationsCache = [];
let activeTool = 'pan';
let sketchState = [];
let sketchCounter = 1;

function setLoading(isLoading) {
  loading.style.display = isLoading ? 'block' : 'none';
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function toRadians(value) {
  return (value * Math.PI) / 180;
}

function haversineDistance(a, b) {
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);
  const deltaLat = toRadians(b.lat - a.lat);
  const deltaLng = toRadians(b.lng - a.lng);

  const inner = Math.sin(deltaLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLng / 2) ** 2;

  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(inner));
}

function calculateRouteDistance(points) {
  return points.slice(1).reduce((total, point, index) => {
    return total + haversineDistance(points[index], point);
  }, 0);
}

function calculatePolygonArea(points) {
  if (points.length < 3) {
    return 0;
  }

  let area = 0;

  for (let index = 0; index < points.length; index += 1) {
    const current = points[index];
    const next = points[(index + 1) % points.length];
    area += toRadians(next.lng - current.lng) * (2 + Math.sin(toRadians(current.lat)) + Math.sin(toRadians(next.lat)));
  }

  return Math.abs(area * EARTH_RADIUS_METERS * EARTH_RADIUS_METERS / 2);
}

function formatDistance(distanceMeters) {
  if (distanceMeters >= 1000) {
    return `${(distanceMeters / 1000).toFixed(2)} km`;
  }

  return `${distanceMeters.toFixed(0)} m`;
}

function formatArea(areaSqMeters) {
  if (areaSqMeters >= 1000000) {
    return `${(areaSqMeters / 1000000).toFixed(2)} km²`;
  }

  return `${areaSqMeters.toFixed(0)} m²`;
}

function renderMetricSummary(items) {
  analysisSummaryEl.innerHTML = items.map((item) => `
    <div class="metric-item">
      <span class="metric-label">${escapeHtml(item.label)}</span>
      <span class="metric-value">${escapeHtml(item.value)}</span>
    </div>
  `).join('');
}

function extractDisplayProperties(properties = {}) {
  return Object.entries(properties)
    .filter(([key, value]) => {
      if (value === null || value === undefined || value === '') {
        return false;
      }

      const normalized = key.toLowerCase();
      return !['geom', 'geometry', 'wkb_geometry', 'feature', 'shape_leng', 'shape_area'].includes(normalized);
    })
    .slice(0, 18);
}

function showIdentifyResult(title, properties) {
  const rows = extractDisplayProperties(properties);
  identifyStatusEl.textContent = title;

  if (!rows.length) {
    identifyContentEl.innerHTML = '<div class="identify-empty">This feature has no display-ready attributes.</div>';
    return;
  }

  identifyContentEl.innerHTML = `
    <table class="identify-table">
      <tbody>
        ${rows.map(([key, value]) => `
          <tr>
            <th>${escapeHtml(key)}</th>
            <td>${escapeHtml(value)}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

function bindIdentify(layer, title, properties) {
  layer.on('click', (event) => {
    if (event?.originalEvent) {
      L.DomEvent.stopPropagation(event.originalEvent);
    }

    if (activeTool !== 'identify') {
      return;
    }

    showIdentifyResult(title, properties);
  });
}

function bringLayerToFront(layer) {
  if (!layer) {
    return;
  }

  if (typeof layer.eachLayer === 'function') {
    layer.eachLayer((child) => {
      if (typeof child.bringToFront === 'function') {
        child.bringToFront();
      }
    });
  }

  if (typeof layer.bringToFront === 'function') {
    layer.bringToFront();
  }
}

function zoomToLayer(layer) {
  if (!layer) {
    return;
  }

  const bounds = typeof layer.getBounds === 'function' ? layer.getBounds() : null;
  if (bounds && bounds.isValid()) {
    map.fitBounds(bounds, { padding: [24, 24] });
  }
}

function updateCursor() {
  const cursor = activeTool === 'pan' ? '' : 'crosshair';
  map.getContainer().style.cursor = cursor;
}

function updateToolButtons() {
  toolButtons.forEach((button) => {
    button.classList.toggle('is-selected', button.dataset.tool === activeTool);
  });
}

function updateToolStatus(extraText = '') {
  const label = TOOL_LABELS[activeTool] || activeTool;
  toolStatusEl.textContent = extraText || `Active tool: ${label}`;
}

function clearPreview() {
  previewLayer.clearLayers();
  sketchState = [];
}

function updateSketchPreview() {
  previewLayer.clearLayers();

  if (!sketchState.length) {
    return;
  }

  sketchState.forEach((latlng) => {
    L.circleMarker(latlng, {
      radius: 5,
      color: '#f8fafc',
      weight: 1.5,
      fillColor: '#0ea5e9',
      fillOpacity: 1
    }).addTo(previewLayer);
  });

  if (['draw-line', 'measure-line'].includes(activeTool) && sketchState.length >= 2) {
    L.polyline(sketchState, {
      color: '#8b5cf6',
      weight: 3,
      dashArray: '8 8'
    }).addTo(previewLayer);
  }

  if (['draw-area', 'measure-area'].includes(activeTool)) {
    if (sketchState.length >= 3) {
      L.polygon(sketchState, {
        color: '#f59e0b',
        weight: 2,
        fillColor: '#fbbf24',
        fillOpacity: 0.15
      }).addTo(previewLayer);
    } else if (sketchState.length >= 2) {
      L.polyline(sketchState, {
        color: '#f59e0b',
        weight: 2,
        dashArray: '6 6'
      }).addTo(previewLayer);
    }
  }
}

function updateMeasurementPreview() {
  if (!['measure-line', 'measure-area'].includes(activeTool) || !sketchState.length) {
    return;
  }

  if (activeTool === 'measure-line') {
    const points = sketchState.map((latlng) => ({ lat: latlng.lat, lng: latlng.lng }));
    const distance = points.length >= 2 ? calculateRouteDistance(points) : 0;

    renderMetricSummary([
      { label: 'Tool', value: 'Measure Line' },
      { label: 'Vertices', value: `${points.length}` },
      { label: 'Current Length', value: points.length >= 2 ? formatDistance(distance) : 'Add 2+ points' }
    ]);
  }

  if (activeTool === 'measure-area') {
    const points = sketchState.map((latlng) => ({ lat: latlng.lat, lng: latlng.lng }));
    const distance = points.length >= 2 ? calculateRouteDistance(points) : 0;
    const area = points.length >= 3 ? calculatePolygonArea(points) : 0;

    renderMetricSummary([
      { label: 'Tool', value: 'Measure Area' },
      { label: 'Vertices', value: `${points.length}` },
      { label: 'Perimeter', value: points.length >= 2 ? formatDistance(distance) : 'Add 2+ points' },
      { label: 'Area', value: points.length >= 3 ? formatArea(area) : 'Add 3+ points' }
    ]);
  }
}

function setActiveTool(toolName) {
  activeTool = toolName;
  clearPreview();
  updateToolButtons();
  updateCursor();
  updateToolStatus();

  if (toolName === 'identify') {
    identifyStatusEl.textContent = 'Identify mode active. Click a feature to inspect its attributes.';
  }

  if (toolName === 'pan') {
    renderMetricSummary([
      { label: 'Status', value: 'Pan mode active. Choose another tool to sketch, measure, or identify.' }
    ]);
  }
}

function createSketchProperties(typeLabel, latLngs) {
  const points = latLngs.map((latlng) => ({ lat: latlng.lat, lng: latlng.lng }));
  const properties = {
    tool: typeLabel,
    vertices: latLngs.length,
    created_at: new Date().toISOString()
  };

  if (latLngs.length >= 2) {
    properties.length = formatDistance(calculateRouteDistance(points));
  }

  if (latLngs.length >= 3) {
    properties.area = formatArea(calculatePolygonArea(points));
  }

  return properties;
}

function addSketchFeature(type, latLngs) {
  const featureName = `${type} ${sketchCounter}`;
  const properties = createSketchProperties(type, latLngs);
  let featureLayer;

  if (type === 'Line') {
    featureLayer = L.polyline(latLngs, {
      color: '#8b5cf6',
      weight: 3,
      opacity: 0.92
    });
  } else {
    featureLayer = L.polygon(latLngs, {
      color: '#f59e0b',
      weight: 2,
      opacity: 0.95,
      fillColor: '#fbbf24',
      fillOpacity: 0.16
    });
  }

  featureLayer.bindPopup(`<b>${featureName}</b>`).addTo(sketchLayer);
  bindIdentify(featureLayer, `Sketch: ${featureName}`, properties);
  sketchCounter += 1;
  zoomToLayer(featureLayer);
}

function addMeasurementFeature(type, latLngs) {
  const properties = createSketchProperties(type, latLngs);
  let featureLayer;

  if (type === 'Measure Line') {
    featureLayer = L.polyline(latLngs, {
      color: '#ec4899',
      weight: 3,
      dashArray: '10 6',
      opacity: 0.95
    });
  } else {
    featureLayer = L.polygon(latLngs, {
      color: '#14b8a6',
      weight: 2,
      opacity: 0.95,
      fillColor: '#2dd4bf',
      fillOpacity: 0.12
    });
  }

  featureLayer.bindPopup(`<b>${type}</b>`).addTo(measurementLayer);
  bindIdentify(featureLayer, type, properties);
  zoomToLayer(featureLayer);

  const summaryItems = [
    { label: 'Tool', value: type },
    { label: 'Vertices', value: `${latLngs.length}` }
  ];

  if (properties.length) {
    summaryItems.push({ label: type === 'Measure Area' ? 'Perimeter' : 'Length', value: properties.length });
  }

  if (properties.area) {
    summaryItems.push({ label: 'Area', value: properties.area });
  }

  renderMetricSummary(summaryItems);
}

function finishActiveTool() {
  if (!['draw-line', 'draw-area', 'measure-line', 'measure-area'].includes(activeTool)) {
    updateToolStatus(`Active tool: ${TOOL_LABELS[activeTool]} | Nothing to finish`);
    return;
  }

  if (['draw-line', 'measure-line'].includes(activeTool) && sketchState.length < 2) {
    updateToolStatus(`Active tool: ${TOOL_LABELS[activeTool]} | Need at least 2 points`);
    return;
  }

  if (['draw-area', 'measure-area'].includes(activeTool) && sketchState.length < 3) {
    updateToolStatus(`Active tool: ${TOOL_LABELS[activeTool]} | Need at least 3 points`);
    return;
  }

  const latLngs = [...sketchState];

  if (activeTool === 'draw-line') {
    addSketchFeature('Line', latLngs);
  }

  if (activeTool === 'draw-area') {
    addSketchFeature('Area', latLngs);
  }

  if (activeTool === 'measure-line') {
    addMeasurementFeature('Measure Line', latLngs);
  }

  if (activeTool === 'measure-area') {
    addMeasurementFeature('Measure Area', latLngs);
  }

  clearPreview();
  updateToolStatus(`Active tool: ${TOOL_LABELS[activeTool]} | Sketch finished`);
}

function cancelActiveTool() {
  clearPreview();
  updateToolStatus(`Active tool: ${TOOL_LABELS[activeTool]} | Sketch cleared`);
}

async function savePointLocation(latlng) {
  const name = prompt('Location name?');
  if (!name) {
    return;
  }

  try {
    setLoading(true);
    const response = await fetch(`${API_BASE}/api/locations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name,
        lat: latlng.lat,
        lng: latlng.lng
      })
    });

    if (!response.ok) {
      throw new Error(`Failed to save location (${response.status})`);
    }

    await loadLocations();
    renderMetricSummary([
      { label: 'Point Saved', value: name },
      { label: 'Latitude', value: `${latlng.lat.toFixed(6)}` },
      { label: 'Longitude', value: `${latlng.lng.toFixed(6)}` }
    ]);
  } catch (error) {
    console.error(error);
    alert('Could not save the clicked location.');
  } finally {
    setLoading(false);
  }
}

function handleSketchToolClick(latlng) {
  sketchState.push(latlng);
  updateSketchPreview();
  updateMeasurementPreview();
  updateToolStatus(`Active tool: ${TOOL_LABELS[activeTool]} | Vertices: ${sketchState.length}`);
}

function getLayerStyle(layerName) {
  const normalized = layerName.toLowerCase();

  if (normalized.includes('waterways')) {
    return {
      color: '#2563eb',
      weight: 2.2,
      opacity: 0.95
    };
  }

  if (normalized.includes('water')) {
    return {
      color: '#38bdf8',
      weight: 1.4,
      opacity: 0.95,
      fillColor: '#7dd3fc',
      fillOpacity: 0.35
    };
  }

  if (normalized.includes('natural')) {
    return {
      color: '#16a34a',
      weight: 1.2,
      opacity: 0.9,
      fillColor: '#86efac',
      fillOpacity: 0.24
    };
  }

  if (normalized.includes('landuse')) {
    return {
      color: '#f59e0b',
      weight: 1.2,
      opacity: 0.85,
      fillColor: '#fcd34d',
      fillOpacity: 0.18
    };
  }

  return {
    color: '#0ea5e9',
    weight: 2,
    opacity: 0.95,
    fillColor: '#38bdf8',
    fillOpacity: 0.22
  };
}

async function loadLocations() {
  setLoading(true);
  reloadLocationsButton.disabled = true;

  try {
    const res = await fetch(`${API_BASE}/api/locations`);
    if (!res.ok) {
      throw new Error(`Failed to load locations (${res.status})`);
    }

    locationsCache = await res.json();
    locationLayer.clearLayers();

    locationsCache.forEach((loc, index) => {
      const marker = L.marker([loc.lat, loc.lng])
        .bindPopup(`<b>${escapeHtml(loc.name)}</b><br>Point ${index + 1}`)
        .addTo(locationLayer);

      bindIdentify(marker, `Location: ${loc.name}`, {
        name: loc.name,
        latitude: loc.lat,
        longitude: loc.lng,
        order: index + 1
      });
    });
  } catch (error) {
    console.error(error);
    alert('Could not load locations. Check the server and try again.');
  } finally {
    reloadLocationsButton.disabled = false;
    setLoading(false);
  }
}

function runLocationAnalysis() {
  measurementLayer.clearLayers();

  if (locationsCache.length < 2) {
    renderMetricSummary([
      { label: 'Status', value: 'At least 2 location points are needed for distance and route analysis.' }
    ]);
    return;
  }

  const latLngs = locationsCache.map((loc) => L.latLng(loc.lat, loc.lng));
  const routeDistance = calculateRouteDistance(locationsCache);
  const polygonArea = calculatePolygonArea(locationsCache);

  const routeLine = L.polyline(latLngs, {
    color: '#8b5cf6',
    weight: 3,
    opacity: 0.9,
    dashArray: '8 8'
  }).addTo(measurementLayer);

  bindIdentify(routeLine, 'Location Route Analysis', {
    points_used: locationsCache.length,
    total_route: formatDistance(routeDistance),
    enclosed_area: locationsCache.length >= 3 ? formatArea(polygonArea) : 'Need 3+ points'
  });

  if (locationsCache.length >= 3) {
    const areaPolygon = L.polygon(latLngs, {
      color: '#f59e0b',
      weight: 2,
      opacity: 0.9,
      fillColor: '#fbbf24',
      fillOpacity: 0.14
    }).addTo(measurementLayer);

    bindIdentify(areaPolygon, 'Location Area Analysis', {
      points_used: locationsCache.length,
      total_route: formatDistance(routeDistance),
      enclosed_area: formatArea(polygonArea)
    });
  }

  zoomToLayer(routeLine);

  renderMetricSummary([
    { label: 'Points Used', value: `${locationsCache.length}` },
    { label: 'Total Route', value: formatDistance(routeDistance) },
    { label: 'Enclosed Area', value: locationsCache.length >= 3 ? formatArea(polygonArea) : 'Need 3+ points' },
    { label: 'Analysis Type', value: 'Straight-line route and polygon area from current location order' }
  ]);
}

function clearWorkspaceAnalysis() {
  measurementLayer.clearLayers();
  previewLayer.clearLayers();
  renderMetricSummary([
    { label: 'Status', value: 'Analysis cleared. Select a tool and interact with the map.' }
  ]);
}

async function fetchLayerList() {
  layerStatusEl.textContent = 'Loading layer list...';

  try {
    const res = await fetch(`${API_BASE}/api/layers`);
    if (!res.ok) {
      throw new Error(`Failed to load layers (${res.status})`);
    }

    const payload = await res.json();
    const layers = Array.isArray(payload.layers) ? payload.layers : [];

    layerListEl.innerHTML = '';
    layerMeta.clear();

    if (!layers.length) {
      layerStatusEl.textContent = 'No layers returned by the API.';
      layerListEl.innerHTML = '<div class="layer-empty">Add layers in Supabase and expose them through /api/layers.</div>';
      return;
    }

    layerStatusEl.textContent = `${layers.length} layer tables available.`;

    layers.forEach((layer) => {
      layerMeta.set(layer.id, layer);

      const item = document.createElement('div');
      item.className = 'layer-item';

      const checkboxId = `layer-${layer.id}`;
      item.innerHTML = `
        <div class="layer-topline">
          <input type="checkbox" id="${checkboxId}" data-layer="${layer.id}">
          <label for="${checkboxId}">
            <span class="layer-title">${escapeHtml(layer.id)}</span>
            <span class="layer-meta">${escapeHtml(layer.apiPath)}</span>
          </label>
        </div>
        <div class="layer-actions">
          <button type="button" class="mini-button" data-action="front" data-layer="${layer.id}">Bring Front</button>
          <button type="button" class="mini-button" data-action="zoom" data-layer="${layer.id}">Zoom</button>
        </div>
      `;

      const checkbox = item.querySelector('input');
      checkbox.addEventListener('change', () => toggleLayer(layer.id, checkbox.checked));

      item.querySelector('[data-action="front"]').addEventListener('click', () => {
        bringLayerToFront(activeLayers.get(layer.id));
      });

      item.querySelector('[data-action="zoom"]').addEventListener('click', () => {
        zoomToLayer(activeLayers.get(layer.id));
      });

      layerListEl.appendChild(item);
    });
  } catch (error) {
    console.error(error);
    layerStatusEl.textContent = 'Failed to load layers.';
    layerListEl.innerHTML = '<div class="layer-empty">Could not fetch /api/layers. Make sure the backend is running.</div>';
  }
}

async function toggleLayer(layerName, enabled) {
  const existingLayer = activeLayers.get(layerName);

  if (!enabled) {
    if (existingLayer) {
      map.removeLayer(existingLayer);
    }
    return;
  }

  if (existingLayer) {
    existingLayer.addTo(map);
    bringLayerToFront(existingLayer);
    return;
  }

  const layerInfo = layerMeta.get(layerName);
  const targetPath = layerInfo?.apiPath || `/api/layers/${layerName}`;

  try {
    setLoading(true);
    const res = await fetch(`${API_BASE}${targetPath}`);
    if (!res.ok) {
      throw new Error(`Failed to load ${layerName} (${res.status})`);
    }

    const geojson = await res.json();
    const leafletLayer = L.geoJSON(geojson, {
      style: () => getLayerStyle(layerName),
      pointToLayer: (feature, latlng) => L.circleMarker(latlng, {
        radius: 6,
        color: '#0f172a',
        weight: 1.5,
        fillColor: '#38bdf8',
        fillOpacity: 0.9
      }),
      onEachFeature: (feature, featureLayer) => {
        const properties = feature?.properties || {};
        const name = properties.name || properties.title || properties.NAMOBJ || layerName;
        featureLayer.bindPopup(`<b>${escapeHtml(name)}</b>`);
        bindIdentify(featureLayer, `${layerName}: ${name}`, properties);
      }
    });

    activeLayers.set(layerName, leafletLayer);
    leafletLayer.addTo(map);
    bringLayerToFront(leafletLayer);
  } catch (error) {
    console.error(error);
    alert(`Could not load layer: ${layerName}`);

    const checkbox = document.querySelector(`input[data-layer="${layerName}"]`);
    if (checkbox) {
      checkbox.checked = false;
    }
  } finally {
    setLoading(false);
  }
}

map.on('click', async (event) => {
  if (activeTool === 'pan' || activeTool === 'identify') {
    return;
  }

  if (activeTool === 'add-point') {
    await savePointLocation(event.latlng);
    return;
  }

  handleSketchToolClick(event.latlng);
});

toolButtons.forEach((button) => {
  button.addEventListener('click', () => {
    setActiveTool(button.dataset.tool);
  });
});

finishToolButton.addEventListener('click', finishActiveTool);
cancelToolButton.addEventListener('click', cancelActiveTool);
reloadLocationsButton.addEventListener('click', loadLocations);
runAnalysisButton.addEventListener('click', runLocationAnalysis);
clearAnalysisButton.addEventListener('click', clearWorkspaceAnalysis);
printMapButton.addEventListener('click', () => {
  window.print();
});

setActiveTool('pan');
loadLocations();
fetchLayerList();
