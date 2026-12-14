import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  FileSpreadsheet,
  KeyRound,
  Layers,
  LogOut,
  Move,
  RefreshCw,
  Save,
  Search,
  Settings,
  Table2,
  Users,
  X,
} from 'lucide-react';
import {
  InventoryItem,
  LeadItem,
  MergedUnit,
  ProjectConfig,
  ProjectSummary,
  SheetParseResult,
  UnitGeoJsonCollection,
  UnitStatus,
} from '../types';
import { PositionEditor } from './PositionEditor';
import {
  STATUS_META,
  apiFetchSheetCsv,
  apiGetLeads,
  apiLogin,
  apiSaveConfig,
  apiSaveInventory,
  computeSheetDiff,
  exportInventoryToCsv,
  exportLeadsToCsv,
  getSavedToken,
  setSavedToken,
} from '../services/storageService';

interface AdminPanelProps {
  projects: ProjectSummary[];
  currentProjectId: string;
  onSelectProject: (projectId: string) => void;
  config: ProjectConfig;
  geojson: UnitGeoJsonCollection;
  units: MergedUnit[];
  inventory: InventoryItem[];
  onDataUpdated: (nextInventory: InventoryItem[], nextConfig?: ProjectConfig) => void;
  onGeojsonUpdated: (nextGeojson: UnitGeoJsonCollection) => void;
  onExitAdmin: () => void;
}

type AdminTab = 'inventory' | 'positions' | 'sheets' | 'leads' | 'config';
const PAGE_SIZE = 100;

