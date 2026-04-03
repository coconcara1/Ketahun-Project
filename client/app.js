const API_BASE = '';
const INDONESIA_VIEW = [-2.5, 118.0];
const INDONESIA_ZOOM = 5;
const EARTH_RADIUS_METERS = 6378137;
const SEARCH_RESULT_LIMIT = 8;

const TOOL_LABELS = {
  pan: 'Pan',
  identify: 'Identify',
  'find-catchment-point': 'Find DAS by Point',
  'find-catchment-area': 'Find DAS by Area',
  'draw-line': 'Draw Line',
  'measure-line': 'Measure Line',
  'measure-area': 'Measure Area'
};

const DRAWER_META = {
  layers: {
    title: 'Layers',
    subtitle: 'Complementary light layers grouped by region and theme.'
  },
  info: {
    title: 'Info',
    subtitle: 'Search results, measurement summaries, and identify details appear here.'
  },
  menu: {
    title: 'Menu',
    subtitle: 'Open related destinations and supporting references.'
  }
};

const PAN_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3.5c0-.8.7-1.5 1.5-1.5S12 2.7 12 3.5v6.8-3c0-.8.7-1.5 1.5-1.5S15 6.5 15 7.3v2-.7c0-.8.6-1.4 1.4-1.4s1.4.6 1.4 1.4V14c0 4.4-3.6 8-8 8h-.7C5.7 22 3 19.3 3 16v-3.2c0-.7.5-1.2 1.2-1.2.4 0 .8.2 1 .5l1.8 2.2V7.8c0-.8.7-1.5 1.5-1.5S10 7 10 7.8V3.5Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const GROUP_ACTION_ICONS = {
  front: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7h10v10H7zM4 4h10v10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  zoom: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 18a8 8 0 1 1 5.3-2l4.3 4.2-1.4 1.4-4.2-4.3A8 8 0 0 1 10 18Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
};

const map = L.map('map', { zoomControl: false, doubleClickZoom: false }).setView(INDONESIA_VIEW, INDONESIA_ZOOM);

const baseLayers = {
  OpenStreetMap: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  }),
  Topographic: L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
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
const drawer = document.getElementById('context-drawer');
const drawerToggle = document.getElementById('drawer-toggle');
const drawerTitle = document.getElementById('drawer-title');
const drawerSubtitle = document.getElementById('drawer-subtitle');
const toolStatusEl = document.getElementById('tool-status');
const coordinateStatusEl = document.getElementById('coordinate-status');
const layerListEl = document.getElementById('layer-list');
const layerStatusEl = document.getElementById('layer-status');
const identifyStatusEl = document.getElementById('identify-status');
const identifyContentEl = document.getElementById('identify-content');
const analysisSummaryEl = document.getElementById('analysis-summary');
const toolButtons = Array.from(document.querySelectorAll('[data-tool]'));
const tooltipEl = document.getElementById('tool-tooltip');
const drawerTabButtons = Array.from(document.querySelectorAll('[data-drawer-tab]'));
const drawerPanels = Array.from(document.querySelectorAll('[data-drawer-panel]'));
const finishToolButton = document.getElementById('finish-tool');
const cancelToolButton = document.getElementById('cancel-tool');
const searchToggleButton = document.getElementById('search-toggle');
const layersToggleButton = document.getElementById('layers-toggle');
const clearSelectionButton = document.getElementById('clear-analysis');
const printMapButton = document.getElementById('print-map');
const searchShell = document.getElementById('map-search-shell');
const searchForm = document.getElementById('catchment-search-form');
const searchInput = document.getElementById('catchment-search-input');
const searchStatusEl = document.getElementById('catchment-search-status');
const searchResultsEl = document.getElementById('catchment-search-results');

const sketchLayer = L.layerGroup().addTo(map);
const measurementLayer = L.layerGroup().addTo(map);
const previewLayer = L.layerGroup().addTo(map);
const editHandleLayer = L.layerGroup().addTo(map);
const complementaryLayers = new Map();
const complementaryGroups = new Map();

let activeTool = 'pan';
let activeDrawerTab = 'layers';
let drawerPinnedOpen = window.innerWidth > 980;
let searchVisible = false;
let sketchState = [];
let currentEditableTarget = null;
let currentCatchmentCandidates = [];
let selectedCatchment = null;
let lastCursorLatLng = null;
let candidateRequestToken = 0;

