import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import maplibregl, { GeoJSONSource, MapLayerMouseEvent } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BoxSelect,
  Check,
  Hand,
  MousePointerClick,
  RotateCcw,
  RotateCw,
  Save,
  Search,
  Undo2,
  X,
} from 'lucide-react';
import {
  GeoJsonLotPatch,
  ProjectConfig,
  UnitGeoJsonCollection,
  UnitGeoJsonFeature,
} from '../types';
import {
  apiSaveGeojsonPatches,
  computePolygonCenter,
  transformGeoJsonSelection,
} from '../services/storageService';

interface PositionEditorProps {
  projectId: string;
  config: ProjectConfig;
  geojson: UnitGeoJsonCollection;
  onGeojsonSaved: (nextGeojson: UnitGeoJsonCollection) => void;
  onNotify: (notice: { type: 'success' | 'error'; text: string }) => void;
}

type SelectMode = 'row' | 'single' | 'box';

function collectConnectedRowCodes(
  features: UnitGeoJsonFeature[],
  clickedCode: string
): string[] {
  const start = features.find((f) => String(f.properties.code || '') === clickedCode);
  if (!start) return [clickedCode];

  const bld = String(start.properties.building || '');
  const street = String(start.properties.street || '');
  const isVilla = String(start.properties.type || '').toLowerCase().includes('biệt thự');
  const maxStepMeters = isVilla ? 22.0 : 15.5;

  const candidates = features.filter(
    (f) =>
      String(f.properties.building || '') === bld &&
      String(f.properties.street || '') === street
  );
  const centers = candidates.map((f) => computePolygonCenter(f.geometry.coordinates));
  const startIdx = candidates.findIndex((f) => String(f.properties.code || '') === clickedCode);
  if (startIdx === -1) return [clickedCode];

  const visited = new Set<number>([startIdx]);
  const queue: number[] = [startIdx];
  const result: string[] = [String(candidates[startIdx].properties.code || '')];

  while (queue.length > 0) {
    const u = queue.shift()!;
    const cu = centers[u];
    for (let v = 0; v < candidates.length; v++) {
      if (visited.has(v)) continue;
      const cv = centers[v];
      const dxM = (cu[0] - cv[0]) * 103500;
      const dyM = (cu[1] - cv[1]) * 110700;
      if (Math.hypot(dxM, dyM) <= maxStepMeters) {
        visited.add(v);
        queue.push(v);
        result.push(String(candidates[v].properties.code || ''));
      }
    }
  }
  return result;
}

const ALL_SRC = 'pos-editor-all';
const SEL_SRC = 'pos-editor-sel';
const OVERLAY_SRC = 'pos-editor-overlay';

