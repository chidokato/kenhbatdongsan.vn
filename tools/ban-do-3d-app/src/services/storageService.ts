import {
  GeoJsonLotPatch,
  InventoryItem,
  LeadItem,
  MergedUnit,
  ProjectConfig,
  ProjectSummary,
  SheetDiffRow,
  SheetParseResult,
  UnitGeoJsonCollection,
  UnitGeoJsonFeature,
  UnitStatus,
} from '../types';

const TOKEN_STORAGE_KEY = 'kbds3d_admin_token';
const DEV_INV_PREFIX = 'kbds3d_dev_inventory_';
const DEV_CFG_PREFIX = 'kbds3d_dev_config_';
const DEV_GEO_PREFIX = 'kbds3d_dev_geojson_';
const DEV_LEADS_PREFIX = 'kbds3d_dev_leads_';
const DEV_FALLBACK_PASSWORD = 'admin123';

export function getProductTypeColor(type: string): string {
  const t = String(type || '').toLowerCase();
  if (t.includes('liền kề') || t.includes('lien ke')) return '#facc15';
  if (t.includes('shophouse')) return '#2563eb';
  if (t.includes('song lập') || t.includes('song lap')) return '#8b5cf6';
  if (t.includes('đơn lập') || t.includes('don lap')) return '#f43f5e';
  if (t.includes('căn hộ') || t.includes('cao tầng') || t.includes('penthouse')) return '#0ea5e9';
  return '#64748b';
}

export const STATUS_META: Record<
  UnitStatus,
  { label: string; color: string; badgeClass: string; dotClass: string }
> = {
  available: {
    label: 'Còn hàng',
    color: '#22c55e',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotClass: 'bg-emerald-500',
  },
  booked: {
    label: 'Đã cọc',
    color: '#f59e0b',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    dotClass: 'bg-amber-500',
  },
  sold: {
    label: 'Đã bán',
    color: '#94a3b8',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-300',
    dotClass: 'bg-slate-400',
  },
};

