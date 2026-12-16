export interface HeatmapBounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface HeatmapGridInfo {
  rows: number;
  cols: number;
  point_count: number;
}

export interface HeatmapFrame {
  hour_offset: number;
  timestamp_utc: string;
  timestamp_local: string;
  available_cells: number;
  total_cells: number;
  risk_levels: number[]; // 0..4, or -1 for unavailable
  wind_mph: (number | null)[];
  rain_in_hr: (number | null)[];
  snow_in_hr: (number | null)[];
}

export interface HeatmapResponse {
  bounds: HeatmapBounds;
  grid: HeatmapGridInfo;
  reference_time_utc: string;
  reference_time_local: string;
  hours: number;
  frames: HeatmapFrame[];
}

export interface HeatmapRequest {
  route_geometries: [number, number][][];
  reference_time: string;
  load_weight: number;
  hours: number;
}
