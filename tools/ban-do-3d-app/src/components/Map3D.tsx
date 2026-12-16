import React, { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl, { FilterSpecification, GeoJSONSource, MapLayerMouseEvent } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Layers,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Palette,
  Pause,
  Play,
  RotateCcw,
  X,
} from 'lucide-react';
import { ColorMode, MergedUnit, ProjectConfig, UnitGeoJsonCollection } from '../types';
import { STATUS_META } from '../services/storageService';
import { ThreeUnitsLayer } from '../three/ThreeUnitsLayer';

interface Map3DProps {
  projectId: string;
  config: ProjectConfig;
  enrichedGeojson: UnitGeoJsonCollection;
  units: MergedUnit[];
  filteredCodes: Set<string>;
  selectedUnit: MergedUnit | null;
  onSelectUnit: (code: string | null) => void;
  onSelectZoneFilter?: (zoneName: string) => void;
  isIframe: boolean;
}

const SOURCE_ID = 'units-source';
const PAD_FILL_LAYER_ID = 'units-pad-fill';
const PAD_OUTLINE_LAYER_ID = 'units-pad-outline';
const STREETS_SRC = 'streets-source';
const AVENUE_RIBBON_LYR = 'avenues-ribbon-layer';
const STREET_LABEL_LYR = 'streets-label-layer';
const OVERLAY_3D_SRC = 'masterplan-3d-source';
const OVERLAY_3D_LYR = 'masterplan-3d-layer';
const OVERLAY_2D_SRC = 'masterplan-2d-source';
const OVERLAY_2D_LYR = 'masterplan-2d-layer';

const COLOR_MODE_LABELS: Record<ColorMode, string> = {
  type: 'Loại hình',
  status: 'Giỏ hàng',
  arch: 'Kiến trúc',
};