export function getSavedToken(): string {
  try {
    return sessionStorage.getItem(TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setSavedToken(token: string): void {
  try {
    if (token) {
      sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors inside restricted iframes
  }
}

function readLocalJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeLocalJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

async function fetchNoCacheJson<T>(path: string): Promise<T> {
  const sep = path.includes('?') ? '&' : '?';
  const url = `${path}${sep}t=${Date.now()}`;
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Không tải được ${path} (HTTP ${res.status})`);
  }
  return (await res.json()) as T;
}

export async function fetchProjects(): Promise<ProjectSummary[]> {
  try {
    const list = await fetchNoCacheJson<ProjectSummary[]>('./data/projects.json');
    if (Array.isArray(list) && list.length > 0) {
      return list;
    }
  } catch {
    // Fallback to single default project if projects.json is absent
  }
  return [
    {
      id: 'vinhomes-king-park',
      name: 'Vinhomes King Park Bắc Ninh',
      location: 'TP. Bắc Ninh',
    },
  ];
}

export async function fetchProjectData(projectId: string): Promise<{
  geojson: UnitGeoJsonCollection;
  inventory: InventoryItem[];
  config: ProjectConfig;
}> {
  const prefix = projectId ? `./data/${projectId}` : './data';
  const [remoteGeojson, remoteInventory, remoteConfig] = await Promise.all([
    fetchNoCacheJson<UnitGeoJsonCollection>(`${prefix}/units.geojson`),
    fetchNoCacheJson<InventoryItem[]>(`${prefix}/inventory.json`),
    fetchNoCacheJson<ProjectConfig>(`${prefix}/config.json`),
  ]);

  let geojson = remoteGeojson;
  let inventory = remoteInventory;
  let config = remoteConfig;

  if (import.meta.env.DEV) {
    const devGeo = readLocalJson<UnitGeoJsonCollection>(`${DEV_GEO_PREFIX}${projectId}`);
    if (devGeo && Array.isArray(devGeo.features) && devGeo.features.length > 0) {
      geojson = devGeo;
    }
    const devInv = readLocalJson<InventoryItem[]>(`${DEV_INV_PREFIX}${projectId}`);
    if (Array.isArray(devInv) && devInv.length > 0) {
      inventory = devInv;
    }
    const devCfg = readLocalJson<ProjectConfig>(`${DEV_CFG_PREFIX}${projectId}`);
    if (devCfg && devCfg.project_name) {
      config = devCfg;
    }
  }

  return { geojson, inventory, config };
}

export function computePolygonCenter(coords: number[][][]): [number, number] {
  const ring = coords?.[0] || [];
  if (ring.length === 0) return [106.0712, 21.217];
  const uniquePts = ring.length > 1 ? ring.slice(0, -1) : ring;
  let sumLon = 0;
  let sumLat = 0;
  for (const pt of uniquePts) {
    sumLon += Number(pt[0]) || 0;
    sumLat += Number(pt[1]) || 0;
  }
  return [sumLon / uniquePts.length, sumLat / uniquePts.length];
}

export function mergeUnitsData(
  geojson: UnitGeoJsonCollection,
  inventory: InventoryItem[],
  selectedCode: string | null = null
): { units: MergedUnit[]; enrichedGeojson: UnitGeoJsonCollection } {
  const invMap = new Map<string, InventoryItem>();
  for (const item of inventory) {
    invMap.set(item.code.trim(), item);
  }

  const units: MergedUnit[] = [];
  const enrichedFeatures = geojson.features.map((feat) => {
    const code = String(feat.properties.code || '').trim();
    const inv = invMap.get(code) || {
      code,
      price: 'Liên hệ',
      price_num: 0,
      area: '--',
      direction: '--',
      status: 'available' as UnitStatus,
      note: '',
      floorplan_url: '',
    };

    const center = computePolygonCenter(feat.geometry.coordinates);
    const merged: MergedUnit = {
      code,
      building: String(feat.properties.building || ''),
      type: String(feat.properties.type || ''),
      floor: Number(feat.properties.floor) || 1,
      base_height: Number(feat.properties.base_height) || 0,
      height: Number(feat.properties.height) || 12,
      street: inv.street || feat.properties.street || '',
      road_width: inv.road_width || feat.properties.road_width || '',
      house_model: inv.house_model || feat.properties.house_model || '',
      lot_size: inv.lot_size || feat.properties.lot_size || '',
      build_area: inv.build_area || feat.properties.build_area || '',
      total_floor_area: inv.total_floor_area || feat.properties.total_floor_area || '',
      variant: inv.variant || feat.properties.variant || '',
      floors_count: inv.floors_count || feat.properties.floors_count || '',
      arch_style: inv.arch_style || feat.properties.arch_style || '',
      lot_width_m: Number(feat.properties.lot_width_m) || 0,
      lot_depth_m: Number(feat.properties.lot_depth_m) || 0,
      angle_deg: Number(feat.properties.angle_deg) || 0,
      price: inv.price,
      price_num: Number(inv.price_num) || 0,
      area: inv.area,
      direction: inv.direction,
      status: normalizeStatus(inv.status),
      note: inv.note || '',
      floorplan_url: inv.floorplan_url || '',
      center,
    };
    units.push(merged);

    return {
      ...feat,
      properties: {
        ...feat.properties,
        ...merged,
        is_selected: selectedCode === code,
      },
    };
  });

  return {
    units,
    enrichedGeojson: {
      type: 'FeatureCollection',
      features: enrichedFeatures,
    },
  };
}

export function normalizeStatus(raw: string): UnitStatus {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'booked' || val === 'đã cọc' || val === 'coc' || val === 'cọc' || val === 'giữ chỗ') {
    return 'booked';
  }
  if (val === 'sold' || val === 'đã bán' || val === 'ban' || val === 'hết hàng') {
    return 'sold';
  }
  return 'available';
}

async function postApi<T>(payload: Record<string, unknown>): Promise<T> {
  const res = await fetch('./api.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const text = await res.text();
  if (text.trim().startsWith('<?php') || text.trim().startsWith('<!DOCTYPE') || text.trim().startsWith('<html')) {
    throw new Error('PHP_NOT_EXECUTED');
  }

  let data: T & { success?: boolean; message?: string };
  try {
    data = JSON.parse(text) as T & { success?: boolean; message?: string };
  } catch {
    throw new Error('PHP_NOT_EXECUTED');
  }

  if (!res.ok || data.success === false) {
    throw new Error(data.message || `Lỗi API (HTTP ${res.status})`);
  }
  return data;
}

export async function apiLogin(
  password: string
): Promise<{ token: string; mode: 'php' | 'local' }> {
  try {
    const res = await postApi<{ token: string }>({ action: 'login', password });
    setSavedToken(res.token);
    return { token: res.token, mode: 'php' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'PHP_NOT_EXECUTED' && import.meta.env.DEV) {
      if (password !== DEV_FALLBACK_PASSWORD) {
        throw new Error('Mật khẩu quản trị không chính xác (Dev mode: admin123).');
      }
      const token = `dev-local.${Date.now()}`;
      setSavedToken(token);
      return { token, mode: 'local' };
    }
    throw err;
  }
}

export async function apiSaveInventory(
  projectId: string,
  inventory: InventoryItem[]
): Promise<{ message: string; mode: 'php' | 'local' }> {
  const token = getSavedToken();
  try {
    const res = await postApi<{ message: string }>({
      action: 'save_inventory',
      token,
      project: projectId,
      inventory,
    });
    return { message: res.message, mode: 'php' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'PHP_NOT_EXECUTED' && import.meta.env.DEV) {
      writeLocalJson(`${DEV_INV_PREFIX}${projectId}`, inventory);
      return {
        message: `Đã lưu tạm ${inventory.length} căn vào localStorage (chế độ Dev Local không có PHP).`,
        mode: 'local',
      };
    }
    throw err;
  }
}

export async function apiSaveConfig(
  projectId: string,
  config: ProjectConfig
): Promise<{ message: string; mode: 'php' | 'local' }> {
  const token = getSavedToken();
  try {
    const res = await postApi<{ message: string }>({
      action: 'save_config',
      token,
      project: projectId,
      config,
    });
    return { message: res.message, mode: 'php' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'PHP_NOT_EXECUTED' && import.meta.env.DEV) {
      writeLocalJson(`${DEV_CFG_PREFIX}${projectId}`, config);
      return {
        message: 'Đã lưu cấu hình vào localStorage (chế độ Dev Local không có PHP).',
        mode: 'local',
      };
    }
    throw err;
  }
}

export async function apiSaveGeojsonPatches(
  projectId: string,
  patches: GeoJsonLotPatch[],
  fullGeojsonForDev?: UnitGeoJsonCollection
): Promise<{ message: string; mode: 'php' | 'local' }> {
  const token = getSavedToken();
  try {
    const res = await postApi<{ message: string }>({
      action: 'save_geojson_patches',
      token,
      project: projectId,
      patches,
    });
    return { message: res.message, mode: 'php' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'PHP_NOT_EXECUTED' && import.meta.env.DEV) {
      if (fullGeojsonForDev) {
        writeLocalJson(`${DEV_GEO_PREFIX}${projectId}`, fullGeojsonForDev);
      }
      return {
        message: `Đã lưu tạm vị trí ${patches.length} lô vào localStorage (Dev Local không có PHP).`,
        mode: 'local',
      };
    }
    throw err;
  }
}

export function makeMetricLotPolygon(
  lon: number,
  lat: number,
  widthM: number,
  depthM: number,
  angleDeg: number
): number[][][] {
  const mLon = 111320 * Math.cos((lat * Math.PI) / 180);
  const mLat = 110574;
  const rad = (-angleDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const hw = Math.max(1.5, widthM) * 0.5;
  const hd = Math.max(1.5, depthM) * 0.5;
  const ring = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ].map(([dx, dy]) => {
    const rx = dx * c - dy * s;
    const ry = dx * s + dy * c;
    return [
      Number((lon + rx / mLon).toFixed(7)),
      Number((lat + ry / mLat).toFixed(7)),
    ];
  });
  ring.push(ring[0]);
  return [ring];
}

export function transformGeoJsonSelection(
  geojson: UnitGeoJsonCollection,
  selectedCodes: Set<string>,
  opts: {
    dEastM?: number;
    dNorthM?: number;
    rotateDegDelta?: number;
    scaleWidthDelta?: number;
    scaleDepthDelta?: number;
    setWidthM?: number;
    setDepthM?: number;
    setAngleDeg?: number;
  }
): { nextGeojson: UnitGeoJsonCollection; changedCodes: string[] } {
  const targets = geojson.features.filter((f) => selectedCodes.has(String(f.properties.code || '')));
  if (targets.length === 0) return { nextGeojson: geojson, changedCodes: [] };

  let sumLon = 0;
  let sumLat = 0;
  const centers = new Map<string, [number, number]>();
  for (const feat of targets) {
    const code = String(feat.properties.code || '');
    const c = computePolygonCenter(feat.geometry.coordinates);
    centers.set(code, c);
    sumLon += c[0];
    sumLat += c[1];
  }
  const pivotLon = sumLon / targets.length;
  const pivotLat = sumLat / targets.length;
  const mLon = 111320 * Math.cos((pivotLat * Math.PI) / 180);
  const mLat = 110574;

  const rotDelta = opts.rotateDegDelta || 0;
  const rotRad = (-rotDelta * Math.PI) / 180;
  const rc = Math.cos(rotRad);
  const rs = Math.sin(rotRad);
  const dE = opts.dEastM || 0;
  const dN = opts.dNorthM || 0;

  const changedCodes: string[] = [];
  const nextFeatures: UnitGeoJsonFeature[] = geojson.features.map((feat) => {
    const code = String(feat.properties.code || '');
    if (!selectedCodes.has(code)) return feat;

    const c = centers.get(code) || computePolygonCenter(feat.geometry.coordinates);
    let eastM = (c[0] - pivotLon) * mLon;
    let northM = (c[1] - pivotLat) * mLat;

    if (rotDelta !== 0) {
      const rx = eastM * rc - northM * rs;
      const ry = eastM * rs + northM * rc;
      eastM = rx;
      northM = ry;
    }

    const nextLon = Number((pivotLon + (eastM + dE) / mLon).toFixed(7));
    const nextLat = Number((pivotLat + (northM + dN) / mLat).toFixed(7));

    const curW = Number(feat.properties.lot_width_m) || 5.0;
    const curD = Number(feat.properties.lot_depth_m) || 9.0;
    const curAngle = Number(feat.properties.angle_deg) || 0;

    const nextW = Number(
      Math.max(2, (opts.setWidthM !== undefined ? opts.setWidthM : curW + (opts.scaleWidthDelta || 0))).toFixed(2)
    );
    const nextD = Number(
      Math.max(2, (opts.setDepthM !== undefined ? opts.setDepthM : curD + (opts.scaleDepthDelta || 0))).toFixed(2)
    );
    const nextAngle = Number(
      ((opts.setAngleDeg !== undefined ? opts.setAngleDeg : curAngle + rotDelta)).toFixed(2)
    );

    changedCodes.push(code);
    return {
      ...feat,
      properties: {
        ...feat.properties,
        lot_width_m: nextW,
        lot_depth_m: nextD,
        angle_deg: nextAngle,
      },
      geometry: {
        ...feat.geometry,
        coordinates: makeMetricLotPolygon(nextLon, nextLat, nextW, nextD, nextAngle),
      },
    };
  });

  return {
    nextGeojson: { ...geojson, features: nextFeatures },
    changedCodes,
  };
}

export async function apiSubmitLead(
  projectId: string,
  payload: { unit_code: string; name: string; phone: string; note: string }
): Promise<{ message: string; lead?: LeadItem }> {
  try {
    return await postApi<{ message: string; lead: LeadItem }>({
      action: 'submit_lead',
      project: projectId,
      ...payload,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'PHP_NOT_EXECUTED' && import.meta.env.DEV) {
      const existing = readLocalJson<LeadItem[]>(`${DEV_LEADS_PREFIX}${projectId}`) || [];
      const lead: LeadItem = {
        id: `dev_${Date.now()}`,
        created_at: new Date().toISOString().slice(0, 19).replace('T', ' '),
        project_id: projectId,
        ...payload,
      };
      writeLocalJson(`${DEV_LEADS_PREFIX}${projectId}`, [lead, ...existing]);
      return {
        message: 'Đã lưu đăng ký vào localStorage (chế độ Dev Local không có PHP).',
        lead,
      };
    }
    throw err;
  }
}

export async function apiGetLeads(projectId: string): Promise<LeadItem[]> {
  const token = getSavedToken();
  try {
    const res = await postApi<{ leads: LeadItem[] }>({
      action: 'get_leads',
      token,
      project: projectId,
    });
    return Array.isArray(res.leads) ? res.leads : [];
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'PHP_NOT_EXECUTED' && import.meta.env.DEV) {
      return readLocalJson<LeadItem[]>(`${DEV_LEADS_PREFIX}${projectId}`) || [];
    }
    throw err;
  }
}

export async function apiFetchSheetCsv(
  rawUrl: string
): Promise<{ csv: string; resolvedUrl: string }> {
  const token = getSavedToken();
  try {
    const res = await postApi<{ csv: string; resolved_url: string }>({
      action: 'fetch_sheet_proxy',
      token,
      url: rawUrl,
    });
    return { csv: res.csv, resolvedUrl: res.resolved_url || rawUrl };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'PHP_NOT_EXECUTED' && import.meta.env.DEV) {
      const sep = rawUrl.includes('?') ? '&' : '?';
      const r = await fetch(`${rawUrl}${sep}t=${Date.now()}`);
      if (!r.ok) {
        throw new Error(`Không tải được CSV trực tiếp (HTTP ${r.status}).`);
      }
      return { csv: await r.text(), resolvedUrl: rawUrl };
    }
    throw err;
  }
}

/**
 * RFC-4180 CSV parser: supports quoted fields with embedded commas, escaped double quotes, and CRLF/LF.
 */
export function parseCsvRows(csvText: string): string[][] {
  const text = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((c) => c !== '')) {
    rows.push(row);
  }
  return rows;
}

export function computeSheetDiff(
  csvText: string,
  currentInventory: InventoryItem[]
): SheetParseResult {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    throw new Error('File CSV không có dữ liệu hợp lệ (cần tối thiểu dòng tiêu đề + 1 dòng dữ liệu).');
  }

  const headers = rows[0].map((h) => h.toLowerCase().trim());
  const codeIdx = headers.findIndex((h) => ['code', 'mã căn', 'ma_can', 'ma can'].includes(h));
  if (codeIdx === -1) {
    throw new Error('Thiếu cột bắt buộc "code" (hoặc "Mã căn") ở dòng tiêu đề Google Sheets.');
  }

  const findCol = (aliases: string[]) => headers.findIndex((h) => aliases.includes(h));
  const priceIdx = findCol(['price', 'giá', 'gia', 'giá bán']);
  const priceNumIdx = findCol(['price_num', 'giá số', 'gia_so']);
  const areaIdx = findCol(['area', 'diện tích', 'dien_tich']);
  const dirIdx = findCol(['direction', 'hướng', 'huong']);
  const statusIdx = findCol(['status', 'trạng thái', 'trang_thai']);
  const noteIdx = findCol(['note', 'ghi chú', 'ghi_chu']);
  const fpIdx = findCol(['floorplan_url', 'mặt bằng', 'link ảnh', 'image']);
  const streetIdx = findCol(['street', 'mặt đường', 'mat_duong', 'đường']);
  const roadWIdx = findCol(['road_width', 'lộ giới', 'lo_gioi']);
  const modelIdx = findCol(['house_model', 'mẫu nhà', 'mẫu', 'mau_nha']);
  const lotSizeIdx = findCol(['lot_size', 'kích thước lô', 'kich_thuoc_lo']);
  const buildIdx = findCol(['build_area', 'diện tích xây dựng', 'dien_tich_xay_dung']);
  const totalFlIdx = findCol(['total_floor_area', 'tổng diện tích sàn', 'tong_dien_tich_san']);
  const variantIdx = findCol(['variant', 'biến thể', 'bien_the']);
  const floorsIdx = findCol(['floors_count', 'số tầng', 'so_tang']);
  const styleIdx = findCol(['arch_style', 'phong cách', 'phong_cach']);

  const invByCode = new Map<string, InventoryItem>();
  currentInventory.forEach((it) => invByCode.set(it.code.trim(), { ...it }));

  const changedRows: SheetDiffRow[] = [];
  const unmatchedCodes: string[] = [];
  let matchedCount = 0;

  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r];
    const code = (cols[codeIdx] || '').trim();
    if (!code) continue;

    const existing = invByCode.get(code);
    if (!existing) {
      unmatchedCodes.push(code);
      continue;
    }

    matchedCount++;
    const updated: InventoryItem = { ...existing };
    const changedFields: string[] = [];

    if (priceIdx !== -1 && cols[priceIdx] !== undefined && cols[priceIdx] !== '') {
      if (cols[priceIdx] !== existing.price) {
        updated.price = cols[priceIdx];
        changedFields.push('Giá hiển thị');
      }
    }
    if (priceNumIdx !== -1 && cols[priceNumIdx] !== undefined && cols[priceNumIdx] !== '') {
      const parsed = Number(cols[priceNumIdx].replace(',', '.'));
      if (!Number.isNaN(parsed) && parsed !== existing.price_num) {
        updated.price_num = parsed;
        changedFields.push('Giá số');
      }
    }
    if (areaIdx !== -1 && cols[areaIdx] !== undefined && cols[areaIdx] !== '') {
      if (cols[areaIdx] !== existing.area) {
        updated.area = cols[areaIdx];
        changedFields.push('Diện tích');
      }
    }
    if (dirIdx !== -1 && cols[dirIdx] !== undefined && cols[dirIdx] !== '') {
      if (cols[dirIdx] !== existing.direction) {
        updated.direction = cols[dirIdx];
        changedFields.push('Hướng');
      }
    }
    if (statusIdx !== -1 && cols[statusIdx] !== undefined && cols[statusIdx] !== '') {
      const normalized = normalizeStatus(cols[statusIdx]);
      if (normalized !== existing.status) {
        updated.status = normalized;
        changedFields.push('Trạng thái');
      }
    }
    if (noteIdx !== -1 && cols[noteIdx] !== undefined && cols[noteIdx] !== existing.note) {
      updated.note = cols[noteIdx];
      changedFields.push('Ghi chú');
    }
    if (fpIdx !== -1 && cols[fpIdx] !== undefined && cols[fpIdx] !== existing.floorplan_url) {
      updated.floorplan_url = cols[fpIdx];
      changedFields.push('Ảnh mặt bằng');
    }

    const optUpdates: Array<[number, keyof InventoryItem, string]> = [
      [streetIdx, 'street', 'Mặt đường'],
      [roadWIdx, 'road_width', 'Lộ giới'],
      [modelIdx, 'house_model', 'Mẫu nhà'],
      [lotSizeIdx, 'lot_size', 'Kích thước lô'],
      [buildIdx, 'build_area', 'DT xây dựng'],
      [totalFlIdx, 'total_floor_area', 'Tổng DT sàn'],
      [variantIdx, 'variant', 'Biến thể'],
      [floorsIdx, 'floors_count', 'Số tầng'],
      [styleIdx, 'arch_style', 'Phong cách'],
    ];
    for (const [colIdx, key, label] of optUpdates) {
      if (colIdx !== -1 && cols[colIdx] !== undefined && cols[colIdx] !== '') {
        if (cols[colIdx] !== (existing[key] || '')) {
          (updated as unknown as Record<string, string>)[key as string] = cols[colIdx];
          changedFields.push(label);
        }
      }
    }

    if (changedFields.length > 0) {
      invByCode.set(code, updated);
      changedRows.push({
        code,
        oldItem: existing,
        newItem: updated,
        changedFields,
      });
    }
  }

  return {
    totalRows: rows.length - 1,
    matchedCount,
    unmatchedCodes,
    changedRows,
    nextInventory: currentInventory.map((item) => invByCode.get(item.code.trim()) || item),
  };
}

function escapeCsvCell(val: string | number): string {
  const str = String(val ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportInventoryToCsv(projectId: string, inventory: InventoryItem[]): void {
  const headers = [
    'code',
    'status',
    'price',
    'price_num',
    'area',
    'direction',
    'street',
    'road_width',
    'house_model',
    'lot_size',
    'build_area',
    'total_floor_area',
    'variant',
    'floors_count',
    'arch_style',
    'note',
    'floorplan_url',
  ];
  const lines = [
    headers.join(','),
    ...inventory.map((it) =>
      [
        it.code,
        it.status,
        it.price,
        it.price_num,
        it.area,
        it.direction,
        it.street || '',
        it.road_width || '',
        it.house_model || '',
        it.lot_size || '',
        it.build_area || '',
        it.total_floor_area || '',
        it.variant || '',
        it.floors_count || '',
        it.arch_style || '',
        it.note,
        it.floorplan_url,
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];

  // UTF-8 BOM for clean Vietnamese display in Excel & Google Sheets
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `bang-hang-${projectId || 'du-an'}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportLeadsToCsv(projectId: string, leads: LeadItem[]): void {
  const headers = ['created_at', 'unit_code', 'name', 'phone', 'note', 'project_id'];
  const lines = [
    headers.join(','),
    ...leads.map((l) =>
      [l.created_at, l.unit_code, l.name, l.phone, l.note, l.project_id]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `khach-dang-ky-${projectId || 'du-an'}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
