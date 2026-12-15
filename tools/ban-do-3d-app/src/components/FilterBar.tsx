import React, { useMemo, useState } from 'react';
import {
  Building2,
  Filter,
  MessageCircle,
  PhoneCall,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { FilterState, MergedUnit, ProjectConfig, ProjectSummary } from '../types';

interface FilterBarProps {
  projects: ProjectSummary[];
  currentProjectId: string;
  onSelectProject: (projectId: string) => void;
  config: ProjectConfig;
  units: MergedUnit[];
  filteredCount: number;
  filter: FilterState;
  onChangeFilter: (next: FilterState) => void;
  onSearchSubmit?: () => void;
  onOpenAdmin: () => void;
}

export const FilterBar: React.FC<FilterBarProps> = ({
  projects,
  currentProjectId,
  onSelectProject,
  config,
  units,
  filteredCount,
  filter,
  onChangeFilter,
  onSearchSubmit,
  onOpenAdmin,
}) => {
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

  const buildings = useMemo(
    () => Array.from(new Set(units.map((u) => u.building).filter(Boolean))),
    [units]
  );
  const types = useMemo(
    () => Array.from(new Set(units.map((u) => u.type).filter(Boolean))),
    [units]
  );
  const floors = useMemo(
    () =>
      Array.from(new Set(units.map((u) => u.floor)))
        .filter((f) => Number.isFinite(f))
        .sort((a, b) => a - b),
    [units]
  );

  const buildingCounts = useMemo(() => {
    const map = new Map<string, number>();
    units.forEach((u) => {
      if (u.building) map.set(u.building, (map.get(u.building) || 0) + 1);
    });
    return Array.from(map.entries());
  }, [units]);

  const activeFilterCount =
    (filter.search ? 1 : 0) +
    (filter.building !== 'all' ? 1 : 0) +
    (filter.type !== 'all' ? 1 : 0) +
    (filter.floor !== 'all' ? 1 : 0) +
    (filter.onlyAvailable ? 1 : 0);

  const resetFilters = () => {
    onChangeFilter({
      search: '',
      building: 'all',
      type: 'all',
      floor: 'all',
      onlyAvailable: false,
    });
  };

  return (
    <div className="pointer-events-none absolute top-3 left-3 right-3 z-20 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-2.5">
      {/* Top-Left: Compact Dark Brand Card + Search Pill (Greathouse style) */}
      <div className="pointer-events-auto flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2.5 rounded-2xl bg-slate-950/90 px-3 py-2 text-white shadow-xl border border-amber-400/30 backdrop-blur-md">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 shadow">
            <Building2 className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            {projects.length > 1 ? (
              <select
                aria-label="Chọn dự án bản đồ 3D"
                value={currentProjectId}
                onChange={(e) => onSelectProject(e.target.value)}
                className="max-w-[195px] truncate rounded-md bg-slate-900/90 pr-2 text-xs sm:text-sm font-extrabold text-amber-300 focus:outline-none cursor-pointer"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id} className="bg-slate-900 text-white">
                    {p.name}
                  </option>
                ))}
              </select>
            ) : (
              <h1 className="truncate text-xs sm:text-sm font-extrabold text-amber-300">
                {config.project_name}
              </h1>
            )}
            <div className="text-[10.5px] text-slate-300 font-medium">
              Bản đồ 3D • <span className="text-white font-bold">{filteredCount}/{units.length}</span> lô
            </div>
          </div>
        </div>

        {/* Search Input + Red Submit Pill */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (onSearchSubmit) onSearchSubmit();
          }}
          className="flex items-center rounded-2xl bg-white/95 p-1 shadow-xl border border-slate-200/90 backdrop-blur-md"
        >
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={filter.search}
              onChange={(e) => onChangeFilter({ ...filter, search: e.target.value })}
              placeholder="Tìm mã lô (VD: HT4-85, TD7-24)..."
              className="w-44 sm:w-56 bg-transparent py-1.5 pl-8 pr-6 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none"
            />
            {filter.search && (
              <button
                type="button"
                onClick={() => onChangeFilter({ ...filter, search: '' })}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="rounded-xl bg-red-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-red-700 transition"
          >
            Tìm
          </button>
        </form>
      </div>

      {/* Top-Right: Hotline/Zalo CTA + Compact Zone Pills + Filter Popover */}
      <div className="pointer-events-auto flex flex-col items-start lg:items-end gap-1.5 relative">
        <div className="flex flex-wrap items-center gap-1.5">
          {config.zalo_url && (
            <a
              href={config.zalo_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/95 px-3 py-1.5 text-xs font-extrabold text-blue-600 shadow-lg border border-slate-200 hover:bg-blue-50 transition"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span>Zalo</span>
            </a>
          )}

          {config.hotline && (
            <a
              href={`tel:${config.hotline.replace(/[^\d+]/g, '')}`}
              target="_top"
              className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3 py-1.5 text-xs font-extrabold text-white shadow-lg hover:bg-red-700 transition"
            >
              <PhoneCall className="h-3.5 w-3.5" />
              <span>{config.hotline}</span>
            </a>
          )}

          <button
            type="button"
            onClick={() => setFilterDrawerOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold shadow-lg border transition ${
              filterDrawerOpen || activeFilterCount > 0
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white/95 text-slate-700 border-slate-200 hover:bg-white'
            }`}
          >
            <Filter className="h-3.5 w-3.5" />
            <span>Bộ lọc</span>
            {activeFilterCount > 0 && (
              <span className="rounded-full bg-white text-blue-700 px-1.5 text-[10px] font-extrabold">
                {activeFilterCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenAdmin}
            title="Quản trị Quỹ căn & Chỉnh vị trí (#/admin)"
            className="inline-flex items-center gap-1 rounded-xl bg-white/95 px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-lg border border-slate-200 hover:border-blue-400 hover:text-blue-600 transition"
          >
            <Settings className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Quản trị</span>
          </button>
        </div>

        {/* Compact Zone Filter Pills Row */}
        {buildingCounts.length > 1 && (
          <div className="hidden md:flex flex-wrap items-center justify-end gap-1 max-w-2xl">
            {buildingCounts.map(([bName, cnt]) => {
              const active = filter.building === bName;
              return (
                <button
                  key={bName}
                  type="button"
                  onClick={() =>
                    onChangeFilter({
                      ...filter,
                      building: active ? 'all' : bName,
                    })
                  }
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold shadow border transition ${
                    active
                      ? 'bg-orange-600 text-white border-orange-500'
                      : 'bg-white/92 text-slate-800 border-slate-200/90 hover:bg-orange-50'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      active ? 'bg-white' : 'bg-orange-500'
                    }`}
                  />
                  <span>{bName.replace(/^Phân khu\s+/i, '')}</span>
                  <span className={`text-[10px] ${active ? 'text-orange-100' : 'text-slate-500'}`}>
                    {cnt}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Expandable Filter Dropdown Panel */}
        {filterDrawerOpen && (
          <div className="w-72 sm:w-80 rounded-2xl bg-white/98 p-3.5 shadow-2xl border border-slate-200 space-y-2.5 backdrop-blur-md">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="text-xs font-extrabold text-slate-800">Lọc chi tiết quỹ căn</span>
              <div className="flex items-center gap-2">
                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="text-[11px] font-bold text-red-600 hover:underline"
                  >
                    Xóa lọc
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFilterDrawerOpen(false)}
                  className="rounded-lg p-0.5 text-slate-400 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <select
                value={filter.building}
                onChange={(e) => onChangeFilter({ ...filter, building: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700"
              >
                <option value="all">Tất cả phân khu / tòa ({buildings.length})</option>
                {buildings.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>

              <select
                value={filter.type}
                onChange={(e) => onChangeFilter({ ...filter, type: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700"
              >
                <option value="all">Tất cả loại hình</option>
                {types.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              {floors.length > 1 && (
                <select
                  value={filter.floor}
                  onChange={(e) => onChangeFilter({ ...filter, floor: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700"
                >
                  <option value="all">Tất cả tầng</option>
                  {floors.map((f) => (
                    <option key={f} value={String(f)}>
                      Tầng {f}
                    </option>
                  ))}
                </select>
              )}

              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                <input
                  type="checkbox"
                  checked={filter.onlyAvailable}
                  onChange={(e) =>
                    onChangeFilter({ ...filter, onlyAvailable: e.target.checked })
                  }
                  className="h-3.5 w-3.5 rounded accent-emerald-600"
                />
                <span>Chỉ hiển thị căn còn hàng</span>
              </label>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
