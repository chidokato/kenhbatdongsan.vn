export type UnitStatus = 'available' | 'booked' | 'sold';
export type ColorMode = 'arch' | 'type' | 'status';

export interface ProjectSummary {
  id: string;
  name: string;
  location: string;
}

export interface ZoneLabel {
  id: string;
  name: string;
  count_label: string;
  coords: [number, number];
  color?: string;
}

export interface RoadLabel {
  text: string;
  coords: [number, number];
  highlight?: boolean;
}

export interface TourStop {
  title: string;
  subtitle: string;
  center: [number, number];
  zoom: number;
  pitch: number;
  bearing: number;
}

export type OverlayCorners = [
  [number, number],
  [number, number],
  [number, number],
  [number, number]
];

export interface ProjectConfig {
  project_id?: string;
  project_name: string;
  project_subtitle?: string;
  hotline: string;
  zalo_url: string;
  sheet_csv_url: string;
  price_mode?: 'contact_to_view' | 'show_price';
  map_center: [number, number];
  map_zoom: number;
  map_pitch?: number;
  map_bearing?: number;
  default_show_cadastre?: boolean;
  overlay_image?: string;
  overlay_coords?: OverlayCorners;
  overlay_2d_image?: string;
  overlay_2d_coords?: OverlayCorners;
  zone_labels?: ZoneLabel[];
  road_labels?: RoadLabel[];
  tour_stops?: TourStop[];
}

export interface InventoryItem {
  code: string;
  price: string;
  price_num: number;
  area: string;
  direction: string;
  status: UnitStatus;
  note: string;
  floorplan_url: string;
  street?: string;
  road_width?: string;
  house_model?: string;
  lot_size?: string;
  build_area?: string;
  total_floor_area?: string;
  variant?: string;
  floors_count?: string;
  arch_style?: string;
}

export interface UnitGeometryProps {
  code: string;
  building: string;
  type: string;
  floor: number;
  base_height: number;
  height: number;
  street?: string;
  road_width?: string;
  house_model?: string;
  lot_size?: string;
  build_area?: string;
  total_floor_area?: string;
  variant?: string;
  floors_count?: string;
  arch_style?: string;
  lot_width_m?: number;
  lot_depth_m?: number;
  angle_deg?: number;
}

export interface GeoJsonPolygonGeometry {
  type: 'Polygon';
  coordinates: number[][][];
}

export interface UnitGeoJsonFeature {
  type: 'Feature';
  properties: UnitGeometryProps & Partial<InventoryItem> & { is_selected?: boolean };
  geometry: GeoJsonPolygonGeometry;
}

export interface UnitGeoJsonCollection {
  type: 'FeatureCollection';
  features: UnitGeoJsonFeature[];
}

export interface MergedUnit extends UnitGeometryProps, InventoryItem {
  center: [number, number];
}

export interface FilterState {
  search: string;
  building: string;
  type: string;
  floor: string;
  onlyAvailable: boolean;
}

export interface LeadItem {
  id: string;
  created_at: string;
  project_id: string;
  unit_code: string;
  name: string;
  phone: string;
  note: string;
}

export interface SheetDiffRow {
  code: string;
  oldItem: InventoryItem;
  newItem: InventoryItem;
  changedFields: string[];
}

export interface SheetParseResult {
  totalRows: number;
  matchedCount: number;
  unmatchedCodes: string[];
  changedRows: SheetDiffRow[];
  nextInventory: InventoryItem[];
}

export interface GeoJsonLotPatch {
  code: string;
  coordinates: number[][][];
  lot_width_m: number;
  lot_depth_m: number;
  angle_deg: number;
}
