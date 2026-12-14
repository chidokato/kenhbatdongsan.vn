import React, { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl, { FilterSpecification, GeoJSONSource, MapLayerMouseEvent } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Compass, ExternalLink, Layers, Map as MapIcon, Maximize2, Minimize2, RotateCcw } from 'lucide-react';
import { MergedUnit, ProjectConfig, UnitGeoJsonCollection } from '../types';
import { STATUS_META } from '../services/storageService';

interface Map3DProps {
  projectId: string;
  config: ProjectConfig;
  enrichedGeojson: UnitGeoJsonCollection;
  units: MergedUnit[];
  filteredCodes: Set<string>;
  selectedUnit: MergedUnit | null;
  onSelectUnit: (code: string | null) => void;
  isIframe: boolean;
}

const SOURCE_ID = 'units-source';
const EXTRUSION_LAYER_ID = 'units-extrusion';
const OUTLINE_LAYER_ID = 'units-outline';
const OVERLAY_SOURCE_ID = 'masterplan-overlay-source';
const OVERLAY_LAYER_ID = 'masterplan-overlay-layer';

export const Map3D: React.FC<Map3DProps> = ({
  projectId,
  config,
  enrichedGeojson,
  units,
  filteredCodes,
  selectedUnit,
  onSelectUnit,
  isIframe,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const hoveredIdRef = useRef<string | number | null>(null);
  const onSelectRef = useRef(onSelectUnit);
  onSelectRef.current = onSelectUnit;

  const [mapReady, setMapReady] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [is3DMode, setIs3DMode] = useState(true);
  const [showOverlay, setShowOverlay] = useState(true);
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

  // Max floor per building so Isolate Mode only hides upper floors on multi-floor buildings
  const maxFloorByBuilding = useMemo(() => {
    const m = new Map<string, number>();
    units.forEach((u) => {
      const prev = m.get(u.building) || 1;
      if (u.floor > prev) m.set(u.building, u.floor);
    });
    return m;
  }, [units]);

  // Add generateId so MapLibre feature-state works cleanly on hover
  const geojsonWithIds = useMemo(() => {
    return {
      ...enrichedGeojson,
      features: enrichedGeojson.features.map((feat, idx) => ({
        ...feat,
        id: idx + 1,
      })),
    };
  }, [enrichedGeojson]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Initialize MapLibre once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: 'https://tiles.openfreemap.org/styles/liberty',
      center: config.map_center,
      zoom: config.map_zoom || 16.4,
      pitch: config.map_pitch ?? 54,
      bearing: config.map_bearing ?? -18,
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

    map.on('load', () => {
      map.addSource(SOURCE_ID, {
        type: 'geojson',
        data: geojsonWithIds as unknown as GeoJSON.FeatureCollection,
      });

      map.addLayer({
        id: EXTRUSION_LAYER_ID,
        type: 'fill-extrusion',
        source: SOURCE_ID,
        paint: {
          'fill-extrusion-color': [
            'case',
            ['boolean', ['get', 'is_selected'], false],
            '#2563eb',
            ['boolean', ['feature-state', 'hover'], false],
            '#2563eb',
            ['==', ['get', 'status'], 'available'],
            '#22c55e',
            ['==', ['get', 'status'], 'booked'],
            '#f59e0b',
            ['==', ['get', 'status'], 'sold'],
            '#94a3b8',
            '#94a3b8',
          ],
          'fill-extrusion-base': ['coalesce', ['get', 'base_height'], 0],
          'fill-extrusion-height': ['coalesce', ['get', 'height'], 12],
          'fill-extrusion-opacity': 0.92,
          'fill-extrusion-vertical-gradient': true,
        },
      });

      map.addLayer({
        id: OUTLINE_LAYER_ID,
        type: 'line',
        source: SOURCE_ID,
        paint: {
          'line-color': [
            'case',
            ['boolean', ['get', 'is_selected'], false],
            '#1d4ed8',
            '#0f172a',
          ],
          'line-width': [
            'case',
            ['boolean', ['get', 'is_selected'], false],
            2.5,
            0.8,
          ],
          'line-opacity': 0.65,
        },
      });

      map.on('mousemove', EXTRUSION_LAYER_ID, (e: MapLayerMouseEvent) => {
        map.getCanvas().style.cursor = 'pointer';
        const feature = e.features?.[0];
        if (!feature) return;

        if (hoveredIdRef.current !== null && hoveredIdRef.current !== feature.id) {
          map.setFeatureState({ source: SOURCE_ID, id: hoveredIdRef.current }, { hover: false });
        }
        if (feature.id !== undefined) {
          hoveredIdRef.current = feature.id;
          map.setFeatureState({ source: SOURCE_ID, id: feature.id }, { hover: true });
        }

        const code = String(feature.properties?.code || '');
        const u = unitMapRef.current.get(code);
        if (u) {
          setHoveredUnit({
            unit: u,
            x: e.point.x,
            y: e.point.y,
          });
        }
      });

      map.on('mouseleave', EXTRUSION_LAYER_ID, () => {
        map.getCanvas().style.cursor = '';
        if (hoveredIdRef.current !== null) {
          map.setFeatureState({ source: SOURCE_ID, id: hoveredIdRef.current }, { hover: false });
          hoveredIdRef.current = null;
        }
        setHoveredUnit(null);
      });

      map.on('click', (e: MapLayerMouseEvent) => {
        const hits = map.queryRenderedFeatures(e.point, { layers: [EXTRUSION_LAYER_ID] });
        if (hits.length > 0) {
          const code = String(hits[0].properties?.code || '');
          onSelectRef.current(code || null);
        } else {
          onSelectRef.current(null);
        }
      });

      setMapReady(true);
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
    // Only init once; project updates handled below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recenter camera when switching project & sync calibrated masterplan overlay
  const lastProjectRef = useRef<string>(projectId);
  const lastOverlayKeyRef = useRef<string>('');
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const overlayKey =
      config.overlay_image && config.overlay_coords
        ? `${config.overlay_image}|${JSON.stringify(config.overlay_coords)}`
        : '';

    if (lastOverlayKeyRef.current !== overlayKey) {
      lastOverlayKeyRef.current = overlayKey;
      if (map.getLayer(OVERLAY_LAYER_ID)) map.removeLayer(OVERLAY_LAYER_ID);
      if (map.getSource(OVERLAY_SOURCE_ID)) map.removeSource(OVERLAY_SOURCE_ID);

      if (config.overlay_image && config.overlay_coords) {
        map.addSource(OVERLAY_SOURCE_ID, {
          type: 'image',
          url: config.overlay_image,
          coordinates: config.overlay_coords,
        });
        map.addLayer(
          {
            id: OVERLAY_LAYER_ID,
            type: 'raster',
            source: OVERLAY_SOURCE_ID,
            paint: {
              'raster-opacity': showOverlay ? 0.9 : 0,
              'raster-fade-duration': 200,
            },
          },
          EXTRUSION_LAYER_ID
        );
      }
    } else if (map.getLayer(OVERLAY_LAYER_ID)) {
      map.setPaintProperty(OVERLAY_LAYER_ID, 'raster-opacity', showOverlay ? 0.9 : 0);
    }

    if (lastProjectRef.current !== projectId) {
      lastProjectRef.current = projectId;
      setIs3DMode(true);
      map.flyTo({
        center: config.map_center,
        zoom: config.map_zoom || 16.4,
        pitch: config.map_pitch ?? 54,
        bearing: config.map_bearing ?? -18,
        duration: 900,
        essential: true,
      });
    }
  }, [projectId, config, mapReady, showOverlay]);

  // Sync GeoJSON data & Isolate Mode / Filter expression
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const src = map.getSource(SOURCE_ID) as GeoJSONSource | undefined;
    if (src) {
      src.setData(geojsonWithIds as unknown as GeoJSON.FeatureCollection);
    }

    // Build MapLibre filter expression:
    // 1) Filter bar match (keep selectedUnit visible if selected)
    const allowedCodes = Array.from(filteredCodes);
    if (selectedUnit && !filteredCodes.has(selectedUnit.code)) {
      allowedCodes.push(selectedUnit.code);
    }

    const codeFilter: FilterSpecification =
      allowedCodes.length > 0
        ? ['in', ['get', 'code'], ['literal', allowedCodes]]
        : ['==', ['get', 'code'], '__none__'];

    let finalFilter: FilterSpecification = codeFilter;

    // 2) Isolate Mode for multi-floor buildings: hide upper floors above selected floor
    if (selectedUnit) {
      const maxFloor = maxFloorByBuilding.get(selectedUnit.building) || 1;
      if (maxFloor > 1) {
        const floorCutFilter: FilterSpecification = [
          'any',
          ['!=', ['get', 'building'], selectedUnit.building],
          ['<=', ['get', 'floor'], selectedUnit.floor],
        ];
        finalFilter = ['all', codeFilter, floorCutFilter];
      }
    }

    map.setFilter(EXTRUSION_LAYER_ID, finalFilter);
    map.setFilter(OUTLINE_LAYER_ID, finalFilter);

    // 3) Isolate Mode opacity: selected=1, others=0.15; default=0.92
    if (selectedUnit) {
      map.setPaintProperty(EXTRUSION_LAYER_ID, 'fill-extrusion-opacity', [
        'case',
        ['==', ['get', 'code'], selectedUnit.code],
        1,
        0.15,
      ]);
      map.setPaintProperty(OUTLINE_LAYER_ID, 'line-opacity', [
        'case',
        ['==', ['get', 'code'], selectedUnit.code],
        1,
        0.15,
      ]);
    } else {
      map.setPaintProperty(EXTRUSION_LAYER_ID, 'fill-extrusion-opacity', 0.92);
      map.setPaintProperty(OUTLINE_LAYER_ID, 'line-opacity', 0.65);
    }
  }, [geojsonWithIds, filteredCodes, selectedUnit, maxFloorByBuilding, mapReady]);

  // Smooth flyTo when selecting a unit
  const lastSelectedCodeRef = useRef<string | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const code = selectedUnit?.code || null;
    if (code && code !== lastSelectedCodeRef.current && selectedUnit) {
      map.flyTo({
        center: selectedUnit.center,
        zoom: Math.max(map.getZoom(), 17.5),
        pitch: is3DMode ? 58 : 0,
        duration: 700,
        essential: true,
      });
    }
    lastSelectedCodeRef.current = code;
  }, [selectedUnit, mapReady, is3DMode]);

  const handleToggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        return;
      }
      const rootEl = document.documentElement;
      if (rootEl.requestFullscreen) {
        await rootEl.requestFullscreen();
        return;
      }
    } catch {
      // Blocked inside iOS Safari or restricted iframe -> fall through to open new tab
    }
    window.open(window.location.href, '_blank', 'noopener,noreferrer');
  };

  const handleToggle3D = () => {
    const map = mapRef.current;
    if (!map) return;
    const next = !is3DMode;
    setIs3DMode(next);
    map.easeTo({
      pitch: next ? config.map_pitch ?? 54 : 0,
      duration: 500,
    });
  };

  const handleResetView = () => {
    const map = mapRef.current;
    if (!map) return;
    setIs3DMode(true);
    onSelectUnit(null);
    map.flyTo({
      center: config.map_center,
      zoom: config.map_zoom || 16.4,
      pitch: config.map_pitch ?? 54,
      bearing: config.map_bearing ?? -18,
      duration: 800,
    });
  };

  return (
    <div className="relative w-full h-full bg-slate-200 select-none">
      <div ref={containerRef} className="w-full h-full" />

      {/* Hover Tooltip */}
      {hoveredUnit && hoveredUnit.unit.code !== selectedUnit?.code && (
        <div
          className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full pb-2 transition-transform duration-75"
          style={{ left: hoveredUnit.x, top: hoveredUnit.y }}
        >
          <div className="rounded-lg bg-slate-900/95 px-3 py-2 text-xs text-white shadow-xl backdrop-blur-sm border border-white/10 whitespace-nowrap">
            <div className="flex items-center gap-2 font-semibold">
              <span>{hoveredUnit.unit.code}</span>
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: STATUS_META[hoveredUnit.unit.status].color }}
              />
              <span className="text-[11px] font-normal text-slate-300">
                {STATUS_META[hoveredUnit.unit.status].label}
              </span>
            </div>
            <div className="mt-0.5 text-[11px] text-slate-200">
              {hoveredUnit.unit.price} • {hoveredUnit.unit.area} • {hoveredUnit.unit.direction}
            </div>
          </div>
        </div>
      )}

      {/* Top-right / Floating Map Utility Buttons */}
      <div className="absolute right-3 bottom-24 md:bottom-5 z-10 flex flex-col gap-2">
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
          <span className="hidden sm:inline">
            {isFullscreen ? 'Thu gọn' : 'Toàn màn hình'}
          </span>
        </button>

        {config.overlay_image && config.overlay_coords && (
          <button
            type="button"
            onClick={() => setShowOverlay((v) => !v)}
            title="Bật / tắt lớp ảnh mặt bằng 3D trên bản đồ"
            className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold shadow-lg border transition ${
              showOverlay
                ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700'
                : 'bg-white/95 text-slate-700 border-slate-200 hover:bg-white'
            }`}
          >
            <MapIcon className="h-4 w-4" />
            <span className="hidden sm:inline">Mặt bằng nền</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleToggle3D}
          title="Chuyển góc nhìn 2D / 3D"
          className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold shadow-lg border transition ${
            is3DMode
              ? 'bg-blue-600 text-white border-blue-600 hover:bg-blue-700'
              : 'bg-white/95 text-slate-700 border-slate-200 hover:bg-white'
          }`}
        >
          <Layers className="h-4 w-4" />
          <span>{is3DMode ? '3D' : '2D'}</span>
        </button>

        <button
          type="button"
          onClick={handleResetView}
          title="Về góc nhìn toàn dự án"
          className="flex items-center gap-1.5 rounded-xl bg-white/95 px-3 py-2 text-xs font-semibold text-slate-700 shadow-lg border border-slate-200 hover:bg-white hover:text-blue-600 transition"
        >
          <RotateCcw className="h-4 w-4" />
          <span className="hidden sm:inline">Toàn khu</span>
        </button>
      </div>

      {/* Color Legend Pill */}
      <div className="pointer-events-none absolute left-14 bottom-4 z-10 hidden sm:flex items-center gap-3 rounded-xl bg-white/92 px-3 py-1.5 text-[11px] font-medium text-slate-700 shadow-md border border-slate-200/80 backdrop-blur-sm">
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
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#2563eb]" />
          Đang chọn
        </span>
        <span className="text-slate-400 flex items-center gap-1 border-l border-slate-200 pl-2">
          <Compass className="h-3.5 w-3.5" />
          Click lô/căn để xem 3D
        </span>
      </div>
    </div>
  );
};
