import React, { useMemo, useState } from 'react';
import {
  Building2,
  Filter,
  Search,
  Settings,
  X,
  ChevronDown,
  ChevronUp,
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
  const [mobileOpen, setMobileOpen] = useState(false);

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

  const stats = useMemo(() => {
    let available = 0;
    let booked = 0;
    let sold = 0;
    units.forEach((u) => {
      if (u.status === 'available') available++;
      else if (u.status === 'booked') booked++;
      else sold++;
    });
    return { total: units.length, available, booked, sold };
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
    <div className="pointer-events-none absolute top-3 left-3 right-3 z-20 flex flex-col gap-2">
      {/* Main Top Card */}
      <div className="pointer-events-auto flex flex-col gap-2.5 rounded-2xl bg-white/95 p-3 shadow-lg border border-slate-200/90 backdrop-blur-md">
        {/* Row 1: Project Header + Selector + Mobile Filter Toggle + Admin Link */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
              <Building2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                {projects.length > 1 ? (
                  <select
                    aria-label="Chọn dự án bản đồ 3D"
                    value={currentProjectId}
                    onChange={(e) => onSelectProject(e.target.value)}
                    className="max-w-[230px] sm:max-w-xs truncate rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-sm font-bold text-slate-900 focus:border-blue-500 focus:outline-none"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <h1 className="truncate text-sm sm:text-base font-bold text-slate-900">
                    {config.project_name}
                  </h1>
                )}
                <span className="hidden lg:inline-flex items-center rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 border border-blue-200">
                  Hiển thị {filteredCount}/{stats.total} căn
                </span>
              </div>
              {config.project_subtitle && (
                <p className="hidden sm:block truncate text-[11px] text-slate-500 mt-0.5">
                  {config.project_subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Desktop Quick Stats */}
            <div className="hidden xl:flex flex-wrap items-center justify-end gap-1.5 text-xs">
              {config.price_mode === 'contact_to_view' ? (
                buildingCounts.map(([bName, cnt]) => (
                  <button
                    key={bName}
                    type="button"
                    onClick={() =>
                      onChangeFilter({
                        ...filter,
                        building: filter.building === bName ? 'all' : bName,
                      })
                    }
                    className={`rounded-lg px-2 py-1 font-semibold border transition whitespace-nowrap ${
                      filter.building === bName
                        ? 'bg-orange-600 text-white border-orange-600'
                        : 'bg-orange-50 text-orange-800 border-orange-200 hover:bg-orange-100'
                    }`}
                  >
                    {bName.replace(/^Phân khu\s+/i, '')}: {cnt}
                  </button>
                ))
              ) : (
                <>
                  <span className="rounded-lg bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 border border-emerald-200">
                    Còn hàng: {stats.available}
                  </span>
                  <span className="rounded-lg bg-amber-50 px-2.5 py-1 font-semibold text-amber-700 border border-amber-200">
                    Đã cọc: {stats.booked}
                  </span>
                  <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-semibold text-slate-600 border border-slate-200">
                    Đã bán: {stats.sold}
                  </span>
                </>
              )}
            </div>

            {/* Mobile Filter Expand Button */}
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              className="md:hidden inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Filter className="h-3.5 w-3.5 text-blue-600" />
              <span>Lọc</span>
              {activeFilterCount > 0 && (
                <span className="rounded-full bg-blue-600 px-1.5 py-0.2 text-[10px] text-white">
                  {activeFilterCount}
                </span>
              )}
              {mobileOpen ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={onOpenAdmin}
              title="Quản trị Quỹ căn & Google Sheets (#/admin)"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:border-blue-300 hover:text-blue-600 transition"
            >
              <Settings className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Quản trị</span>
            </button>
          </div>
        </div>

        {/* Row 2: Filter Controls (always visible on md+, toggled on mobile) */}
        <div
          className={`${
            mobileOpen ? 'grid' : 'hidden md:grid'
          } grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 pt-1 border-t border-slate-100`}
        >
          {/* Search Input */}
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={filter.search}
              onChange={(e) => onChangeFilter({ ...filter, search: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && onSearchSubmit) {
                  e.preventDefault();
                  onSearchSubmit();
                }
              }}
              placeholder="Tìm mã lô, tên đường, phân khu (VD: HT4-85, TD7-24)..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-7 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
            />
            {filter.search && (
              <button
                type="button"
                onClick={() => onChangeFilter({ ...filter, search: '' })}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Building / Subdivision */}
          <select
            value={filter.building}
            onChange={(e) => onChangeFilter({ ...filter, building: e.target.value })}
            className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:bg-white focus:outline-none"
          >
            <option value="all">Tất cả phân khu / tòa ({buildings.length})</option>
            {buildings.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>

          {/* Type */}
          <select
            value={filter.type}
            onChange={(e) => onChangeFilter({ ...filter, type: e.target.value })}
            className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:bg-white focus:outline-none"
          >
            <option value="all">Tất cả loại hình</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          {/* Floor */}
          <select
            value={filter.floor}
            onChange={(e) => onChangeFilter({ ...filter, floor: e.target.value })}
            className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:bg-white focus:outline-none"
          >
            <option value="all">Tất cả tầng</option>
            {floors.map((f) => (
              <option key={f} value={String(f)}>
                Tầng {f}
              </option>
            ))}
          </select>

          {/* Available Only Toggle + Clear */}
          <div className="flex items-center justify-between gap-2">
            <label className="flex flex-1 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
              <input
                type="checkbox"
                checked={filter.onlyAvailable}
                onChange={(e) =>
                  onChangeFilter({ ...filter, onlyAvailable: e.target.checked })
                }
                className="h-3.5 w-3.5 rounded accent-emerald-600"
              />
              <span className="truncate">Chỉ còn hàng</span>
            </label>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={resetFilters}
                title="Xóa bộ lọc"
                className="rounded-xl border border-slate-200 px-2 py-1.5 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