export const Map3D: React.FC<Map3DProps> = ({
  projectId,
  config,
  enrichedGeojson,
  units,
  filteredCodes,
  selectedUnit,
  onSelectUnit,
  onSelectZoneFilter,
  isIframe,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const threeLayerRef = useRef<ThreeUnitsLayer | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);

  const onSelectRef = useRef(onSelectUnit);
  onSelectRef.current = onSelectUnit;
  const onZoneFilterRef = useRef(onSelectZoneFilter);
  onZoneFilterRef.current = onSelectZoneFilter;

  const [mapReady, setMapReady] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [is3DMode, setIs3DMode] = useState(true);
  const [showCadastre, setShowCadastre] = useState(config.default_show_cadastre ?? true);
  const [showGuideCard, setShowGuideCard] = useState(true);
  const [colorMode, setColorMode] = useState<ColorMode>('arch');

  // Tour state
  const tourStops = config.tour_stops || [];
  const [tourOpen, setTourOpen] = useState(false);
  const [tourPlaying, setTourPlaying] = useState(false);
  const [tourIdx, setTourIdx] = useState(0);

  const [hoveredUnit, setHoveredUnit] = useState<{
    unit: MergedUnit;
    x: number;
    y: number;
  } | null>(null);

  const unitMap = useMemo(() => {
    const m = new Map<string, MergedUnit>();
    units.forEach((u) => m.set(u.code, u));
    return m;
  }, [units]);
  const unitMapRef = useRef(unitMap);
  unitMapRef.current = unitMap;

  const maxFloorByBuilding = useMemo(() => {
    const m = new Map<string, number>();
    units.forEach((u) => {
      const prev = m.get(u.building) || 1;
      if (u.floor > prev) m.set(u.building, u.floor);
    });
    return m;
  }, [units]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Initialize MapLibre + Three.js Custom Layer once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: 'https://tiles.openfreemap.org/styles/positron',
      center: config.map_center,
      zoom: config.map_zoom || 15.8,
      pitch: config.map_pitch ?? 52,
      bearing: config.map_bearing ?? -12,
      maxPitch: 68,
      antialias: true,
      cooperativeGestures: isIframe,
      locale: isIframe
        ? {
            'ScrollZoomBlocker.CtrlMessage': 'Giữ Ctrl + cuộn chuột để thu phóng bản đồ',
            'ScrollZoomBlocker.CmdMessage': 'Giữ ⌘ + cuộn chuột để thu phóng bản đồ',
            'TouchPanBlocker.Message': 'Dùng 2 ngón tay để di chuyển bản đồ',
          }
        : undefined,
    });

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-left');

    const threeLayer = new ThreeUnitsLayer(config.map_center);
    threeLayerRef.current = threeLayer;

    map.on('load', () => {
      // Restyle surrounding vector basemap to deep forest green & river teal to blend seamlessly with masterplan
      try {
        const layers = map.getStyle().layers || [];
        for (const lyr of layers) {
          const id = lyr.id.toLowerCase();
          if (lyr.type === 'background') {
            map.setPaintProperty(lyr.id, 'background-color', '#35683a');
          } else if (id.includes('water')) {
            if (lyr.type === 'fill') map.setPaintProperty(lyr.id, 'fill-color', '#267294');
            if (lyr.type === 'line') map.setPaintProperty(lyr.id, 'line-color', '#267294');
          } else if (
            lyr.type === 'fill' &&
            (id.includes('land') || id.includes('park') || id.includes('wood') || id.includes('grass') || id.includes('aeroway'))
          ) {
            map.setPaintProperty(lyr.id, 'fill-color', '#2f5f34');
            map.setPaintProperty(lyr.id, 'fill-opacity', 0.85);
          } else if (lyr.type === 'fill' && id.includes('building')) {
            map.setPaintProperty(lyr.id, 'fill-opacity', 0.08);
          } else if (lyr.type === 'line' && (id.includes('road') || id.includes('highway') || id.includes('street') || id.includes('bridge') || id.includes('rail'))) {
            map.setPaintProperty(lyr.id, 'line-color', 'rgba(220, 240, 224, 0.34)');
          } else if (lyr.type === 'symbol') {
            try {
              map.setPaintProperty(lyr.id, 'text-color', '#ecfdf5');
              map.setPaintProperty(lyr.id, 'text-halo-color', '#1a381d');
            } catch {
              // some symbol layers may not have text paint props
            }
          }
        }
      } catch {
        // fallback cleanly
      }

      map.addSource(STREETS_SRC, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addSource(SOURCE_ID, {
        type: 'geojson',
        data: enrichedGeojson as unknown as GeoJSON.FeatureCollection,
      });

      map.addLayer({
        id: AVENUE_RIBBON_LYR,
        type: 'line',
        source: STREETS_SRC,
        filter: ['==', ['get', 'is_major_avenue'], true],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#dc2626',
          'line-opacity': 0.34,
          'line-width': ['interpolate', ['linear'], ['zoom'], 14, 12, 16, 26, 18, 48],
        },
      });

      // Base parcel pad fill + crisp border outline
      map.addLayer({
        id: PAD_FILL_LAYER_ID,
        type: 'fill',
        source: SOURCE_ID,
        paint: {
          'fill-color': [
            'case',
            ['boolean', ['get', 'is_selected'], false],
            '#ef4444',
            '#7b9361',
          ],
          'fill-opacity': [
            'case',
            ['boolean', ['get', 'is_selected'], false],
            0.55,
            0.42,
          ],
        },
      });

      map.addLayer({
        id: PAD_OUTLINE_LAYER_ID,
        type: 'line',
        source: SOURCE_ID,
        paint: {
          'line-color': [
            'case',
            ['boolean', ['get', 'is_selected'], false],
            '#dc2626',
            '#5e7548',
          ],
          'line-width': [
            'case',
            ['boolean', ['get', 'is_selected'], false],
            2.4,
            0.7,
          ],
          'line-opacity': 0.55,
        },
      });

      map.addLayer({
        id: STREET_LABEL_LYR,
        type: 'symbol',
        source: STREETS_SRC,
        filter: ['==', ['get', 'is_label_pt'], true],
        minzoom: 14.3,
        layout: {
          'text-field': ['get', 'label'],
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 14.5, 9.5, 16.5, 12, 18, 14],
          'text-rotate': ['get', 'bearing'],
          'text-rotation-alignment': 'map',
          'text-pitch-alignment': 'map',
          'text-padding': 4,
          'text-allow-overlap': false,
        },
        paint: {
          'text-color': '#ffffff',
          'text-halo-color': '#0f172a',
          'text-halo-width': 2.0,
          'text-halo-blur': 0.3,
        },
      });

      // Custom Three.js Architectural Houses Layer
      map.addLayer(threeLayer);

      const pickUnit = (point: maplibregl.Point): MergedUnit | null => {
        const rect = map.getCanvas().getBoundingClientRect();
        const hit3D = threeLayer.pickUnitAtScreenPoint(point.x, point.y, rect.width, rect.height);
        if (hit3D) return hit3D;

        const hits2D = map.queryRenderedFeatures(point, { layers: [PAD_FILL_LAYER_ID] });
        if (hits2D.length > 0) {
          const code = String(hits2D[0].properties?.code || '');
          return unitMapRef.current.get(code) || null;
        }
        return null;
      };

      map.on('mousemove', (e: MapLayerMouseEvent) => {
        const u = pickUnit(e.point);
        if (u) {
          map.getCanvas().style.cursor = 'pointer';
          setHoveredUnit({ unit: u, x: e.point.x, y: e.point.y });
        } else {
          map.getCanvas().style.cursor = '';
          setHoveredUnit(null);
        }
      });

      map.on('mouseout', () => {
        setHoveredUnit(null);
      });

      map.on('click', (e: MapLayerMouseEvent) => {
        const u = pickUnit(e.point);
        onSelectRef.current(u ? u.code : null);
      });

      setMapReady(true);
    });

    mapRef.current = map;

    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
      threeLayerRef.current = null;
      setMapReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recenter camera & rebuild ground raster overlays + floating HUD markers when project/mode changes
  const lastProjectRef = useRef<string>(projectId);
  const lastOverlaySignatureRef = useRef<string>('');

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const sig = JSON.stringify({
      p: projectId,
      img3: config.overlay_image,
      c3: config.overlay_coords,
      img2: config.overlay_2d_image,
      c2: config.overlay_2d_coords,
    });

    if (lastOverlaySignatureRef.current !== sig) {
      lastOverlaySignatureRef.current = sig;

      [OVERLAY_2D_LYR, OVERLAY_3D_LYR].forEach((id) => {
        if (map.getLayer(id)) map.removeLayer(id);
      });
      [OVERLAY_2D_SRC, OVERLAY_3D_SRC].forEach((id) => {
        if (map.getSource(id)) map.removeSource(id);
      });

      if (config.overlay_image && config.overlay_coords) {
        map.addSource(OVERLAY_3D_SRC, {
          type: 'image',
          url: config.overlay_image,
          coordinates: config.overlay_coords,
        });
        map.addLayer(
          {
            id: OVERLAY_3D_LYR,
            type: 'raster',
            source: OVERLAY_3D_SRC,
            paint: { 'raster-opacity': 0.92, 'raster-fade-duration': 180 },
          },
          PAD_FILL_LAYER_ID
        );
      }

      if (config.overlay_2d_image && config.overlay_2d_coords) {
        map.addSource(OVERLAY_2D_SRC, {
          type: 'image',
          url: config.overlay_2d_image,
          coordinates: config.overlay_2d_coords,
        });
        map.addLayer(
          {
            id: OVERLAY_2D_LYR,
            type: 'raster',
            source: OVERLAY_2D_SRC,
            paint: { 'raster-opacity': 0, 'raster-fade-duration': 180 },
          },
          PAD_FILL_LAYER_ID
        );
      }

      // Ensure red avenue ribbons sit ABOVE raster ground overlays (just under 3D pads) and road labels sit on top!
      if (map.getLayer(AVENUE_RIBBON_LYR) && map.getLayer(PAD_FILL_LAYER_ID)) {
        map.moveLayer(AVENUE_RIBBON_LYR, PAD_FILL_LAYER_ID);
      }
      if (map.getLayer(STREET_LABEL_LYR)) {
        map.moveLayer(STREET_LABEL_LYR);
      }

      // Refresh Zone & Road Markers
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];

      (config.zone_labels || []).forEach((z) => {
        const el = document.createElement('button');
        el.type = 'button';
        el.className =
          'kbds-zone-pill rounded-lg px-3 py-1 text-[11px] font-extrabold text-white shadow-lg border border-white/80 cursor-pointer hover:scale-105 transition whitespace-nowrap flex items-center gap-1.5';
        el.style.backgroundColor = z.color || '#c2410c';
        el.innerHTML = `<span>${z.name}</span><span style="background:rgba(255,255,255,0.22);padding:1px 6px;border-radius:999px;font-size:10px">${z.count_label}</span>`;
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          map.flyTo({ center: z.coords, zoom: 17.1, pitch: is3DMode ? 55 : 0, duration: 750 });
          if (onZoneFilterRef.current) onZoneFilterRef.current(z.name);
        });
        const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat(z.coords)
          .addTo(map);
        markersRef.current.push(marker);
      });

      (config.road_labels || []).forEach((r) => {
        const el = document.createElement('div');
        el.className = 'pointer-events-none flex flex-col items-center';
        el.innerHTML = `<div style="background:rgba(153,27,27,0.94);color:#fff;padding:2px 8px;border-radius:6px;font-size:10px;font-weight:800;letter-spacing:0.2px;box-shadow:0 3px 10px rgba(0,0,0,0.35);border:1px solid rgba(255,255,255,0.65);white-space:nowrap;">${r.text}</div><div style="width:1.5px;height:14px;background:rgba(255,255,255,0.85);"></div><div style="width:5px;height:5px;border-radius:999px;background:#fff;box-shadow:0 0 0 2px rgba(153,27,27,0.9);"></div>`;
        const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
          .setLngLat(r.coords)
          .addTo(map);
        markersRef.current.push(marker);
      });

      // Load road labels & red avenue highlights for this project if present
      const streetSrc = map.getSource(STREETS_SRC) as GeoJSONSource | undefined;
      if (streetSrc) {
        fetch(`./data/${projectId}/streets.geojson?t=${Date.now()}`)
          .then((res) => (res.ok ? res.json() : { type: 'FeatureCollection', features: [] }))
          .then((sData) => streetSrc.setData(sData))
          .catch(() => streetSrc.setData({ type: 'FeatureCollection', features: [] }));
      }
    }

    // When showCadastre=true (default): show original 1/500 parcel masterplan cleanly without duplicate text overlap
    // When showCadastre=false: show clean green 3D landscape + red avenue ribbons + crisp vector street labels
    if (map.getLayer(OVERLAY_3D_LYR)) {
      map.setPaintProperty(OVERLAY_3D_LYR, 'raster-opacity', showCadastre ? 0 : 0.98);
    }
    if (map.getLayer(OVERLAY_2D_LYR)) {
      map.setPaintProperty(OVERLAY_2D_LYR, 'raster-opacity', showCadastre ? 0.96 : 0);
    }
    if (map.getLayer(AVENUE_RIBBON_LYR)) {
      map.setPaintProperty(AVENUE_RIBBON_LYR, 'line-opacity', showCadastre ? 0 : 0.34);
    }
    if (map.getLayer(STREET_LABEL_LYR)) {
      map.setPaintProperty(STREET_LABEL_LYR, 'text-opacity', showCadastre ? 0 : 1);
    }
    if (map.getLayer(PAD_FILL_LAYER_ID)) {
      map.setPaintProperty(PAD_FILL_LAYER_ID, 'fill-color', [
        'case',
        ['boolean', ['get', 'is_selected'], false],
        '#ef4444',
        showCadastre ? '#f8fafc' : '#7b9361',
      ]);
      map.setPaintProperty(PAD_FILL_LAYER_ID, 'fill-opacity', [
        'case',
        ['boolean', ['get', 'is_selected'], false],
        0.58,
        showCadastre ? 0.14 : 0.04,
      ]);
    }
    if (map.getLayer(PAD_OUTLINE_LAYER_ID)) {
      map.setPaintProperty(PAD_OUTLINE_LAYER_ID, 'line-color', [
        'case',
        ['boolean', ['get', 'is_selected'], false],
        '#dc2626',
        showCadastre ? '#fde047' : '#ffffff',
      ]);
      map.setPaintProperty(PAD_OUTLINE_LAYER_ID, 'line-opacity', showCadastre ? 0.82 : 0.16);
    }

    if (lastProjectRef.current !== projectId) {
      lastProjectRef.current = projectId;
      setIs3DMode(true);
      setShowCadastre(config.default_show_cadastre ?? true);
      setTourOpen(false);
      setTourPlaying(false);
      map.flyTo({
        center: config.map_center,
        zoom: config.map_zoom || 15.8,
        pitch: config.map_pitch ?? 52,
        bearing: config.map_bearing ?? -12,
        duration: 900,
        essential: true,
      });
    }
  }, [projectId, config, mapReady, showCadastre, is3DMode]);

  // Sync GeoJSON pads & Three.js InstancedMesh houses whenever units or filters/selection/colorMode change
  useEffect(() => {
    const map = mapRef.current;
    const threeLayer = threeLayerRef.current;
    if (!map || !threeLayer || !mapReady) return;

    const src = map.getSource(SOURCE_ID) as GeoJSONSource | undefined;
    if (src) {
      src.setData(enrichedGeojson as unknown as GeoJSON.FeatureCollection);
    }

    threeLayer.setUnits(units, config.map_center);
  }, [enrichedGeojson, units, config.map_center, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    const threeLayer = threeLayerRef.current;
    if (!map || !threeLayer || !mapReady) return;

    const allowedCodes = Array.from(filteredCodes);
    if (selectedUnit && !filteredCodes.has(selectedUnit.code)) {
      allowedCodes.push(selectedUnit.code);
    }

    const codeFilter: FilterSpecification =
      allowedCodes.length > 0
        ? ['in', ['get', 'code'], ['literal', allowedCodes]]
        : ['==', ['get', 'code'], '__none__'];

    let finalFilter: FilterSpecification = codeFilter;
    if (selectedUnit) {
      const maxFloor = maxFloorByBuilding.get(selectedUnit.building) || 1;
      if (maxFloor > 1) {
        finalFilter = [
          'all',
          codeFilter,
          [
            'any',
            ['!=', ['get', 'building'], selectedUnit.building],
            ['<=', ['get', 'floor'], selectedUnit.floor],
          ],
        ];
      }
    }

    map.setFilter(PAD_FILL_LAYER_ID, finalFilter);
    map.setFilter(PAD_OUTLINE_LAYER_ID, finalFilter);

    threeLayer.setState(
      filteredCodes,
      selectedUnit?.code || null,
      hoveredUnit?.unit.code || null,
      colorMode
    );
  }, [
    filteredCodes,
    selectedUnit,
    hoveredUnit?.unit.code,
    colorMode,
    maxFloorByBuilding,
    mapReady,
  ]);

  // Smooth flyTo when clicking a unit
  const lastSelectedCodeRef = useRef<string | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const code = selectedUnit?.code || null;
    if (code && code !== lastSelectedCodeRef.current && selectedUnit) {
      map.flyTo({
        center: selectedUnit.center,
        zoom: Math.max(map.getZoom(), 17.8),
        pitch: is3DMode ? 56 : 0,
        duration: 700,
        essential: true,
      });
    }
    lastSelectedCodeRef.current = code;
  }, [selectedUnit, mapReady, is3DMode]);

  // Guided Tour camera steps
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !tourOpen || tourStops.length === 0) return;
    const stop = tourStops[tourIdx];
    if (!stop) return;
    setIs3DMode(true);
    map.flyTo({
      center: stop.center,
      zoom: stop.zoom,
      pitch: stop.pitch,
      bearing: stop.bearing,
      duration: 1400,
      essential: true,
    });
  }, [tourOpen, tourIdx, tourStops, mapReady]);

  useEffect(() => {
    if (!tourOpen || !tourPlaying || tourStops.length === 0) return;
    const timer = window.setInterval(() => {
      setTourIdx((prev) => (prev + 1) % tourStops.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [tourOpen, tourPlaying, tourStops.length]);

  const handleToggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        return;
      }
      if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
        return;
      }
    } catch {
      // Blocked inside iOS Safari or iframe -> open in new tab
    }
    window.open(window.location.href, '_blank', 'noopener,noreferrer');
  };

  const handleToggle3D = () => {
    const map = mapRef.current;
    if (!map) return;
    const next = !is3DMode;
    setIs3DMode(next);
    map.easeTo({
      pitch: next ? config.map_pitch ?? 52 : 0,
      bearing: next ? config.map_bearing ?? -12 : 0,
      duration: 550,
    });
  };

  const handleResetView = () => {
    const map = mapRef.current;
    if (!map) return;
    setTourOpen(false);
    setTourPlaying(false);
    setIs3DMode(true);
    onSelectUnit(null);
    map.flyTo({
      center: config.map_center,
      zoom: config.map_zoom || 15.8,
      pitch: config.map_pitch ?? 52,
      bearing: config.map_bearing ?? -12,
      duration: 800,
    });
  };

  const handleCycleColorMode = () => {
    setColorMode((prev) => (prev === 'type' ? 'status' : prev === 'status' ? 'arch' : 'type'));
  };

  const handleToggleTour = () => {
    if (tourStops.length === 0) return;
    if (!tourOpen) {
      setTourIdx(0);
      setTourOpen(true);
      setTourPlaying(true);
    } else {
      setTourOpen(false);
      setTourPlaying(false);
    }
  };

  return (
    <div className="relative w-full h-full bg-slate-200 select-none">
      <div ref={containerRef} className="w-full h-full" />

      {/* Hover Tooltip */}
      {hoveredUnit && hoveredUnit.unit.code !== selectedUnit?.code && (
        <div
          className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full pb-2.5"
          style={{ left: hoveredUnit.x, top: hoveredUnit.y }}
        >
          <div className="rounded-xl bg-slate-900/95 px-3 py-2 text-xs text-white shadow-xl backdrop-blur-sm border border-white/15 whitespace-nowrap">
            <div className="flex items-center gap-2 font-bold">
              <span>{hoveredUnit.unit.code}</span>
              <span className="text-[11px] font-medium text-amber-300">
                {hoveredUnit.unit.type}
              </span>
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: STATUS_META[hoveredUnit.unit.status].color }}
              />
            </div>
            <div className="mt-0.5 text-[11px] text-slate-200">
              {hoveredUnit.unit.area} • {hoveredUnit.unit.direction}
              {hoveredUnit.unit.street ? ` • ${hoveredUnit.unit.street}` : ''}
            </div>
            <div className="mt-0.5 text-[11px] font-semibold text-emerald-300">
              {config.price_mode === 'show_price'
                ? hoveredUnit.unit.price
                : 'Bấm để nhận bảng giá & Check căn'}
            </div>
          </div>
        </div>
      )}

      {/* Right Utility Controls */}
      <div className="absolute right-3 bottom-24 md:bottom-11 z-10 flex flex-col gap-1.5">
        <button
          type="button"
          onClick={handleToggle3D}
          title="Chuyển 2D / 3D"
          className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold shadow-lg border transition ${
            is3DMode
              ? 'bg-blue-600 text-white border-blue-600 hover:bg-blue-700'
              : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Layers className="h-4 w-4" />
          <span>{is3DMode ? '3D' : '2D'}</span>
        </button>

        <button
          type="button"
          onClick={handleCycleColorMode}
          title="Đổi chế độ tô màu nhà 3D (Loại hình / Giỏ hàng / Kiến trúc)"
          className="flex items-center gap-1.5 rounded-xl bg-white/95 px-3 py-2 text-xs font-bold text-slate-700 shadow-lg border border-slate-200 hover:bg-white hover:text-blue-600 transition"
        >
          <Palette className="h-4 w-4 text-orange-500" />
          <span className="hidden sm:inline">{COLOR_MODE_LABELS[colorMode]}</span>
        </button>

        {tourStops.length > 0 && (
          <button
            type="button"
            onClick={handleToggleTour}
            title="Tour bay giới thiệu 3D tự động"
            className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold shadow-lg border transition ${
              tourOpen
                ? 'bg-amber-500 text-white border-amber-500'
                : 'bg-white/95 text-slate-700 border-slate-200 hover:bg-white hover:text-amber-600'
            }`}
          >
            <Play className="h-4 w-4 fill-current" />
            <span className="hidden sm:inline">Tour 3D</span>
          </button>
        )}

        {config.overlay_2d_image && (
          <button
            type="button"
            onClick={() => setShowCadastre((v) => !v)}
            title="Bật / tắt lớp mặt bằng phân lô 1/500 gốc"
            className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold shadow-lg border transition ${
              showCadastre
                ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700'
                : 'bg-white/95 text-slate-700 border-slate-200 hover:bg-white'
            }`}
          >
            <MapIcon className="h-4 w-4" />
            <span className="hidden sm:inline">Nền 1/500</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleResetView}
          title="Về góc nhìn toàn dự án"
          className="flex items-center gap-1.5 rounded-xl bg-white/95 px-3 py-2 text-xs font-semibold text-slate-700 shadow-lg border border-slate-200 hover:bg-white hover:text-blue-600 transition"
        >
          <RotateCcw className="h-4 w-4" />
          <span className="hidden sm:inline">Toàn khu</span>
        </button>

        <button
          type="button"
          onClick={handleToggleFullscreen}
          title={isIframe ? 'Mở toàn màn hình / Tab mới' : 'Toàn màn hình'}
          className="flex items-center gap-1.5 rounded-xl bg-white/95 px-3 py-2 text-xs font-semibold text-slate-700 shadow-lg border border-slate-200 hover:bg-white hover:text-blue-600 transition"
        >
          {isFullscreen ? (
            <Minimize2 className="h-4 w-4" />
          ) : isIframe ? (
            <ExternalLink className="h-4 w-4" />
          ) : (
            <Maximize2 className="h-4 w-4" />
          )}
        </button>
      </div>

      {/* Guided Tour Storyboard Pill */}
      {tourOpen && tourStops[tourIdx] && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 w-[92%] max-w-md rounded-2xl bg-slate-900/95 p-3.5 text-white shadow-2xl border border-white/15 backdrop-blur-md">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                Tour tham quan {tourIdx + 1}/{tourStops.length}
              </div>
              <div className="text-sm font-bold leading-snug mt-0.5">
                {tourStops[tourIdx].title}
              </div>
              <div className="text-[11px] text-slate-300 mt-0.5">
                {tourStops[tourIdx].subtitle}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setTourOpen(false);
                setTourPlaying(false);
              }}
              className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-white/10 pt-2">
            <button
              type="button"
              onClick={() => {
                setTourPlaying(false);
                setTourIdx((prev) => (prev - 1 + tourStops.length) % tourStops.length);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-xs font-semibold hover:bg-white/20"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Lùi
            </button>

            <button
              type="button"
              onClick={() => setTourPlaying((p) => !p)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-amber-400"
            >
              {tourPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{tourPlaying ? 'Dừng' : 'Tiếp tục'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setTourPlaying(false);
                setTourIdx((prev) => (prev + 1) % tourStops.length);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-xs font-semibold hover:bg-white/20"
            >
              Tiếp
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Compact Bottom-Left Onboarding Card (Greathouse style, dismissible) */}
      {showGuideCard && !selectedUnit && !tourOpen && (
        <div className="hidden md:block absolute left-14 bottom-14 z-10 w-60 rounded-2xl bg-white/95 p-3 shadow-xl border border-slate-200/90 backdrop-blur-md">
          <div className="flex items-start justify-between gap-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {config.project_name}
            </div>
            <button
              type="button"
              onClick={() => setShowGuideCard(false)}
              className="text-[11px] font-semibold text-slate-400 hover:text-slate-600"
            >
              Bỏ qua
            </button>
          </div>
          <div className="mt-0.5 text-sm font-extrabold text-slate-900">Chọn lô của anh chị</div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-xl font-black text-blue-600">{units.length.toLocaleString('vi-VN')}</span>
            <span className="text-[11px] text-slate-600 leading-tight">lô liền kề, shophouse &amp; biệt thự</span>
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500 leading-snug">
            Bấm trực tiếp vào từng căn để xem diện tích, mặt đường, lộ giới &amp; nhận bảng giá chi tiết.
          </p>
        </div>
      )}

      {/* Legend Pill (changes automatically between Product Type colors & Inventory Status colors) */}
      {!tourOpen && (
        <div className="pointer-events-none absolute left-14 bottom-4 z-10 hidden sm:flex items-center gap-3 rounded-xl bg-white/95 px-3 py-1.5 text-[11px] font-semibold text-slate-700 shadow-md border border-slate-200/90 backdrop-blur-sm">
          {colorMode === 'status' ? (
            <>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#22c55e]" />
                Còn hàng
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#f59e0b]" />
                Đã cọc
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#94a3b8]" />
                Đã bán
              </span>
            </>
          ) : colorMode === 'arch' ? (
            <>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#3f3f46]" />
                Mái ngói Liền kề
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#1e3a5f]" />
                Mái Shophouse
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#7c2d12]" />
                Mái Biệt thự
              </span>
            </>
          ) : (
            <>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#facc15] border border-amber-500" />
                Nhà liền kề
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#2563eb]" />
                Shophouse
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#8b5cf6]" />
                BT Song lập
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#f43f5e]" />
                BT Đơn lập
              </span>
            </>
          )}
          <span className="flex items-center gap-1.5 border-l border-slate-200 pl-2">
            <span className="h-2.5 w-2.5 rounded-full bg-[#dc2626]" />
            Đang chọn
          </span>
        </div>
      )}
    </div>
  );
};