export const AdminPanel: React.FC<AdminPanelProps> = ({
  projects,
  currentProjectId,
  onSelectProject,
  config,
  geojson,
  units,
  inventory,
  onDataUpdated,
  onGeojsonUpdated,
  onExitAdmin,
}) => {
  const [token, setToken] = useState<string>(() => getSavedToken());
  const [password, setPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  const [activeTab, setActiveTab] = useState<AdminTab>('inventory');
  const [draftInventory, setDraftInventory] = useState<InventoryItem[]>(inventory);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  // Sync local draft when switching project or external refresh if no unsaved edits
  React.useEffect(() => {
    setDraftInventory(inventory);
    setHasUnsavedChanges(false);
    setSelectedCodes(new Set());
    setSheetResult(null);
  }, [inventory, currentProjectId]);

  const [draftConfig, setDraftConfig] = useState<ProjectConfig>(config);
  React.useEffect(() => {
    setDraftConfig(config);
  }, [config, currentProjectId]);

  // Inventory table filters & pagination
  const [search, setSearch] = useState('');
  const [filterBuilding, setFilterBuilding] = useState('all');
  const [filterType, setFilterType] = useState('all');
  const [filterFloor, setFilterFloor] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [page, setPage] = useState(1);

  // Leads state
  const [leads, setLeads] = useState<LeadItem[]>([]);
  const [leadsLoading, setLeadsLoading] = useState(false);

  const loadLeads = React.useCallback(async () => {
    if (!token) return;
    setLeadsLoading(true);
    try {
      const list = await apiGetLeads(currentProjectId);
      setLeads(list);
    } catch {
      // ignore initial errors
    } finally {
      setLeadsLoading(false);
    }
  }, [currentProjectId, token]);

  React.useEffect(() => {
    if (activeTab === 'leads' && token) {
      loadLeads();
    }
  }, [activeTab, token, loadLeads]);

  React.useEffect(() => {
    setPage(1);
  }, [search, filterBuilding, filterType, filterFloor, filterStatus, currentProjectId]);

  // Multi-select state
  const [selectedCodes, setSelectedCodes] = useState<Set<string>>(new Set());

  // Bulk edit form controls
  const [bulkStatus, setBulkStatus] = useState<string>('');
  const [bulkPriceMode, setBulkPriceMode] = useState<'none' | 'fixed' | 'percent'>('none');
  const [bulkPriceDisplay, setBulkPriceDisplay] = useState('');
  const [bulkPriceNum, setBulkPriceNum] = useState('');
  const [bulkPricePercent, setBulkPricePercent] = useState('');
  const [bulkNote, setBulkNote] = useState('');
  const [bulkFloorplan, setBulkFloorplan] = useState('');

  // Single unit modal editor
  const [editingUnit, setEditingUnit] = useState<InventoryItem | null>(null);

  // Google Sheets sync state
  const [sheetUrl, setSheetUrl] = useState(config.sheet_csv_url || '');
  React.useEffect(() => {
    setSheetUrl(config.sheet_csv_url || '');
  }, [config.sheet_csv_url, currentProjectId]);
  const [sheetLoading, setSheetLoading] = useState(false);
  const [sheetResult, setSheetResult] = useState<SheetParseResult | null>(null);

  // Global status toast & saving
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copiedEmbed, setCopiedEmbed] = useState(false);

  const unitMetaMap = useMemo(() => {
    const map = new Map<string, MergedUnit>();
    units.forEach((u) => map.set(u.code, u));
    return map;
  }, [units]);

  const draftRows = useMemo(() => {
    return draftInventory.map((item) => {
      const geoMeta = unitMetaMap.get(item.code);
      return {
        ...item,
        building: geoMeta?.building || '--',
        type: geoMeta?.type || '--',
        floor: geoMeta?.floor ?? 1,
      };
    });
  }, [draftInventory, unitMetaMap]);

  const buildings = useMemo(
    () => Array.from(new Set(draftRows.map((r) => r.building).filter((x) => x !== '--'))),
    [draftRows]
  );
  const types = useMemo(
    () => Array.from(new Set(draftRows.map((r) => r.type).filter((x) => x !== '--'))),
    [draftRows]
  );
  const floors = useMemo(
    () => Array.from(new Set(draftRows.map((r) => r.floor))).sort((a, b) => a - b),
    [draftRows]
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return draftRows.filter((row) => {
      if (q && !row.code.toLowerCase().includes(q) && !row.note.toLowerCase().includes(q)) {
        return false;
      }
      if (filterBuilding !== 'all' && row.building !== filterBuilding) return false;
      if (filterType !== 'all' && row.type !== filterType) return false;
      if (filterFloor !== 'all' && String(row.floor) !== filterFloor) return false;
      if (filterStatus !== 'all' && row.status !== filterStatus) return false;
      return true;
    });
  }, [draftRows, search, filterBuilding, filterType, filterFloor, filterStatus]);

  const stats = useMemo(() => {
    let available = 0;
    let booked = 0;
    let sold = 0;
    draftInventory.forEach((it) => {
      if (it.status === 'available') available++;
      else if (it.status === 'booked') booked++;
      else sold++;
    });
    return { total: draftInventory.length, available, booked, sold };
  }, [draftInventory]);

  const showToast = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setLoginLoading(true);
    try {
      const res = await apiLogin(password);
      setToken(res.token);
      setPassword('');
      showToast(
        'success',
        res.mode === 'local'
          ? 'Đăng nhập thành công (Chế độ Dev Local fallback localStorage).'
          : 'Đăng nhập quản trị thành công.'
      );
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Đăng nhập thất bại.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = () => {
    setSavedToken('');
    setToken('');
  };

  const allFilteredSelected =
    filteredRows.length > 0 && filteredRows.every((r) => selectedCodes.has(r.code));

  const toggleSelectAllFiltered = () => {
    const next = new Set(selectedCodes);
    if (allFilteredSelected) {
      filteredRows.forEach((r) => next.delete(r.code));
    } else {
      filteredRows.forEach((r) => next.add(r.code));
    }
    setSelectedCodes(next);
  };

  const toggleRow = (code: string) => {
    const next = new Set(selectedCodes);
    if (next.has(code)) next.delete(code);
    else next.add(code);
    setSelectedCodes(next);
  };

  const handleSaveSingleUnit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUnit) return;
    setDraftInventory((prev) =>
      prev.map((item) => (item.code === editingUnit.code ? { ...editingUnit } : item))
    );
    setHasUnsavedChanges(true);
    setEditingUnit(null);
    showToast('success', `Đã cập nhật tạm căn ${editingUnit.code}. Nhấn "Lưu & Xuất bản" để ghi lên máy chủ.`);
  };

  const handleApplyBulkChanges = () => {
    if (selectedCodes.size < 2) return;
    const pct = Number(bulkPricePercent);
    const fixedNum = Number(bulkPriceNum);

    setDraftInventory((prev) =>
      prev.map((item) => {
        if (!selectedCodes.has(item.code)) return item;
        const next: InventoryItem = { ...item };

        if (bulkStatus === 'available' || bulkStatus === 'booked' || bulkStatus === 'sold') {
          next.status = bulkStatus;
        }
        if (bulkNote.trim()) {
          next.note = bulkNote.trim();
        }
        if (bulkFloorplan.trim()) {
          next.floorplan_url = bulkFloorplan.trim();
        }
        if (bulkPriceMode === 'fixed') {
          if (bulkPriceDisplay.trim()) next.price = bulkPriceDisplay.trim();
          if (!Number.isNaN(fixedNum) && bulkPriceNum.trim() !== '') {
            next.price_num = fixedNum;
          }
        } else if (bulkPriceMode === 'percent' && !Number.isNaN(pct) && pct !== 0) {
          const factor = 1 + pct / 100;
          const updatedNum = Math.round(next.price_num * factor * 10) / 10;
          next.price_num = updatedNum;
          if (/tỷ/i.test(next.price) || updatedNum >= 1) {
            next.price = `${updatedNum} tỷ`;
          }
        }
        return next;
      })
    );

    setHasUnsavedChanges(true);
    setBulkStatus('');
    setBulkPriceMode('none');
    setBulkPriceDisplay('');
    setBulkPriceNum('');
    setBulkPricePercent('');
    setBulkNote('');
    setBulkFloorplan('');
    showToast(
      'success',
      `Đã áp dụng thay đổi hàng loạt cho ${selectedCodes.size} căn. Nhấn "Lưu & Xuất bản" để hoàn tất.`
    );
  };

  const handlePublishInventory = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const res = await apiSaveInventory(currentProjectId, draftInventory);
      onDataUpdated(draftInventory);
      setHasUnsavedChanges(false);
      showToast('success', res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi lưu dữ liệu.';
      if (/token|hết hạn/i.test(msg)) handleLogout();
      showToast('error', msg);
    } finally {
      setSaving(false);
    }
  };

  const handleFetchAndPreviewSheet = async () => {
    const trimmed = sheetUrl.trim();
    if (!trimmed) {
      showToast('error', 'Vui lòng dán link Google Drive (.csv) hoặc link Google Sheets.');
      return;
    }
    setSheetLoading(true);
    setNotice(null);
    try {
      const { csv } = await apiFetchSheetCsv(trimmed);
      const parsed = computeSheetDiff(csv, draftInventory);
      setSheetResult(parsed);
      showToast(
        'success',
        `Đã đọc ${parsed.totalRows} dòng: khớp ${parsed.matchedCount} căn, phát hiện ${parsed.changedRows.length} căn thay đổi.`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Lỗi tải hoặc đọc dữ liệu từ Google Drive / Sheets.');
    } finally {
      setSheetLoading(false);
    }
  };

  const handleConfirmSheetSync = async () => {
    if (!sheetResult) return;
    setSaving(true);
    setNotice(null);
    try {
      const nextCfg: ProjectConfig = {
        ...draftConfig,
        sheet_csv_url: sheetUrl.trim(),
      };
      const invRes = await apiSaveInventory(currentProjectId, sheetResult.nextInventory);
      if (sheetUrl.trim() !== (config.sheet_csv_url || '')) {
        await apiSaveConfig(currentProjectId, nextCfg);
      }
      setDraftInventory(sheetResult.nextInventory);
      setDraftConfig(nextCfg);
      setHasUnsavedChanges(false);
      onDataUpdated(sheetResult.nextInventory, nextCfg);
      showToast('success', `${invRes.message} Đã đồng bộ xong từ Google Sheets!`);
      setSheetResult(null);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Lỗi đồng bộ Google Sheets.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const nextCfg: ProjectConfig = {
        ...draftConfig,
        sheet_csv_url: sheetUrl.trim() || draftConfig.sheet_csv_url,
      };
      const res = await apiSaveConfig(currentProjectId, nextCfg);
      onDataUpdated(draftInventory, nextCfg);
      showToast('success', res.message);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Không lưu được cấu hình.');
    } finally {
      setSaving(false);
    }
  };

  const embedCode = `<iframe src="https://kenhbatdongsan.vn/ban-do-3d/?project=${currentProjectId}" width="100%" height="680" style="border:0;border-radius:14px;overflow:hidden;" loading="lazy" allowfullscreen></iframe>`;

  const copyEmbedCode = async () => {
    try {
      await navigator.clipboard.writeText(embedCode);
      setCopiedEmbed(true);
      setTimeout(() => setCopiedEmbed(false), 2000);
    } catch {
      showToast('error', 'Trình duyệt chặn copy tự động, bạn hãy bôi đen đoạn mã iframe bên dưới.');
    }
  };

  // Login Gate
  if (!token) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-slate-100 p-4">
        <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl border border-slate-200">
          <div className="flex items-center justify-between">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white">
              <KeyRound className="h-5 w-5" />
            </div>
            <button
              type="button"
              onClick={onExitAdmin}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-blue-600"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Về bản đồ 3D
            </button>
          </div>

          <h1 className="mt-4 text-xl font-bold text-slate-900">
            Quản Trị Bảng Hàng 3D
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Đăng nhập để chỉnh sửa quỹ căn, cập nhật hàng loạt hoặc đồng bộ từ Google Sheets.
          </p>

          <form onSubmit={handleLogin} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Mật khẩu quản trị
              </label>
              <input
                type="password"
                required
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Nhập mật khẩu..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-blue-500 focus:outline-none"
              />
              <p className="mt-1.5 text-[11px] text-slate-500">
                Mặc định khi khởi tạo: <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-800">admin123</code> (nhớ đổi trong file <code className="font-mono">api.php</code> sau khi đưa lên hosting).
              </p>
            </div>

            {loginError && (
              <div className="flex items-center gap-2 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700 border border-red-200">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{loginError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full rounded-xl bg-blue-600 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60 transition"
            >
              {loginLoading ? 'Đang xác thực...' : 'Đăng nhập Quản trị'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-slate-100 text-slate-800 pb-16">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onExitAdmin}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Xem Bản Đồ 3D</span>
            </button>

            <div className="flex items-center gap-2">
              <span className="hidden sm:inline text-xs font-semibold text-slate-500">Dự án:</span>
              <select
                value={currentProjectId}
                onChange={(e) => onSelectProject(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs sm:text-sm font-bold text-slate-900 focus:border-blue-500 focus:outline-none"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {hasUnsavedChanges && (
              <span className="hidden md:inline-flex items-center rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 border border-amber-200">
                Có thay đổi chưa xuất bản
              </span>
            )}

            <button
              type="button"
              disabled={saving}
              onClick={handlePublishInventory}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60 transition"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{saving ? 'Đang lưu...' : 'Lưu & Xuất bản'}</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              title="Đăng xuất"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-600 hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 pt-5 space-y-5">
        {/* Global Notice */}
        {notice && (
          <div
            className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs font-medium shadow-sm ${
              notice.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            <div className="flex items-center gap-2">
              {notice.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
              )}
              <span>{notice.text}</span>
            </div>
            <button type="button" onClick={() => setNotice(null)}>
              <X className="h-4 w-4 opacity-60 hover:opacity-100" />
            </button>
          </div>
        )}

        {/* Dashboard KPI Header */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl bg-white p-4 shadow-sm border border-slate-200">
            <div className="text-xs font-medium text-slate-500">Tổng số căn / lô</div>
            <div className="mt-1 text-2xl font-extrabold text-slate-900">{stats.total}</div>
          </div>
          <div className="rounded-2xl bg-white p-4 shadow-sm border border-emerald-200">
            <div className="text-xs font-medium text-emerald-700">Còn hàng</div>
            <div className="mt-1 text-2xl font-extrabold text-emerald-600">{stats.available}</div>
          </div>
          <div className="rounded-2xl bg-white p-4 shadow-sm border border-amber-200">
            <div className="text-xs font-medium text-amber-700">Đã cọc</div>
            <div className="mt-1 text-2xl font-extrabold text-amber-600">{stats.booked}</div>
          </div>
          <div className="rounded-2xl bg-white p-4 shadow-sm border border-slate-200">
            <div className="text-xs font-medium text-slate-600">Đã bán</div>
            <div className="mt-1 text-2xl font-extrabold text-slate-500">{stats.sold}</div>
          </div>
        </section>

        {/* Tabs Navigation */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
          <button
            type="button"
            onClick={() => setActiveTab('inventory')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              activeTab === 'inventory'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Table2 className="h-4 w-4" />
            <span>Quản lý Quỹ căn</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('positions')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              activeTab === 'positions'
                ? 'bg-orange-600 text-white shadow-sm'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Move className="h-4 w-4" />
            <span>Chỉnh vị trí lô (bằng tay)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('sheets')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              activeTab === 'sheets'
                ? 'bg-emerald-700 text-white shadow-sm'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>Đồng bộ Google Sheets</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('leads')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              activeTab === 'leads'
                ? 'bg-indigo-700 text-white shadow-sm'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Users className="h-4 w-4" />
            <span>Khách đăng ký ({leads.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('config')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              activeTab === 'config'
                ? 'bg-blue-700 text-white shadow-sm'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Settings className="h-4 w-4" />
            <span>Cấu hình chung & Mã nhúng WP</span>
          </button>
        </div>

        {/* TAB 1: INVENTORY MANAGEMENT */}
        {activeTab === 'inventory' && (
          <section className="space-y-4">
            {/* Filters */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 rounded-2xl bg-white p-3.5 shadow-sm border border-slate-200">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm mã căn, ghi chú..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs focus:border-blue-500 focus:bg-white focus:outline-none"
                />
              </div>

              <select
                value={filterBuilding}
                onChange={(e) => setFilterBuilding(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
              >
                <option value="all">Tất cả phân khu / tòa</option>
                {buildings.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>

              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
              >
                <option value="all">Tất cả loại hình</option>
                {types.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              <select
                value={filterFloor}
                onChange={(e) => setFilterFloor(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
              >
                <option value="all">Tất cả tầng</option>
                {floors.map((f) => (
                  <option key={f} value={String(f)}>
                    Tầng {f}
                  </option>
                ))}
              </select>

              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
              >
                <option value="all">Tất cả trạng thái</option>
                <option value="available">Còn hàng</option>
                <option value="booked">Đã cọc</option>
                <option value="sold">Đã bán</option>
              </select>
            </div>

            {/* Selection Helper & Bulk Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={allFilteredSelected}
                  onChange={toggleSelectAllFiltered}
                  className="h-4 w-4 rounded accent-blue-600"
                />
                <span>Chọn tất cả theo bộ lọc hiện tại ({filteredRows.length} căn)</span>
              </label>

              {selectedCodes.size > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedCodes(new Set())}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                >
                  Bỏ chọn ({selectedCodes.size})
                </button>
              )}
            </div>

            {selectedCodes.size >= 2 && (
              <div className="rounded-2xl border-2 border-blue-200 bg-blue-50/90 p-4 shadow-sm space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-blue-900">
                    <Layers className="h-4 w-4 text-blue-600" />
                    <span>Thao tác hàng loạt cho {selectedCodes.size} căn đang chọn</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleApplyBulkChanges}
                    className="rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-blue-700"
                  >
                    Áp dụng vào bảng tạm
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-blue-900 mb-1">
                      Đổi trạng thái hàng loạt
                    </label>
                    <select
                      value={bulkStatus}
                      onChange={(e) => setBulkStatus(e.target.value)}
                      className="w-full rounded-xl border border-blue-200 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="">-- Giữ nguyên trạng thái --</option>
                      <option value="available">Còn hàng</option>
                      <option value="booked">Đã cọc</option>
                      <option value="sold">Đã bán</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-blue-900 mb-1">
                      Điều chỉnh giá hàng loạt
                    </label>
                    <select
                      value={bulkPriceMode}
                      onChange={(e) =>
                        setBulkPriceMode(e.target.value as 'none' | 'fixed' | 'percent')
                      }
                      className="w-full rounded-xl border border-blue-200 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="none">-- Không đổi giá --</option>
                      <option value="fixed">Gán giá cố định</option>
                      <option value="percent">Tăng / Giảm theo %</option>
                    </select>
                  </div>

                  {bulkPriceMode === 'fixed' && (
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={bulkPriceDisplay}
                        onChange={(e) => setBulkPriceDisplay(e.target.value)}
                        placeholder="Giá chữ (VD: 15.5 tỷ)"
                        className="w-1/2 rounded-xl border border-blue-200 bg-white px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="number"
                        step="0.1"
                        value={bulkPriceNum}
                        onChange={(e) => setBulkPriceNum(e.target.value)}
                        placeholder="Giá số"
                        className="w-1/2 rounded-xl border border-blue-200 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  )}

                  {bulkPriceMode === 'percent' && (
                    <div>
                      <label className="block text-[11px] font-semibold text-blue-900 mb-1">
                        % thay đổi (VD: 5 hoặc -3)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        value={bulkPricePercent}
                        onChange={(e) => setBulkPricePercent(e.target.value)}
                        placeholder="VD: 5 (tăng 5%) hoặc -3"
                        className="w-full rounded-xl border border-blue-200 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-semibold text-blue-900 mb-1">
                      Ghi chú chung (nếu muốn ghi đè)
                    </label>
                    <input
                      type="text"
                      value={bulkNote}
                      onChange={(e) => setBulkNote(e.target.value)}
                      placeholder="Để trống nếu giữ nguyên..."
                      className="w-full rounded-xl border border-blue-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-blue-900 mb-1">
                      Link ảnh mặt bằng chung
                    </label>
                    <input
                      type="text"
                      value={bulkFloorplan}
                      onChange={(e) => setBulkFloorplan(e.target.value)}
                      placeholder="https://..."
                      className="w-full rounded-xl border border-blue-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Table */}
            <div className="overflow-x-auto rounded-2xl bg-white shadow-sm border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="p-3 w-10">
                      <input
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={toggleSelectAllFiltered}
                        className="h-4 w-4 rounded accent-blue-600"
                      />
                    </th>
                    <th className="p-3 font-semibold">Mã căn</th>
                    <th className="p-3 font-semibold">Phân khu / Loại</th>
                    <th className="p-3 font-semibold">Tầng</th>
                    <th className="p-3 font-semibold">Trạng thái</th>
                    <th className="p-3 font-semibold">Giá</th>
                    <th className="p-3 font-semibold">Diện tích</th>
                    <th className="p-3 font-semibold">Hướng</th>
                    <th className="p-3 font-semibold">Ghi chú</th>
                    <th className="p-3 text-right font-semibold">Sửa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRows
                    .slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
                    .map((row) => {
                    const st = STATUS_META[row.status];
                    const checked = selectedCodes.has(row.code);
                    return (
                      <tr
                        key={row.code}
                        className={`hover:bg-slate-50/80 transition ${
                          checked ? 'bg-blue-50/50' : ''
                        }`}
                      >
                        <td className="p-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRow(row.code)}
                            className="h-4 w-4 rounded accent-blue-600"
                          />
                        </td>
                        <td className="p-3 font-bold text-slate-900 whitespace-nowrap">
                          {row.code}
                        </td>
                        <td className="p-3">
                          <div className="font-medium text-slate-800">{row.building}</div>
                          <div className="text-[11px] text-slate-500">{row.type}</div>
                        </td>
                        <td className="p-3 whitespace-nowrap">Tầng {row.floor}</td>
                        <td className="p-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${st.badgeClass}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${st.dotClass}`} />
                            {st.label}
                          </span>
                        </td>
                        <td className="p-3 font-bold text-blue-700 whitespace-nowrap">
                          {row.price}
                        </td>
                        <td className="p-3 whitespace-nowrap">{row.area}</td>
                        <td className="p-3 whitespace-nowrap">{row.direction}</td>
                        <td className="p-3 max-w-[220px] truncate text-slate-500" title={row.note}>
                          {row.note || '--'}
                        </td>
                        <td className="p-3 text-right">
                          <button
                            type="button"
                            onClick={() => setEditingUnit({ ...row })}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-600"
                          >
                            <Edit3 className="h-3 w-3" />
                            <span>Sửa</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredRows.length === 0 && (
                    <tr>
                      <td colSpan={10} className="p-8 text-center text-xs text-slate-500">
                        Không có căn nào khớp bộ lọc hiện tại.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {filteredRows.length > PAGE_SIZE && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white px-4 py-3 text-xs border border-slate-200">
                <span className="text-slate-600">
                  Trang <strong>{page}</strong> / {Math.ceil(filteredRows.length / PAGE_SIZE)} (Tổng {filteredRows.length} căn)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="rounded-lg border border-slate-200 px-3 py-1 font-semibold disabled:opacity-40 hover:bg-slate-50"
                  >
                    Trang trước
                  </button>
                  <button
                    type="button"
                    disabled={page * PAGE_SIZE >= filteredRows.length}
                    onClick={() => setPage((p) => p + 1)}
                    className="rounded-lg border border-slate-200 px-3 py-1 font-semibold disabled:opacity-40 hover:bg-slate-50"
                  >
                    Trang sau
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {/* TAB POSITIONS VISUAL EDITOR */}
        {activeTab === 'positions' && (
          <PositionEditor
            projectId={currentProjectId}
            config={config}
            geojson={geojson}
            onGeojsonSaved={(nextGeo) => onGeojsonUpdated(nextGeo)}
            onNotify={(n) => setNotice(n)}
          />
        )}

        {/* TAB LEADS */}
        {activeTab === 'leads' && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm border border-slate-200">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Danh sách khách đăng ký nhận bảng giá từ Bản đồ 3D
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Khách hàng điền form trên từng lô sẽ tự động lưu tại đây ({leads.length} khách).
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={loadLeads}
                  disabled={leadsLoading}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${leadsLoading ? 'animate-spin' : ''}`} />
                  <span>Tải lại</span>
                </button>
                <button
                  type="button"
                  disabled={leads.length === 0}
                  onClick={() => exportLeadsToCsv(currentProjectId, leads)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Xuất CSV Leads</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl bg-white shadow-sm border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="p-3">Thời gian</th>
                    <th className="p-3">Mã lô quan tâm</th>
                    <th className="p-3">Họ tên khách</th>
                    <th className="p-3">Số điện thoại</th>
                    <th className="p-3">Ghi chú</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {leads.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50">
                      <td className="p-3 whitespace-nowrap text-slate-500">{l.created_at}</td>
                      <td className="p-3 font-bold text-blue-700 whitespace-nowrap">{l.unit_code || '--'}</td>
                      <td className="p-3 font-semibold text-slate-900">{l.name}</td>
                      <td className="p-3 font-bold text-emerald-700 whitespace-nowrap">{l.phone}</td>
                      <td className="p-3 text-slate-600">{l.note}</td>
                    </tr>
                  ))}
                  {leads.length === 0 && (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-slate-500">
                        {leadsLoading ? 'Đang tải danh sách khách đăng ký...' : 'Chưa có khách nào gửi thông tin từ bản đồ 3D.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB 2: GOOGLE SHEETS SYNC */}
        {activeTab === 'sheets' && (
          <section className="space-y-4">
            <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-200 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Đồng bộ 2 chiều qua Google Drive / Google Sheets
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                    Dán trực tiếp <strong>Link Google Sheets</strong> (<code className="rounded bg-slate-100 px-1">/edit</code> hoặc <code className="rounded bg-slate-100 px-1">pub?output=csv</code>) hoặc <strong>Link file CSV trên Google Drive</strong> (để quyền xem công khai). Hệ thống tự đối chiếu theo cột <code className="rounded bg-slate-100 px-1">code</code> và cập nhật cả <strong>Giá, Trạng thái, Diện tích, Mặt đường, Lộ giới, Mẫu nhà, Kích thước lô, DT xây dựng, Tổng DT sàn, Biến thể, Số tầng, Phong cách</strong>.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => exportInventoryToCsv(currentProjectId, draftInventory)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  <Download className="h-4 w-4 text-emerald-600" />
                  <span>Xuất bảng hàng hiện tại ra CSV</span>
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  value={sheetUrl}
                  onChange={(e) => setSheetUrl(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/e/.../pub?output=csv"
                  className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs focus:border-emerald-600 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={sheetLoading}
                  onClick={handleFetchAndPreviewSheet}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                >
                  <RefreshCw className={`h-4 w-4 ${sheetLoading ? 'animate-spin' : ''}`} />
                  <span>{sheetLoading ? 'Đang tải...' : 'Tải & Kiểm tra dữ liệu'}</span>
                </button>
              </div>
            </div>

            {sheetResult && (
              <div className="rounded-2xl bg-white p-5 shadow-sm border border-emerald-200 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Bảng xem trước thay đổi (Preview Diff)
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Khớp <strong>{sheetResult.matchedCount}</strong>/{sheetResult.totalRows} dòng CSV •{' '}
                      <strong className="text-emerald-700">{sheetResult.changedRows.length} căn</strong> có thay đổi dữ liệu.
                      {sheetResult.unmatchedCodes.length > 0 && (
                        <span className="ml-2 text-amber-700">
                          (Bỏ qua {sheetResult.unmatchedCodes.length} mã lạ: {sheetResult.unmatchedCodes.slice(0, 5).join(', ')})
                        </span>
                      )}
                    </p>
                  </div>

                  {sheetResult.changedRows.length > 0 && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleConfirmSheetSync}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Xác nhận đồng bộ & Xuất bản ({sheetResult.changedRows.length} căn)</span>
                    </button>
                  )}
                </div>

                {sheetResult.changedRows.length === 0 ? (
                  <div className="rounded-xl bg-slate-50 p-4 text-xs text-slate-600">
                    Dữ liệu trên Google Sheets trùng khớp hoàn toàn với hệ thống hiện tại, không có thay đổi nào cần cập nhật.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="p-2.5">Mã căn</th>
                          <th className="p-2.5">Trường đổi</th>
                          <th className="p-2.5">Giá (Cũ → Mới)</th>
                          <th className="p-2.5">Trạng thái (Cũ → Mới)</th>
                          <th className="p-2.5">Ghi chú mới</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {sheetResult.changedRows.map((diff) => (
                          <tr key={diff.code}>
                            <td className="p-2.5 font-bold text-slate-900">{diff.code}</td>
                            <td className="p-2.5 text-slate-600">{diff.changedFields.join(', ')}</td>
                            <td className="p-2.5">
                              {diff.oldItem.price !== diff.newItem.price ? (
                                <span>
                                  <span className="line-through text-slate-400">{diff.oldItem.price}</span>{' '}
                                  → <strong className="text-blue-700">{diff.newItem.price}</strong>
                                </span>
                              ) : (
                                diff.newItem.price
                              )}
                            </td>
                            <td className="p-2.5">
                              {diff.oldItem.status !== diff.newItem.status ? (
                                <span>
                                  <span className="line-through text-slate-400">
                                    {STATUS_META[diff.oldItem.status].label}
                                  </span>{' '}
                                  →{' '}
                                  <strong className="text-emerald-700">
                                    {STATUS_META[diff.newItem.status].label}
                                  </strong>
                                </span>
                              ) : (
                                STATUS_META[diff.newItem.status].label
                              )}
                            </td>
                            <td className="p-2.5 max-w-xs truncate text-slate-600">
                              {diff.newItem.note}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* TAB 3: GENERAL CONFIG & WORDPRESS EMBED */}
        {activeTab === 'config' && (
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <form
              onSubmit={handleSaveConfig}
              className="rounded-2xl bg-white p-5 shadow-sm border border-slate-200 space-y-4"
            >
              <h2 className="text-base font-bold text-slate-900">
                Cấu hình dự án & Liên hệ CTA
              </h2>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tên dự án hiển thị
                </label>
                <input
                  type="text"
                  required
                  value={draftConfig.project_name}
                  onChange={(e) =>
                    setDraftConfig({ ...draftConfig, project_name: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mô tả ngắn dưới tiêu đề
                </label>
                <input
                  type="text"
                  value={draftConfig.project_subtitle || ''}
                  onChange={(e) =>
                    setDraftConfig({ ...draftConfig, project_subtitle: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Số Hotline
                  </label>
                  <input
                    type="text"
                    required
                    value={draftConfig.hotline}
                    onChange={(e) =>
                      setDraftConfig({ ...draftConfig, hotline: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Link Zalo
                  </label>
                  <input
                    type="url"
                    required
                    value={draftConfig.zalo_url}
                    onChange={(e) =>
                      setDraftConfig({ ...draftConfig, zalo_url: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Chế độ hiển thị Giá & Tình trạng trên Bản đồ 3D
                </label>
                <select
                  value={draftConfig.price_mode || 'show_price'}
                  onChange={(e) =>
                    setDraftConfig({
                      ...draftConfig,
                      price_mode: e.target.value as 'contact_to_view' | 'show_price',
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                >
                  <option value="contact_to_view">Liên hệ để kiểm tra & Thu data khách (Khuyên dùng khi chưa mở giá)</option>
                  <option value="show_price">Hiển thị giá bán & Còn/Cọc/Bán trực tiếp</option>
                </select>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                <span>Lưu cấu hình dự án</span>
              </button>
            </form>

            <div className="space-y-4">
              <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    Mã nhúng Iframe vào trang Dự án WordPress (Flatsome)
                  </h3>
                  <button
                    type="button"
                    onClick={copyEmbedCode}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>{copiedEmbed ? 'Đã copy!' : 'Copy mã'}</span>
                  </button>
                </div>
                <textarea
                  readOnly
                  rows={3}
                  value={embedCode}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] text-slate-700"
                />
              </div>

              <div className="rounded-2xl bg-amber-50 p-4 border border-amber-200 text-xs text-amber-900 space-y-1.5">
                <div className="font-bold">Hướng dẫn đổi mật khẩu quản trị</div>
                <p className="leading-relaxed">
                  Mở file <code className="rounded bg-white px-1.5 py-0.5 font-mono">/ban-do-3d/api.php</code> trên hosting (hoặc trong repo) và sửa 2 dòng hằng số <code className="rounded bg-white px-1.5 py-0.5 font-mono">ADMIN_PASSWORD</code> và <code className="rounded bg-white px-1.5 py-0.5 font-mono">TOKEN_SECRET</code> để bảo vệ bảng hàng.
                </p>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Single-Unit Edit Modal */}
      {editingUnit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onClick={() => setEditingUnit(null)}
        >
          <form
            onSubmit={handleSaveSingleUnit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl border border-slate-200 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                Chỉnh sửa nhanh căn {editingUnit.code}
              </h3>
              <button type="button" onClick={() => setEditingUnit(null)}>
                <X className="h-5 w-5 text-slate-400 hover:text-slate-700" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Trạng thái
                </label>
                <select
                  value={editingUnit.status}
                  onChange={(e) =>
                    setEditingUnit({ ...editingUnit, status: e.target.value as UnitStatus })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                >
                  <option value="available">Còn hàng</option>
                  <option value="booked">Đã cọc</option>
                  <option value="sold">Đã bán</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Hướng
                </label>
                <input
                  type="text"
                  value={editingUnit.direction}
                  onChange={(e) =>
                    setEditingUnit({ ...editingUnit, direction: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Giá hiển thị (VD: 14.5 tỷ)
                </label>
                <input
                  type="text"
                  value={editingUnit.price}
                  onChange={(e) =>
                    setEditingUnit({ ...editingUnit, price: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Giá số (Tỷ VNĐ)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={editingUnit.price_num}
                  onChange={(e) =>
                    setEditingUnit({
                      ...editingUnit,
                      price_num: Number(e.target.value) || 0,
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Diện tích
                </label>
                <input
                  type="text"
                  value={editingUnit.area}
                  onChange={(e) =>
                    setEditingUnit({ ...editingUnit, area: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Link ảnh mặt bằng (floorplan_url)
                </label>
                <input
                  type="text"
                  value={editingUnit.floorplan_url}
                  onChange={(e) =>
                    setEditingUnit({ ...editingUnit, floorplan_url: e.target.value })
                  }
                  placeholder="./images/units/... hoặc https://..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mặt đường / Lộ giới
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={editingUnit.street || ''}
                    onChange={(e) =>
                      setEditingUnit({ ...editingUnit, street: e.target.value })
                    }
                    placeholder="VD: Thời Đại 5"
                    className="w-1/2 rounded-xl border border-slate-300 px-2.5 py-2 text-xs"
                  />
                  <input
                    type="text"
                    value={editingUnit.road_width || ''}
                    onChange={(e) =>
                      setEditingUnit({ ...editingUnit, road_width: e.target.value })
                    }
                    placeholder="VD: 13 m"
                    className="w-1/2 rounded-xl border border-slate-300 px-2.5 py-2 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mẫu nhà điển hình
                </label>
                <input
                  type="text"
                  value={editingUnit.house_model || ''}
                  onChange={(e) =>
                    setEditingUnit({ ...editingUnit, house_model: e.target.value })
                  }
                  placeholder="VD: K3A-LKA · Liền kề"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kích thước lô / Số tầng
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={editingUnit.lot_size || ''}
                    onChange={(e) =>
                      setEditingUnit({ ...editingUnit, lot_size: e.target.value })
                    }
                    placeholder="5 × 12 m"
                    className="w-1/2 rounded-xl border border-slate-300 px-2.5 py-2 text-xs"
                  />
                  <input
                    type="text"
                    value={editingUnit.floors_count || ''}
                    onChange={(e) =>
                      setEditingUnit({ ...editingUnit, floors_count: e.target.value })
                    }
                    placeholder="5 tầng"
                    className="w-1/2 rounded-xl border border-slate-300 px-2.5 py-2 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  DT xây dựng / Tổng DT sàn
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={editingUnit.build_area || ''}
                    onChange={(e) =>
                      setEditingUnit({ ...editingUnit, build_area: e.target.value })
                    }
                    placeholder="48,7 – 48,9 m²"
                    className="w-1/2 rounded-xl border border-slate-300 px-2.5 py-2 text-xs"
                  />
                  <input
                    type="text"
                    value={editingUnit.total_floor_area || ''}
                    onChange={(e) =>
                      setEditingUnit({ ...editingUnit, total_floor_area: e.target.value })
                    }
                    placeholder="233,7 – 243,9 m²"
                    className="w-1/2 rounded-xl border border-slate-300 px-2.5 py-2 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Biến thể / Phong cách
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={editingUnit.variant || ''}
                    onChange={(e) =>
                      setEditingUnit({ ...editingUnit, variant: e.target.value })
                    }
                    placeholder="A, B"
                    className="w-1/2 rounded-xl border border-slate-300 px-2.5 py-2 text-xs"
                  />
                  <input
                    type="text"
                    value={editingUnit.arch_style || ''}
                    onChange={(e) =>
                      setEditingUnit({ ...editingUnit, arch_style: e.target.value })
                    }
                    placeholder="Tân cổ điển"
                    className="w-1/2 rounded-xl border border-slate-300 px-2.5 py-2 text-xs"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Ghi chú
              </label>
              <textarea
                rows={3}
                value={editingUnit.note}
                onChange={(e) =>
                  setEditingUnit({ ...editingUnit, note: e.target.value })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingUnit(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700"
              >
                Cập nhật vào bảng
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