const selectedCatchmentLayer = L.geoJSON(null, {
  style: () => ({ color: '#c2410c', weight: 3.4, opacity: 1, fillColor: '#fb923c', fillOpacity: 0.14 }),
  onEachFeature: (feature, layer) => bindIdentify(layer, 'Selected DAS', feature?.properties || {})
}).addTo(map);

const selectedWaterLayer = L.geoJSON(null, {
  style: () => ({ color: '#0ea5e9', weight: 1.2, opacity: 0.9, fillColor: '#7dd3fc', fillOpacity: 0.25 }),
  onEachFeature: (feature, layer) => bindIdentify(layer, 'Water area', feature?.properties || {})
}).addTo(map);

const selectedWaterwaysLayer = L.geoJSON(null, {
  style: () => ({ color: '#0284c7', weight: 1.8, opacity: 0.95 }),
  onEachFeature: (feature, layer) => bindIdentify(layer, 'Waterway', feature?.properties || {})
}).addTo(map);

function setLoading(isVisible) {
  loading.style.display = isVisible ? 'block' : 'none';
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatCoordinate(latlng) {
  if (!latlng) return 'Lat -, Lng -';
  return `Lat ${Number(latlng.lat).toFixed(6)}, Lng ${Number(latlng.lng).toFixed(6)}`;
}

function distanceMeters(a, b) {
  return map.distance(a, b);
}

function lineDistance(points) {
  if (points.length < 2) return 0;
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    total += distanceMeters(points[index - 1], points[index]);
  }
  return total;
}

function polygonAreaSquareMeters(points) {
  if (points.length < 3) return 0;
  const projected = points.map((point) => {
    const lng = point.lng * Math.PI / 180;
    const sinLat = Math.sin(point.lat * Math.PI / 180);
    const y = 0.5 * Math.log((1 + sinLat) / (1 - sinLat));
    return { x: EARTH_RADIUS_METERS * lng, y: EARTH_RADIUS_METERS * y };
  });

  let area = 0;
  for (let index = 0; index < projected.length; index += 1) {
    const current = projected[index];
    const next = projected[(index + 1) % projected.length];
    area += current.x * next.y - next.x * current.y;
  }
  return Math.abs(area / 2);
}