export const PositionEditor: React.FC<PositionEditorProps> = ({
  projectId,
  config,
  geojson,
  onGeojsonSaved,
  onNotify,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [mapReady, setMapReady] = useState(false);

  const [draftGeojson, setDraftGeojson] = useState<UnitGeoJsonCollection>(geojson);
  const draftRef = useRef(draftGeojson);
  draftRef.current = draftGeojson;

  const [history, setHistory] = useState<UnitGeoJsonCollection[]>([]);
  const [dirtyCodes, setDirtyCodes] = useState<Set<string>>(new Set());
  const [selectedCodes, setSelectedCodes] = useState<Set<string>>(new Set());
  const selectedRef = useRef(selectedCodes);
  selectedRef.current = selectedCodes;

  const [selectMode, setSelectMode] = useState<SelectMode>('row');
  const selectModeRef = useRef(selectMode);
  selectModeRef.current = selectMode;

  const [stepM, setStepM] = useState<number>(1.0);
  const [zoneJump, setZoneJump] = useState<string>('all');
  const [searchCode, setSearchCode] = useState('');
  const [saving, setSaving] = useState(false);

  // Box-select UI state
  const [boxRect, setBoxRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const dragStateRef = useRef<{
    kind: 'none' | 'move' | 'box';
    startPoint: { x: number; y: number };
    startLngLat: [number, number];
    baseGeojson: UnitGeoJsonCollection;
    moved: boolean;
  }>({
    kind: 'none',
    startPoint: { x: 0, y: 0 },
    startLngLat: [0, 0],
    baseGeojson: geojson,
    moved: false,
  });

  // Sync when switching project cleanly
  useEffect(() => {
    setDraftGeojson(geojson);
    setHistory([]);
    setDirtyCodes(new Set());
    setSelectedCodes(new Set());
  }, [geojson, projectId]);

  const zones = useMemo(
    () => Array.from(new Set(draftGeojson.features.map((f) => String(f.properties.building || '')).filter(Boolean))),
    [draftGeojson]
  );

  const selectedSummary = useMemo(() => {
    const picked = draftGeojson.features.filter((f) => selectedCodes.has(String(f.properties.code || '')));
    if (picked.length === 0) return null;
    const first = picked[0].properties;
    const streets = Array.from(new Set(picked.map((p) => String(p.properties.street || '')).filter(Boolean)));
    const avgW = picked.reduce((acc, p) => acc + (Number(p.properties.lot_width_m) || 5), 0) / picked.length;
    const avgD = picked.reduce((acc, p) => acc + (Number(p.properties.lot_depth_m) || 9), 0) / picked.length;
    const avgA = picked.reduce((acc, p) => acc + (Number(p.properties.angle_deg) || 0), 0) / picked.length;
    return {
      count: picked.length,
      building: String(first.building || ''),
      streetLabel: streets.length === 1 ? streets[0] : `${streets.length} tuyến đường`,
      sampleCode: String(first.code || ''),
      avgW: Number(avgW.toFixed(2)),
      avgD: Number(avgD.toFixed(2)),
      avgAngle: Number(avgA.toFixed(1)),
    };
  }, [draftGeojson, selectedCodes]);

  const pushHistory = useCallback((snapshot: UnitGeoJsonCollection) => {
    setHistory((prev) => [...prev.slice(-24), snapshot]);
  }, []);

  const markChanged = useCallback((codes: string[]) => {
    if (codes.length === 0) return;
    setDirtyCodes((prev) => {
      const next = new Set(prev);
      codes.forEach((c) => next.add(c));
      return next;
    });
  }, []);

  const applyTransform = useCallback(
    (opts: Parameters<typeof transformGeoJsonSelection>[2], recordHistory = true) => {
      if (selectedRef.current.size === 0) return;
      if (recordHistory) pushHistory(draftRef.current);
      const { nextGeojson, changedCodes } = transformGeoJsonSelection(draftRef.current, selectedRef.current, opts);
      setDraftGeojson(nextGeojson);
      markChanged(changedCodes);
    },
    [pushHistory, markChanged]
  );

  const handleUndo = useCallback(() => {
    setHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setDraftGeojson(last);
      return prev.slice(0, -1);
    });
  }, []);

  const syncMapSources = useCallback(
    (data: UnitGeoJsonCollection, sel: Set<string>) => {
      const map = mapRef.current;
      if (!map || !mapReady) return;
      const allSrc = map.getSource(ALL_SRC) as GeoJSONSource | undefined;
      const selSrc = map.getSource(SEL_SRC) as GeoJSONSource | undefined;
      if (allSrc) {
        allSrc.setData({
          type: 'FeatureCollection',
          features: data.features.filter((f) => !sel.has(String(f.properties.code || ''))),
        } as unknown as GeoJSON.FeatureCollection);
      }
      if (selSrc) {
        selSrc.setData({
          type: 'FeatureCollection',
          features: data.features.filter((f) => sel.has(String(f.properties.code || ''))),
        } as unknown as GeoJSON.FeatureCollection);
      }
    },
    [mapReady]
  );

  // Initialize flat 2D MapLibre canvas
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: 'https://tiles.openfreemap.org/styles/positron',
      center: config.map_center,
      zoom: Math.max(16, config.map_zoom || 15.8),
      pitch: 0,
      maxPitch: 0,
      bearing: 0,
      dragRotate: false,
      pitchWithRotate: false,
      antialias: true,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-left');

    map.on('load', () => {
      const editorOverlay = config.overlay_2d_image || config.overlay_image;
      const editorCoords = config.overlay_2d_coords || config.overlay_coords;
      if (editorOverlay && editorCoords) {
        map.addSource(OVERLAY_SRC, {
          type: 'image',
          url: editorOverlay,
          coordinates: editorCoords,
        });
        map.addLayer({
          id: 'pos-editor-overlay-layer',
          type: 'raster',
          source: OVERLAY_SRC,
          paint: { 'raster-opacity': 0.96, 'raster-fade-duration': 0 },
        });
      }

      map.addSource(ALL_SRC, {
        type: 'geojson',
        data: draftRef.current as unknown as GeoJSON.FeatureCollection,
      });
      map.addSource(SEL_SRC, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'editor-lots-fill',
        type: 'fill',
        source: ALL_SRC,
        paint: { 'fill-color': '#fef08a', 'fill-opacity': 0.22 },
      });
      map.addLayer({
        id: 'editor-lots-line',
        type: 'line',
        source: ALL_SRC,
        paint: { 'line-color': '#f97316', 'line-width': 1.2, 'line-opacity': 0.85 },
      });

      map.addLayer({
        id: 'editor-selected-fill',
        type: 'fill',
        source: SEL_SRC,
        paint: { 'fill-color': '#ef4444', 'fill-opacity': 0.45 },
      });
      map.addLayer({
        id: 'editor-selected-line',
        type: 'line',
        source: SEL_SRC,
        paint: { 'line-color': '#b91c1c', 'line-width': 2.2 },
      });

      // Selection click handler
      map.on('click', (e: MapLayerMouseEvent) => {
        if (dragStateRef.current.moved) {
          dragStateRef.current.moved = false;
          return;
        }
        if (selectModeRef.current === 'box') return;

        const hits = map.queryRenderedFeatures(e.point, {
          layers: ['editor-selected-fill', 'editor-lots-fill'],
        });
        if (hits.length === 0) {
          if (!e.originalEvent.shiftKey) setSelectedCodes(new Set());
          return;
        }

        const props = hits[0].properties || {};
        const code = String(props.code || '');

        let groupCodes: string[] = [code];
        if (selectModeRef.current === 'row' && !e.originalEvent.altKey) {
          groupCodes = collectConnectedRowCodes(draftRef.current.features, code);
        }

        setSelectedCodes((prev) => {
          const next = e.originalEvent.shiftKey ? new Set(prev) : new Set<string>();
          const allSelected = groupCodes.every((c) => next.has(c));
          if (e.originalEvent.shiftKey && allSelected) {
            groupCodes.forEach((c) => next.delete(c));
          } else {
            groupCodes.forEach((c) => next.add(c));
          }
          return next;
        });
      });

      // Hover cursor feedback
      map.on('mousemove', (e: MapLayerMouseEvent) => {
        if (dragStateRef.current.kind !== 'none') return;
        if (selectModeRef.current === 'box') {
          map.getCanvas().style.cursor = 'crosshair';
          return;
        }
        const onSel = map.queryRenderedFeatures(e.point, { layers: ['editor-selected-fill'] });
        if (onSel.length > 0) {
          map.getCanvas().style.cursor = 'grab';
          return;
        }
        const onLot = map.queryRenderedFeatures(e.point, { layers: ['editor-lots-fill'] });
        map.getCanvas().style.cursor = onLot.length > 0 ? 'pointer' : '';
      });

      // Direct mouse drag on selected lots OR box-selection drag
      const canvas = map.getCanvas();
      const getLocalPoint = (ev: MouseEvent) => {
        const r = canvas.getBoundingClientRect();
        return { x: ev.clientX - r.left, y: ev.clientY - r.top };
      };

      const onMouseDown = (ev: MouseEvent) => {
        if (ev.button !== 0) return;
        const pt = getLocalPoint(ev);

        if (selectModeRef.current === 'box' || ev.shiftKey) {
          if (selectModeRef.current === 'box') {
            ev.preventDefault();
            map.dragPan.disable();
            dragStateRef.current = {
              kind: 'box',
              startPoint: pt,
              startLngLat: [0, 0],
              baseGeojson: draftRef.current,
              moved: false,
            };
            setBoxRect({ x: pt.x, y: pt.y, w: 0, h: 0 });
            return;
          }
        }

        const hits = map.queryRenderedFeatures([pt.x, pt.y], { layers: ['editor-selected-fill'] });
        if (hits.length > 0 && selectedRef.current.size > 0) {
          ev.preventDefault();
          map.dragPan.disable();
          const ll = map.unproject([pt.x, pt.y]);
          canvas.style.cursor = 'grabbing';
          dragStateRef.current = {
            kind: 'move',
            startPoint: pt,
            startLngLat: [ll.lng, ll.lat],
            baseGeojson: draftRef.current,
            moved: false,
          };
        }
      };

      const onMouseMove = (ev: MouseEvent) => {
        const st = dragStateRef.current;
        if (st.kind === 'none') return;
        const pt = getLocalPoint(ev);

        if (Math.hypot(pt.x - st.startPoint.x, pt.y - st.startPoint.y) > 2) {
          st.moved = true;
        }

        if (st.kind === 'box') {
          setBoxRect({
            x: Math.min(pt.x, st.startPoint.x),
            y: Math.min(pt.y, st.startPoint.y),
            w: Math.abs(pt.x - st.startPoint.x),
            h: Math.abs(pt.y - st.startPoint.y),
          });
          return;
        }

        if (st.kind === 'move') {
          const curLl = map.unproject([pt.x, pt.y]);
          const refLat = st.startLngLat[1];
          const mLon = 111320 * Math.cos((refLat * Math.PI) / 180);
          const mLat = 110574;
          const dEastM = (curLl.lng - st.startLngLat[0]) * mLon;
          const dNorthM = (curLl.lat - st.startLngLat[1]) * mLat;

          const { nextGeojson } = transformGeoJsonSelection(st.baseGeojson, selectedRef.current, {
            dEastM,
            dNorthM,
          });
          draftRef.current = nextGeojson;
          const selSrc = map.getSource(SEL_SRC) as GeoJSONSource | undefined;
          if (selSrc) {
            selSrc.setData({
              type: 'FeatureCollection',
              features: nextGeojson.features.filter((f) => selectedRef.current.has(String(f.properties.code || ''))),
            } as unknown as GeoJSON.FeatureCollection);
          }
        }
      };

      const onMouseUp = (ev: MouseEvent) => {
        const st = dragStateRef.current;
        if (st.kind === 'none') return;
        map.dragPan.enable();
        canvas.style.cursor = '';

        if (st.kind === 'box') {
          const pt = getLocalPoint(ev);
          const x1 = Math.min(pt.x, st.startPoint.x);
          const x2 = Math.max(pt.x, st.startPoint.x);
          const y1 = Math.min(pt.y, st.startPoint.y);
          const y2 = Math.max(pt.y, st.startPoint.y);
          setBoxRect(null);
          if (x2 - x1 > 5 && y2 - y1 > 5) {
            const nw = map.unproject([x1, y1]);
            const se = map.unproject([x2, y2]);
            const minLon = Math.min(nw.lng, se.lng);
            const maxLon = Math.max(nw.lng, se.lng);
            const minLat = Math.min(nw.lat, se.lat);
            const maxLat = Math.max(nw.lat, se.lat);
            const inside = draftRef.current.features
              .filter((f) => {
                const [lo, la] = computePolygonCenter(f.geometry.coordinates);
                return lo >= minLon && lo <= maxLon && la >= minLat && la <= maxLat;
              })
              .map((f) => String(f.properties.code || ''));
            setSelectedCodes(new Set(inside));
          }
        } else if (st.kind === 'move' && st.moved) {
          pushHistory(st.baseGeojson);
          setDraftGeojson(draftRef.current);
          markChanged(Array.from(selectedRef.current));
        }

        dragStateRef.current.kind = 'none';
      };

      canvas.addEventListener('mousedown', onMouseDown);
      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);

      (map as unknown as { _cleanupEditor?: () => void })._cleanupEditor = () => {
        canvas.removeEventListener('mousedown', onMouseDown);
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
      };

      setMapReady(true);
    });

    mapRef.current = map;

    return () => {
      (map as unknown as { _cleanupEditor?: () => void })._cleanupEditor?.();
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    syncMapSources(draftGeojson, selectedCodes);
  }, [draftGeojson, selectedCodes, syncMapSources]);

  const handleZoneJump = (zone: string) => {
    setZoneJump(zone);
    const map = mapRef.current;
    if (!map) return;
    if (zone === 'all') {
      map.flyTo({ center: config.map_center, zoom: 15.6, duration: 600 });
      return;
    }
    const pts = draftGeojson.features.filter((f) => String(f.properties.building || '') === zone);
    if (pts.length > 0) {
      let sumLon = 0;
      let sumLat = 0;
      pts.forEach((p) => {
        const [lo, la] = computePolygonCenter(p.geometry.coordinates);
        sumLon += lo;
        sumLat += la;
      });
      map.flyTo({ center: [sumLon / pts.length, sumLat / pts.length], zoom: 17.2, duration: 650 });
    }
  };

  const handleSearchCode = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchCode.trim().toLowerCase();
    if (!q) return;
    const found: UnitGeoJsonFeature | undefined = draftGeojson.features.find(
      (f) => String(f.properties.code || '').toLowerCase() === q
    ) || draftGeojson.features.find((f) => String(f.properties.code || '').toLowerCase().includes(q));

    if (!found) {
      onNotify({ type: 'error', text: `Không tìm thấy mã lô "${searchCode}".` });
      return;
    }
    const code = String(found.properties.code || '');
    const c = computePolygonCenter(found.geometry.coordinates);
    setSelectedCodes(new Set([code]));
    mapRef.current?.flyTo({ center: c, zoom: 18.2, duration: 600 });
  };

  const handleSavePositions = async () => {
    if (dirtyCodes.size === 0) return;
    setSaving(true);
    try {
      const patches: GeoJsonLotPatch[] = [];
      draftGeojson.features.forEach((f) => {
        const code = String(f.properties.code || '');
        if (dirtyCodes.has(code)) {
          patches.push({
            code,
            coordinates: f.geometry.coordinates,
            lot_width_m: Number(f.properties.lot_width_m) || 5,
            lot_depth_m: Number(f.properties.lot_depth_m) || 9,
            angle_deg: Number(f.properties.angle_deg) || 0,
          });
        }
      });

      const res = await apiSaveGeojsonPatches(projectId, patches, draftGeojson);
      setDirtyCodes(new Set());
      onGeojsonSaved(draftGeojson);
      onNotify({ type: 'success', text: res.message });
    } catch (err) {
      onNotify({ type: 'error', text: err instanceof Error ? err.message : 'Lỗi lưu vị trí.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl bg-white shadow-sm border border-slate-200 overflow-hidden">
      {/* Editor Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-white p-1 border border-slate-200 shadow-xs text-xs font-semibold">
            <button
              type="button"
              onClick={() => setSelectMode('row')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 transition ${
                selectMode === 'row' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Hand className="h-3.5 w-3.5" />
              <span>Chọn 1 hàng</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectMode('single')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 transition ${
                selectMode === 'single' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <MousePointerClick className="h-3.5 w-3.5" />
              <span>Chọn 1 lô</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectMode('box')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 transition ${
                selectMode === 'box' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <BoxSelect className="h-3.5 w-3.5" />
              <span>Khoanh chọn vùng</span>
            </button>
          </div>

          <select
            value={zoneJump}
            onChange={(e) => handleZoneJump(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
          >
            <option value="all">Tới nhanh phân khu...</option>
            {zones.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>

          <form onSubmit={handleSearchCode} className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchCode}
              onChange={(e) => setSearchCode(e.target.value)}
              placeholder="Tìm mã lô (Enter)..."
              className="w-40 rounded-xl border border-slate-200 bg-white py-1.5 pl-8 pr-2 text-xs"
            />
          </form>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={history.length === 0}
            onClick={handleUndo}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" />
            <span>Hoàn tác ({history.length})</span>
          </button>

          <button
            type="button"
            disabled={dirtyCodes.size === 0 || saving}
            onClick={handleSavePositions}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-40"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? 'Đang lưu...' : `Lưu vị trí lên Web (${dirtyCodes.size} lô)`}</span>
          </button>
        </div>
      </div>

      {/* Main Split: 2D Map + Control Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px]">
        <div className="relative h-[66vh] min-h-[480px] bg-slate-900">
          <div ref={containerRef} className="h-full w-full" />

          {boxRect && (
            <div
              className="pointer-events-none absolute border-2 border-dashed border-blue-500 bg-blue-500/15"
              style={{ left: boxRect.x, top: boxRect.y, width: boxRect.w, height: boxRect.h }}
            />
          )}

          <div className="pointer-events-none absolute bottom-3 right-3 rounded-xl bg-slate-950/85 px-3 py-2 text-[11px] text-white shadow backdrop-blur-sm max-w-sm">
            {selectMode === 'box'
              ? 'Kéo chuột trên bản đồ để khoanh vùng chọn các lô cần chỉnh.'
              : 'Click để chọn (màu đỏ), rồi nắm giữ trực tiếp lên lô màu đỏ kéo sang đúng ô đất trên mặt bằng.'}
          </div>
        </div>

        {/* Precision Control Panel */}
        <aside className="border-t lg:border-t-0 lg:border-l border-slate-200 bg-slate-50/70 p-4 space-y-4 overflow-y-auto max-h-[66vh]">
          {!selectedSummary ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-center space-y-2">
              <MousePointerClick className="h-7 w-7 text-blue-500 mx-auto" />
              <div className="text-xs font-bold text-slate-800">Chưa chọn lô nào</div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Hãy bấm vào bất kỳ ô lô nào bên bản đồ (hoặc dùng <b>Khoanh chọn vùng</b>) để bắt đầu kéo thả, xoay góc hoặc tăng giảm kích thước căn.
              </p>
            </div>
          ) : (
            <>
              <div className="rounded-2xl bg-white p-3.5 border border-slate-200 shadow-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-700 border border-red-200">
                      <Check className="h-3 w-3" /> Đang chọn {selectedSummary.count} lô
                    </div>
                    <h3 className="mt-1.5 text-sm font-bold text-slate-900">
                      {selectedSummary.count === 1 ? `Lô ${selectedSummary.sampleCode}` : selectedSummary.streetLabel}
                    </h3>
                    <p className="text-[11px] text-slate-500">{selectedSummary.building}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedCodes(new Set())}
                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                    title="Bỏ chọn"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Nudge Position */}
              <div className="rounded-2xl bg-white p-3.5 border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">Dịch vị trí từng bước</span>
                  <div className="flex gap-1">
                    {[0.5, 1, 2, 5].map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setStepM(s)}
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold border ${
                          stepM === s
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-slate-50 text-slate-600 border-slate-200'
                        }`}
                      >
                        {s}m
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5 max-w-[168px] mx-auto">
                  <div />
                  <button
                    type="button"
                    onClick={() => applyTransform({ dNorthM: stepM })}
                    className="flex items-center justify-center rounded-xl bg-slate-100 hover:bg-blue-600 hover:text-white py-2 text-slate-700 transition"
                    title={`Lên Bắc ${stepM}m`}
                  >
                    <ArrowUp className="h-4 w-4" />
                  </button>
                  <div />
                  <button
                    type="button"
                    onClick={() => applyTransform({ dEastM: -stepM })}
                    className="flex items-center justify-center rounded-xl bg-slate-100 hover:bg-blue-600 hover:text-white py-2 text-slate-700 transition"
                    title={`Sang Tây ${stepM}m`}
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <div className="flex items-center justify-center text-[10px] font-bold text-slate-400">
                    {stepM}m
                  </div>
                  <button
                    type="button"
                    onClick={() => applyTransform({ dEastM: stepM })}
                    className="flex items-center justify-center rounded-xl bg-slate-100 hover:bg-blue-600 hover:text-white py-2 text-slate-700 transition"
                    title={`Sang Đông ${stepM}m`}
                  >
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <div />
                  <button
                    type="button"
                    onClick={() => applyTransform({ dNorthM: -stepM })}
                    className="flex items-center justify-center rounded-xl bg-slate-100 hover:bg-blue-600 hover:text-white py-2 text-slate-700 transition"
                    title={`Xuống Nam ${stepM}m`}
                  >
                    <ArrowDown className="h-4 w-4" />
                  </button>
                  <div />
                </div>
              </div>

              {/* Rotate Group */}
              <div className="rounded-2xl bg-white p-3.5 border border-slate-200 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-800">Xoay hướng dãy</span>
                  <span className="font-mono text-[11px] text-slate-500">{selectedSummary.avgAngle}°</span>
                </div>
                <div className="grid grid-cols-6 gap-1">
                  {[-5, -1, -0.2, 0.2, 1, 5].map((deg) => (
                    <button
                      key={deg}
                      type="button"
                      onClick={() => applyTransform({ rotateDegDelta: deg })}
                      className="inline-flex items-center justify-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-blue-50 hover:border-blue-300"
                    >
                      {deg < 0 ? <RotateCcw className="h-2.5 w-2.5" /> : <RotateCw className="h-2.5 w-2.5" />}
                      {Math.abs(deg)}°
                    </button>
                  ))}
                </div>
              </div>

              {/* Resize Lot Footprint */}
              <div className="rounded-2xl bg-white p-3.5 border border-slate-200 space-y-3">
                <span className="block text-xs font-bold text-slate-800">Kích thước khối nhà (m)</span>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-600">Chiều rộng mặt tiền</span>
                    <span className="font-bold text-slate-900">{selectedSummary.avgW} m</span>
                  </div>
                  <div className="flex gap-1.5">
                    {[-0.5, -0.1, 0.1, 0.5].map((dw) => (
                      <button
                        key={dw}
                        type="button"
                        onClick={() => applyTransform({ scaleWidthDelta: dw })}
                        className="flex-1 rounded-lg border border-slate-200 bg-slate-50 py-1 text-[11px] font-bold text-slate-700 hover:bg-blue-50"
                      >
                        {dw > 0 ? `+${dw}` : dw}m
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-600">Chiều sâu nhà</span>
                    <span className="font-bold text-slate-900">{selectedSummary.avgD} m</span>
                  </div>
                  <input
                    type="range"
                    min={4}
                    max={22}
                    step={0.2}
                    value={selectedSummary.avgD}
                    onChange={(e) => applyTransform({ setDepthM: Number(e.target.value) }, true)}
                    className="w-full accent-blue-600"
                  />
                  <div className="flex gap-1.5">
                    {[-1, -0.5, 0.5, 1].map((dd) => (
                      <button
                        key={dd}
                        type="button"
                        onClick={() => applyTransform({ scaleDepthDelta: dd })}
                        className="flex-1 rounded-lg border border-slate-200 bg-slate-50 py-1 text-[11px] font-bold text-slate-700 hover:bg-blue-50"
                      >
                        {dd > 0 ? `+${dd}` : dd}m
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
};
