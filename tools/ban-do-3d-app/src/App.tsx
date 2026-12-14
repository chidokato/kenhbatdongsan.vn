import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AdminPanel } from './components/AdminPanel';
import { FilterBar } from './components/FilterBar';
import { Map3D } from './components/Map3D';
import { UnitDetailPanel } from './components/UnitDetailPanel';
import {
  fetchProjectData,
  fetchProjects,
  mergeUnitsData,
} from './services/storageService';
import {
  FilterState,
  InventoryItem,
  ProjectConfig,
  ProjectSummary,
  UnitGeoJsonCollection,
} from './types';

function readInitialProjectFromUrl(available: ProjectSummary[]): string {
  const params = new URLSearchParams(window.location.search);
  const fromQuery = (params.get('project') || '').trim();
  if (fromQuery && available.some((p) => p.id === fromQuery)) {
    return fromQuery;
  }
  return available[0]?.id || 'vinhomes-king-park';
}

export function App() {
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(
    () => window.location.hash.startsWith('#/admin')
  );
  const isIframe = useMemo(() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  }, []);

  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [currentProjectId, setCurrentProjectId] = useState<string>('vinhomes-king-park');
  const [geojson, setGeojson] = useState<UnitGeoJsonCollection | null>(null);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [config, setConfig] = useState<ProjectConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterState>({
    search: '',
    building: 'all',
    type: 'all',
    floor: 'all',
    onlyAvailable: false,
  });

  useEffect(() => {
    const onHashChange = () => {
      setIsAdminRoute(window.location.hash.startsWith('#/admin'));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    let active = true;
    fetchProjects().then((list) => {
      if (!active) return;
      setProjects(list);
      const initialId = readInitialProjectFromUrl(list);
      setCurrentProjectId(initialId);
    });
    return () => {
      active = false;
    };
  }, []);

  const loadProject = useCallback(async (projId: string) => {
    if (!projId) return;
    setLoading(true);
    setError('');
    try {
      const data = await fetchProjectData(projId);
      setGeojson(data.geojson);
      setInventory(data.inventory);
      setConfig(data.config);
      setSelectedCode(null);
      setFilter({
        search: '',
        building: 'all',
        type: 'all',
        floor: 'all',
        onlyAvailable: false,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được dữ liệu dự án.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProject(currentProjectId);
  }, [currentProjectId, loadProject]);

  const handleSelectProject = (nextId: string) => {
    setCurrentProjectId(nextId);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('project', nextId);
      window.history.replaceState({}, '', url.toString());
    } catch {
      // Ignore inside restricted contexts
    }
  };

  const { units, enrichedGeojson } = useMemo(() => {
    if (!geojson) {
      return {
        units: [],
        enrichedGeojson: { type: 'FeatureCollection' as const, features: [] },
      };
    }
    return mergeUnitsData(geojson, inventory, selectedCode);
  }, [geojson, inventory, selectedCode]);

  const filteredCodes = useMemo(() => {
    const q = filter.search.trim().toLowerCase();
    const set = new Set<string>();
    units.forEach((u) => {
      if (
        q &&
        !u.code.toLowerCase().includes(q) &&
        !u.building.toLowerCase().includes(q) &&
        !u.note.toLowerCase().includes(q)
      ) {
        return;
      }
      if (filter.building !== 'all' && u.building !== filter.building) return;
      if (filter.type !== 'all' && u.type !== filter.type) return;
      if (filter.floor !== 'all' && String(u.floor) !== filter.floor) return;
      if (filter.onlyAvailable && u.status !== 'available') return;
      set.add(u.code);
    });
    return set;
  }, [units, filter]);

  const selectedUnit = useMemo(
    () => units.find((u) => u.code === selectedCode) || null,
    [units, selectedCode]
  );

  if (loading && !config) {
    return (
      <div className="flex h-[100dvh] w-full flex-col items-center justify-center bg-slate-900 text-white gap-3">
        <div className="h-9 w-9 animate-spin rounded-full border-4 border-blue-500 border-t-transparent" />
        <p className="text-sm font-medium text-slate-200">Đang khởi tạo bản đồ 3D...</p>
      </div>
    );
  }

  if (error || !config) {
    return (
      <div className="flex h-[100dvh] w-full flex-col items-center justify-center bg-slate-100 p-6 text-center">
        <p className="text-sm font-bold text-red-600">{error || 'Thiếu dữ liệu cấu hình.'}</p>
        <button
          type="button"
          onClick={() => loadProject(currentProjectId)}
          className="mt-3 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white"
        >
          Thử lại
        </button>
      </div>
    );
  }

  if (isAdminRoute && geojson) {
    return (
      <AdminPanel
        projects={projects}
        currentProjectId={currentProjectId}
        onSelectProject={handleSelectProject}
        config={config}
        geojson={geojson}
        units={units}
        inventory={inventory}
        onDataUpdated={(nextInv, nextCfg) => {
          setInventory(nextInv);
          if (nextCfg) setConfig(nextCfg);
        }}
        onGeojsonUpdated={(nextGeojson) => {
          setGeojson(nextGeojson);
        }}
        onExitAdmin={() => {
          window.location.hash = '#/';
        }}
      />
    );
  }

  return (
    <div className="w-full h-[100dvh] overflow-hidden relative bg-slate-200">
      <Map3D
        projectId={currentProjectId}
        config={config}
        enrichedGeojson={enrichedGeojson}
        units={units}
        filteredCodes={filteredCodes}
        selectedUnit={selectedUnit}
        onSelectUnit={setSelectedCode}
        onSelectZoneFilter={(zoneName) => {
          setFilter((prev) => ({
            ...prev,
            building: prev.building === zoneName ? 'all' : zoneName,
          }));
        }}
        isIframe={isIframe}
      />

      <FilterBar
        projects={projects}
        currentProjectId={currentProjectId}
        onSelectProject={handleSelectProject}
        config={config}
        units={units}
        filteredCount={filteredCodes.size}
        filter={filter}
        onChangeFilter={setFilter}
        onSearchSubmit={() => {
          const first = Array.from(filteredCodes)[0];
          if (first) setSelectedCode(first);
        }}
        onOpenAdmin={() => {
          window.location.hash = '#/admin';
        }}
      />

      <UnitDetailPanel
        projectId={currentProjectId}
        unit={selectedUnit}
        config={config}
        onClose={() => setSelectedCode(null)}
      />
    </div>
  );
}

export default App;