function formatDistanceLabel(meters) {
  if (!Number.isFinite(meters) || meters <= 0) return '0 m';
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${meters.toFixed(1)} m`;
}

function formatAreaLabel(squareMeters) {
  if (!Number.isFinite(squareMeters) || squareMeters <= 0) return '0 m2';
  if (squareMeters >= 1000000) return `${(squareMeters / 1000000).toFixed(2)} km2`;
  if (squareMeters >= 10000) return `${(squareMeters / 10000).toFixed(2)} ha`;
  return `${squareMeters.toFixed(1)} m2`;
}

function isMeasureTool(tool) {
  return tool === 'measure-line' || tool === 'measure-area';
}

function isSketchTool(tool) {
  return tool === 'draw-line' || tool === 'measure-line' || tool === 'measure-area' || tool === 'find-catchment-area';
}

function needsInfoDrawer(tool) {
  return tool === 'identify' || tool === 'find-catchment-point' || tool === 'find-catchment-area' || tool === 'draw-line' || isMeasureTool(tool);
}

function setDrawerTab(tabName, forceOpen = false) {
  activeDrawerTab = tabName;
  const meta = DRAWER_META[tabName] || DRAWER_META.layers;
  drawerTitle.textContent = meta.title;
  drawerSubtitle.textContent = meta.subtitle;

  drawerTabButtons.forEach((button) => {
    button.classList.toggle('is-active', button.dataset.drawerTab === tabName);
  });
  drawerPanels.forEach((panel) => {
    panel.classList.toggle('is-active', panel.dataset.drawerPanel === tabName);
  });

  if (forceOpen || drawerPinnedOpen) {
    drawer.classList.add('is-open');
  }
}

function toggleDrawerForTab(tabName) {
  const sameTab = activeDrawerTab === tabName;
  const isOpen = drawer.classList.contains('is-open');
  setDrawerTab(tabName, !sameTab || !isOpen);
  if (sameTab && isOpen && !drawerPinnedOpen && window.innerWidth <= 1100) {
    drawer.classList.remove('is-open');
  }
}

function setSearchVisibility(nextVisible) {
  searchVisible = Boolean(nextVisible);
  searchShell.classList.toggle('is-open', searchVisible);
  searchToggleButton.classList.toggle('is-selected', searchVisible);
  if (searchVisible) {
    window.setTimeout(() => searchInput.focus(), 60);
  }
}

function updateCoordinateStatus(latlng) {
  coordinateStatusEl.textContent = formatCoordinate(latlng);
}

function renderTooltip(button) {
  const title = button?.dataset?.tooltipTitle;
  const description = button?.dataset?.tooltipDesc;
  if (!title || window.innerWidth <= 1100) {
    tooltipEl.classList.remove('is-visible');
    tooltipEl.setAttribute('aria-hidden', 'true');
    return;
  }

  tooltipEl.innerHTML = `<strong>${escapeHtml(title)}</strong><span>${escapeHtml(description || '')}</span>`;
  const rect = button.getBoundingClientRect();
  const railRect = button.closest('.tool-rail').getBoundingClientRect();
  tooltipEl.style.top = `${rect.top - railRect.top + rect.height / 2 - 24}px`;
  tooltipEl.classList.add('is-visible');
  tooltipEl.setAttribute('aria-hidden', 'false');
}

function hideTooltip() {
  tooltipEl.classList.remove('is-visible');
  tooltipEl.setAttribute('aria-hidden', 'true');
}

function setActiveTool(tool) {
  activeTool = tool;
  toolButtons.forEach((button) => {
    button.classList.toggle('is-selected', button.dataset.tool === tool);
  });
  toolStatusEl.textContent = `Tool: ${TOOL_LABELS[tool] || tool}`;
  map.getContainer().style.cursor = tool === 'pan' ? 'grab' : 'crosshair';

  if (tool === 'find-catchment-point') setSearchVisibility(true);
  if (needsInfoDrawer(tool)) setDrawerTab('info', true);
  updateInfoSummary();
}

function identifyRowsFromProperties(properties) {
  return Object.entries(properties || {})
    .filter(([, value]) => value !== null && value !== '' && value !== undefined)
    .slice(0, 14)
    .map(([key, value]) => `<tr><th>${escapeHtml(key)}</th><td>${escapeHtml(value)}</td></tr>`)
    .join('');
}
function showInfoPanel(title, properties, contextText = '') {
  const rows = identifyRowsFromProperties(properties);
  identifyStatusEl.textContent = contextText || 'Feature details loaded.';
  identifyContentEl.innerHTML = rows
    ? `<div class="metric-list"><div class="metric-item"><span class="metric-label">Feature</span><span class="metric-value">${escapeHtml(title)}</span></div></div><table class="identify-table"><tbody>${rows}</tbody></table>`
    : `<div class="identify-empty">No attributes available for ${escapeHtml(title)}.</div>`;
  setDrawerTab('info', true);
}

function bindIdentify(layer, title, properties) {
  layer.on('click', (event) => {
    if (activeTool !== 'identify') return;
    L.DomEvent.stopPropagation(event);
    const latlng = event.latlng || layer.getBounds?.().getCenter?.() || null;
    const merged = latlng ? { ...properties, latitude: latlng.lat.toFixed(6), longitude: latlng.lng.toFixed(6) } : properties;
    showInfoPanel(title, merged, `Identify result at ${formatCoordinate(latlng)}.`);
  });
}

function clearPreview() {
  previewLayer.clearLayers();
}

function clearEditHandles() {
  editHandleLayer.clearLayers();
}

function renderPreview(points) {
  clearPreview();
  if (!points.length) return;
  const options = { color: '#38bdf8', weight: 2.2, dashArray: '6 6' };
  if (activeTool === 'measure-area' || activeTool === 'find-catchment-area') {
    if (points.length >= 3) {
      L.polygon(points, { ...options, fillColor: '#38bdf8', fillOpacity: 0.14 }).addTo(previewLayer);
    } else {
      L.polyline(points, options).addTo(previewLayer);
    }
  } else {
    L.polyline(points, options).addTo(previewLayer);
  }
}

function vertexIcon() {
  return L.divIcon({ className: 'vertex-handle-icon', html: '<span></span>', iconSize: [16, 16], iconAnchor: [8, 8] });
}

function syncEditableLayer(entry) {
  entry.layer.setLatLngs(entry.isPolygon ? [entry.points] : entry.points);
  if (entry.isMeasure) {
    const distance = lineDistance(entry.points);
    const area = entry.isPolygon ? polygonAreaSquareMeters(entry.points) : 0;
    entry.layer.feature = {
      type: 'Feature',
      properties: {
        tool: entry.tool,
        vertices: entry.points.length,
        distance_m: Number(distance.toFixed(2)),
        area_m2: Number(area.toFixed(2))
      },
      geometry: entry.layer.toGeoJSON().geometry
    };
  }
}

function attachEditHandles(entry) {
  clearEditHandles();
  currentEditableTarget = entry;
  entry.points.forEach((point, index) => {
    const marker = L.marker(point, {
      draggable: true,
      icon: vertexIcon(),
      riseOnHover: true
    }).addTo(editHandleLayer);

    marker.on('drag', (event) => {
      entry.points[index] = event.target.getLatLng();
      syncEditableLayer(entry);
      updateInfoSummary();
    });
  });
}

function attachEditableLayer(layer, points, options = {}) {
  const entry = {
    layer,
    points: points.map((point) => L.latLng(point.lat, point.lng)),
    isPolygon: Boolean(options.isPolygon),
    isMeasure: Boolean(options.isMeasure),
    tool: options.tool || activeTool
  };

  layer.on('click', () => {
    attachEditHandles(entry);
  });

  attachEditHandles(entry);
  return entry;
}

function getInfoMetrics() {
  const metrics = [];
  metrics.push({ label: 'Tool', value: TOOL_LABELS[activeTool] || activeTool });
  metrics.push({ label: 'Cursor', value: formatCoordinate(lastCursorLatLng) });

  if (sketchState.length) {
    metrics.push({ label: 'Vertices', value: String(sketchState.length) });
    metrics.push({ label: 'Length', value: formatDistanceLabel(lineDistance(sketchState)) });
    if (activeTool === 'measure-area' || activeTool === 'find-catchment-area') {
      metrics.push({ label: 'Area', value: formatAreaLabel(polygonAreaSquareMeters(sketchState)) });
    }
  } else if (selectedCatchment) {
    metrics.push({ label: 'DAS', value: selectedCatchment.namaDas || 'Selected DAS' });
    metrics.push({ label: 'Work Area', value: selectedCatchment.wilKerja || '-' });
  }

  return metrics;
}

function updateInfoSummary() {
  const metrics = getInfoMetrics();
  analysisSummaryEl.innerHTML = metrics.map((metric) => (
    `<div class="metric-item"><span class="metric-label">${escapeHtml(metric.label)}</span><span class="metric-value">${escapeHtml(metric.value)}</span></div>`
  )).join('');
}

function renderCandidateList(candidates, sourceLabel = '') {
  currentCatchmentCandidates = candidates;
  if (!candidates.length) {
    identifyContentEl.innerHTML = '<div class="identify-empty">No DAS candidates available yet.</div>';
    identifyStatusEl.textContent = sourceLabel ? `No DAS candidates from ${sourceLabel}.` : 'No DAS candidates yet.';
    return;
  }

  identifyStatusEl.textContent = sourceLabel ? `${candidates.length} DAS candidate(s) from ${sourceLabel}. Pick one to highlight.` : `${candidates.length} DAS candidate(s) found.`;
  identifyContentEl.innerHTML = `<div class="candidate-list">${candidates.map((candidate, index) => {
    const areaValue = candidate.properties?.Luas_km2 || candidate.properties?.luas_km2 || candidate.properties?.Luas || '-';
    return `<button type="button" class="candidate-card" data-candidate-index="${index}"><strong>${escapeHtml(candidate.namaDas)}</strong><span>${escapeHtml(candidate.wilKerja || '-')}</span><small>Luas: ${escapeHtml(areaValue)}</small></button>`;
  }).join('')}</div>`;
}

function renderSearchResults(candidates) {
  if (!candidates.length) {
    searchResultsEl.innerHTML = '<div class="search-empty">No DAS candidates found.</div>';
    return;
  }

  searchResultsEl.innerHTML = candidates.map((candidate, index) => (
    `<button type="button" class="search-result" data-candidate-index="${index}"><strong>${escapeHtml(candidate.namaDas)}</strong><span>${escapeHtml(candidate.wilKerja || '-')}</span></button>`
  )).join('');
}

function normalizeFeatureCollection(features, name) {
  return { type: 'FeatureCollection', name, features: Array.isArray(features) ? features : [] };
}

async function loadHydrologyForCatchment(feature) {
  selectedWaterLayer.clearLayers();
  selectedWaterwaysLayer.clearLayers();

  const response = await fetch(`${API_BASE}/api/catchments/hydrology`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ catchmentGeometry: feature.geometry })
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.details || payload?.error || `Hydrology request failed (${response.status})`);
  }

  selectedWaterLayer.addData(normalizeFeatureCollection(payload?.water?.features, 'selected-das-water'));
  selectedWaterwaysLayer.addData(normalizeFeatureCollection(payload?.waterways?.features, 'selected-das-waterways'));
}

async function selectCatchmentCandidate(candidate) {
  if (!candidate?.feature) return;
  selectedCatchment = candidate;
  selectedCatchmentLayer.clearLayers();
  selectedCatchmentLayer.addData(candidate.feature);
  const bounds = selectedCatchmentLayer.getBounds();
  if (bounds?.isValid?.()) {
    map.fitBounds(bounds, { padding: [36, 36] });
  }

  setDrawerTab('info', true);
  identifyStatusEl.textContent = `Selected DAS: ${candidate.namaDas}`;
  showInfoPanel(candidate.namaDas, {
    ...candidate.properties,
    nama_Das: candidate.namaDas,
    wil_kerja: candidate.wilKerja
  }, 'Selected catchment details.');
  updateInfoSummary();

  try {
    setLoading(true);
    await loadHydrologyForCatchment(candidate.feature);
  } catch (error) {
    console.error(error);
    alert(`Could not select DAS. ${error.message}`);
  } finally {
    setLoading(false);
  }
}

async function runCatchmentSearch(rawText) {
  const searchText = String(rawText || '').trim();
  if (searchText.length < 2) {
    searchStatusEl.textContent = 'Type at least 2 characters to search DAS.';
    renderSearchResults([]);
    renderCandidateList([], 'search');
    return;
  }

  const requestToken = ++candidateRequestToken;
  setLoading(true);
  try {
    const response = await fetch(`${API_BASE}/api/catchments/search?q=${encodeURIComponent(searchText)}&limit=${SEARCH_RESULT_LIMIT}`);
    const payload = await response.json().catch(() => null);
    if (!response.ok) throw new Error(payload?.details || payload?.error || `Search failed (${response.status})`);
    if (requestToken !== candidateRequestToken) return;

    const candidates = payload?.candidates || [];
    renderSearchResults(candidates);
    renderCandidateList(candidates, `search: ${searchText}`);
    searchStatusEl.textContent = candidates.length ? `${candidates.length} DAS candidate(s) found.` : `No DAS found for "${searchText}".`;
    setSearchVisibility(true);
    setDrawerTab('info', true);
  } catch (error) {
    console.error(error);
    searchStatusEl.textContent = `Search failed: ${error.message}`;
    renderSearchResults([]);
    renderCandidateList([], 'search');
  } finally {
    setLoading(false);
  }
}

async function queryCatchmentsByPoint(latlng) {
  setLoading(true);
  try {
    const response = await fetch(`${API_BASE}/api/catchments/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'point', point: { lat: latlng.lat, lng: latlng.lng }, limit: 10 })
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) throw new Error(payload?.details || payload?.error || `Point DAS query failed (${response.status})`);

    const candidates = payload?.candidates || [];
    renderSearchResults(candidates);
    renderCandidateList(candidates, `point ${formatCoordinate(latlng)}`);
    searchStatusEl.textContent = 'Point DAS query completed.';
    setSearchVisibility(true);
    setDrawerTab('info', true);
  } catch (error) {
    console.error(error);
    alert(`Point DAS query failed. ${error.message}`);
  } finally {
    setLoading(false);
  }
}

async function queryCatchmentsByArea(geometry) {
  setLoading(true);
  try {
    const response = await fetch(`${API_BASE}/api/catchments/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'geometry', geometry, limit: 12 })
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) throw new Error(payload?.details || payload?.error || `Area DAS query failed (${response.status})`);

    const candidates = payload?.candidates || [];
    renderSearchResults(candidates);
    renderCandidateList(candidates, 'drawn area');
    searchStatusEl.textContent = 'Area DAS query completed.';
    setSearchVisibility(true);
    setDrawerTab('info', true);
  } catch (error) {
    console.error(error);
    alert(`Area DAS query failed. ${error.message}`);
  } finally {
    setLoading(false);
  }
}
function titleCase(value) {
  return String(value || '').replaceAll('-', ' ').replaceAll('_', ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

function getLayerStyle(category) {
  if (category === 'natural') return { color: '#16a34a', weight: 1.2, opacity: 0.9, fillColor: '#86efac', fillOpacity: 0.22 };
  if (category === 'landuse') return { color: '#d97706', weight: 1.2, opacity: 0.88, fillColor: '#fbbf24', fillOpacity: 0.18 };
  if (category === 'impact') return { color: '#dc2626', weight: 1.5, opacity: 0.92, fillColor: '#fca5a5', fillOpacity: 0.22 };
  return { color: '#0ea5e9', weight: 1.6, opacity: 0.9, fillColor: '#7dd3fc', fillOpacity: 0.2 };
}

function describeLayerGroup(layerId) {
  if (layerId === '20260131-area-terdampak') {
    return { key: 'impact-area-terdampak', title: 'Affected Area', meta: 'Impact / disturbance layer', category: 'impact', order: 'zz-impact' };
  }

  const parts = layerId.split('_');
  const region = parts[0] || 'general';
  const category = layerId.includes('landuse') ? 'landuse' : layerId.includes('natural') ? 'natural' : 'other';
  return {
    key: `${region}-${category}`,
    title: `${titleCase(region)} ${titleCase(category)}`,
    meta: `${titleCase(category)} features in ${titleCase(region)}`,
    category,
    order: `${region}-${category}`
  };
}

function createComplementaryRenderer(group) {
  return L.geoJSON(null, {
    style: () => getLayerStyle(group.category),
    pointToLayer: (feature, latlng) => L.circleMarker(latlng, { radius: 6, color: '#0f172a', weight: 1.5, fillColor: '#38bdf8', fillOpacity: 0.9 }),
    onEachFeature: (feature, featureLayer) => {
      const properties = feature?.properties || {};
      const name = properties.name || properties.title || properties.NAMOBJ || group.title;
      featureLayer.bindPopup(`<b>${escapeHtml(name)}</b>`);
      bindIdentify(featureLayer, `${group.title}: ${name}`, properties);
    }
  });
}

async function refreshLayerGroup(groupKey, showSpinner = false) {
  const group = complementaryGroups.get(groupKey);
  if (!group) return null;
  let renderer = complementaryLayers.get(groupKey);
  if (!renderer) {
    renderer = createComplementaryRenderer(group);
    complementaryLayers.set(groupKey, renderer);
  }

  try {
    if (showSpinner) setLoading(true);
    const payloads = await Promise.all(group.layers.map(async (layer) => {
      const response = await fetch(`${API_BASE}${layer.apiPath}`);
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.details || payload?.error || `Layer request failed (${response.status})`);
      return payload;
    }));
    renderer.clearLayers();
    payloads.forEach((payload) => renderer.addData(payload));
    return renderer;
  } finally {
    if (showSpinner) setLoading(false);
  }
}

async function toggleLayerGroup(groupKey, enabled) {
  const existingLayer = complementaryLayers.get(groupKey);
  if (!enabled) {
    if (existingLayer) map.removeLayer(existingLayer);
    return;
  }

  try {
    const renderer = await refreshLayerGroup(groupKey, true);
    if (renderer && !map.hasLayer(renderer)) renderer.addTo(map);
    renderer?.bringToFront?.();
  } catch (error) {
    console.error(error);
    alert(`Could not load layer group. ${error.message}`);
    const checkbox = document.querySelector(`input[data-layer-group="${groupKey}"]`);
    if (checkbox) checkbox.checked = false;
  }
}

function zoomToLayerGroup(groupKey) {
  const renderer = complementaryLayers.get(groupKey);
  const bounds = renderer?.getBounds?.();
  if (bounds?.isValid?.()) map.fitBounds(bounds, { padding: [24, 24] });
}

async function fetchLayerList() {
  layerStatusEl.textContent = 'Loading complementary layer list...';
  try {
    const response = await fetch(`${API_BASE}/api/layers`);
    const payload = await response.json().catch(() => null);
    if (!response.ok) throw new Error(payload?.details || payload?.error || `Layer list failed (${response.status})`);

    const complementary = (payload?.layers || []).filter((layer) => {
      const id = layer.id || '';
      return id !== 'batas_das_klhk' && !id.includes('waterways') && !id.includes('water_a_');
    });

    complementaryGroups.clear();
    complementary.forEach((layer) => {
      const group = describeLayerGroup(layer.id);
      if (!complementaryGroups.has(group.key)) {
        complementaryGroups.set(group.key, { ...group, layers: [] });
      }
      complementaryGroups.get(group.key).layers.push(layer);
    });

    const groups = Array.from(complementaryGroups.values()).sort((left, right) => left.order.localeCompare(right.order));
    if (!groups.length) {
      layerStatusEl.textContent = 'No complementary layers available.';
      layerListEl.innerHTML = '<div class="layer-empty">No complementary layers were returned by the server.</div>';
      return;
    }

    layerStatusEl.textContent = `${groups.length} grouped layer set(s) available.`;
    layerListEl.innerHTML = groups.map((group) => (
      `<div class="layer-group-item">
        <div class="layer-topline">
          <input id="layer-group-${escapeHtml(group.key)}" type="checkbox" data-layer-group="${escapeHtml(group.key)}">
          <label for="layer-group-${escapeHtml(group.key)}">
            <span class="layer-title">${escapeHtml(group.title)}</span>
            <span class="layer-meta">${escapeHtml(group.meta)} · ${group.layers.length} source layer(s)</span>
          </label>
          <div class="layer-actions">
            <button type="button" class="layer-icon-button" data-layer-front="${escapeHtml(group.key)}" title="Bring to front">${GROUP_ACTION_ICONS.front}</button>
            <button type="button" class="layer-icon-button" data-layer-zoom="${escapeHtml(group.key)}" title="Zoom to layer">${GROUP_ACTION_ICONS.zoom}</button>
          </div>
        </div>
      </div>`
    )).join('');
  } catch (error) {
    console.error(error);
    layerStatusEl.textContent = `Failed to load layers: ${error.message}`;
    layerListEl.innerHTML = '<div class="layer-empty">Could not load complementary layers.</div>';
  }
}

function clearSelectedCatchment() {
  selectedCatchment = null;
  currentCatchmentCandidates = [];
  selectedCatchmentLayer.clearLayers();
  selectedWaterLayer.clearLayers();
  selectedWaterwaysLayer.clearLayers();
  renderSearchResults([]);
  renderCandidateList([], 'cleared');
  searchStatusEl.textContent = 'Search a catchment, or use point/area tools.';
  updateInfoSummary();
}

function finishActiveTool() {
  if (!sketchState.length) return;

  const points = sketchState.map((point) => L.latLng(point.lat, point.lng));
  if (activeTool === 'find-catchment-area') {
    const polygon = L.polygon(points);
    const geometry = polygon.toGeoJSON().geometry;
    clearPreview();
    clearEditHandles();
    sketchState = [];
    updateInfoSummary();
    queryCatchmentsByArea(geometry);
    return;
  }

  if (activeTool === 'draw-line') {
    const line = L.polyline(points, { color: '#8b5cf6', weight: 3 }).addTo(sketchLayer);
    attachEditableLayer(line, points, { isPolygon: false, isMeasure: false, tool: activeTool });
  }

  if (activeTool === 'measure-line') {
    const line = L.polyline(points, { color: '#22c55e', weight: 3 }).addTo(measurementLayer);
    attachEditableLayer(line, points, { isPolygon: false, isMeasure: true, tool: activeTool });
  }

  if (activeTool === 'measure-area' && points.length >= 3) {
    const polygon = L.polygon(points, { color: '#22c55e', weight: 2.4, fillColor: '#86efac', fillOpacity: 0.18 }).addTo(measurementLayer);
    attachEditableLayer(polygon, points, { isPolygon: true, isMeasure: true, tool: activeTool });
  }

  sketchState = [];
  clearPreview();
  updateInfoSummary();
}

function cancelActiveTool() {
  sketchState = [];
  clearPreview();
  clearEditHandles();
  currentEditableTarget = null;
  updateInfoSummary();
}

function handleSketchToolClick(latlng) {
  sketchState.push(L.latLng(latlng.lat, latlng.lng));
  renderPreview(sketchState);
  updateInfoSummary();
}
function initDrawer() {
  drawer.classList.toggle('is-open', drawerPinnedOpen);
}

function initDrawerTabs() {
  drawerTabButtons.forEach((button) => {
    button.addEventListener('click', () => toggleDrawerForTab(button.dataset.drawerTab));
  });
}

function initTooltips() {
  document.querySelectorAll('.tool-button').forEach((button) => {
    button.addEventListener('mouseenter', () => renderTooltip(button));
    button.addEventListener('mouseleave', hideTooltip);
    button.addEventListener('focus', () => renderTooltip(button));
    button.addEventListener('blur', hideTooltip);
  });
}

function handleMapClick(event) {
  lastCursorLatLng = event.latlng;
  updateCoordinateStatus(lastCursorLatLng);

  if (activeTool === 'find-catchment-point') {
    queryCatchmentsByPoint(event.latlng);
    return;
  }

  if (activeTool === 'identify') {
    identifyStatusEl.textContent = `No mapped feature was hit at ${formatCoordinate(event.latlng)}.`;
    identifyContentEl.innerHTML = '<div class="identify-empty">Click a visible feature to inspect its attributes.</div>';
    setDrawerTab('info', true);
    return;
  }

  if (isSketchTool(activeTool)) {
    handleSketchToolClick(event.latlng);
  }
}

function syncResponsiveState() {
  if (window.innerWidth > 980) {
    drawerPinnedOpen = true;
    drawer.classList.add('is-open');
  } else if (!needsInfoDrawer(activeTool)) {
    drawerPinnedOpen = false;
    drawer.classList.remove('is-open');
  }
  searchShell.classList.toggle('is-open', searchVisible);
  hideTooltip();
}

searchForm.addEventListener('submit', (event) => {
  event.preventDefault();
  runCatchmentSearch(searchInput.value);
});

searchResultsEl.addEventListener('click', (event) => {
  const button = event.target.closest('[data-candidate-index]');
  if (!button) return;
  const candidate = currentCatchmentCandidates[Number(button.dataset.candidateIndex)];
  selectCatchmentCandidate(candidate);
});

identifyContentEl.addEventListener('click', (event) => {
  const button = event.target.closest('[data-candidate-index]');
  if (!button) return;
  const candidate = currentCatchmentCandidates[Number(button.dataset.candidateIndex)];
  selectCatchmentCandidate(candidate);
});

layerListEl.addEventListener('change', (event) => {
  const checkbox = event.target.closest('[data-layer-group]');
  if (!checkbox) return;
  toggleLayerGroup(checkbox.dataset.layerGroup, checkbox.checked);
});

layerListEl.addEventListener('click', async (event) => {
  const frontButton = event.target.closest('[data-layer-front]');
  if (frontButton) {
    const groupKey = frontButton.dataset.layerFront;
    const renderer = complementaryLayers.get(groupKey);
    if (!renderer) {
      const checkbox = document.querySelector(`input[data-layer-group="${groupKey}"]`);
      if (checkbox && !checkbox.checked) {
        checkbox.checked = true;
        await toggleLayerGroup(groupKey, true);
      }
    }
    complementaryLayers.get(groupKey)?.bringToFront?.();
    return;
  }

  const zoomButton = event.target.closest('[data-layer-zoom]');
  if (zoomButton) {
    const groupKey = zoomButton.dataset.layerZoom;
    const renderer = complementaryLayers.get(groupKey);
    if (!renderer) {
      const checkbox = document.querySelector(`input[data-layer-group="${groupKey}"]`);
      if (checkbox && !checkbox.checked) {
        checkbox.checked = true;
        await toggleLayerGroup(groupKey, true);
      }
    }
    zoomToLayerGroup(groupKey);
  }
});

toolButtons.forEach((button) => {
  button.addEventListener('click', () => setActiveTool(button.dataset.tool));
});

finishToolButton.addEventListener('click', finishActiveTool);
cancelToolButton.addEventListener('click', cancelActiveTool);

searchToggleButton.addEventListener('click', () => {
  setSearchVisibility(!searchVisible);
});

layersToggleButton.addEventListener('click', () => {
  toggleDrawerForTab('layers');
});

clearSelectionButton.addEventListener('click', () => {
  clearSelectedCatchment();
  cancelActiveTool();
});

printMapButton.addEventListener('click', () => {
  window.print();
});

drawerToggle.addEventListener('click', () => {
  if (window.innerWidth > 980) {
    drawerPinnedOpen = !drawerPinnedOpen;
    drawer.classList.toggle('is-open', drawerPinnedOpen);
    return;
  }
  drawer.classList.toggle('is-open');
});

map.on('mousemove', (event) => {
  lastCursorLatLng = event.latlng;
  updateCoordinateStatus(event.latlng);
});
map.on('click', handleMapClick);
map.on('movestart', () => {
  if (activeTool === 'pan') map.getContainer().style.cursor = 'grabbing';
});
map.on('moveend', () => {
  if (activeTool === 'pan') map.getContainer().style.cursor = 'grab';
});

window.addEventListener('resize', syncResponsiveState);

document.querySelector('[data-tool="pan"] .tool-icon').innerHTML = PAN_ICON;
initDrawer();
initDrawerTabs();
initTooltips();
setActiveTool('pan');
setDrawerTab('layers', false);
setSearchVisibility(false);
updateCoordinateStatus(null);
renderSearchResults([]);
renderCandidateList([], 'startup');
updateInfoSummary();
fetchLayerList();




