export type RiskLevel = 0 | 1 | 2 | 3 | 4 | null;

export type RiskLabel =
  | 'Low'
  | 'Moderate'
  | 'High'
  | 'Severe'
  | 'No Travel'
  | 'Unknown';

export type SamplingInterval = 10 | 25 | 50;

export interface LocationPoint {
  latitude: number;
  longitude: number;
  label: string;
}

export interface GeocodeSuggestion {
  label: string;
  short_label: string;
  latitude: number;
  longitude: number;
  city: string;
  state: string;
  country: string;
  country_code: string;
  osm_type: string;
}

export interface CheckpointWeather {
  forecast_time_utc: string;
  temperature_f: number | null;
  wind_speed_mph: number;
  wind_gusts_mph: number | null;
  rain_in_hr: number;
  snow_in_hr: number;
  weather_code: number | null;
  condition_text: string;
}

export interface Checkpoint {
  checkpoint_number: number;
  latitude: number;
  longitude: number;
  distance_miles: number;
  elapsed_seconds: number;
  eta_utc: string;
  eta_local: string;
  shape_index: number;
  is_origin: boolean;
  is_destination: boolean;
  weather_available: boolean;
  weather: CheckpointWeather | null;
  risk_level: RiskLevel;
  risk_label: RiskLabel;
  wind_risk: RiskLevel;
  rain_risk: RiskLevel;
  snow_risk: RiskLevel;
  load_override_risk: RiskLevel;
  risk_explanation: string;
}

export interface RouteSegment {
  segment_index: number;
  start_checkpoint: number;
  end_checkpoint: number;
  start_distance_miles: number;
  end_distance_miles: number;
  distance_miles: number;
  start_shape_index: number;
  end_shape_index: number;
  coordinates: [number, number][];
  risk_level: RiskLevel;
  risk_label: RiskLabel;
}

export interface RouteSummary {
  total_distance_miles: number;
  total_duration_seconds: number;
  departure_time: string;
  arrival_time: string;
  checkpoint_count: number;
  low_risk_miles: number;
  moderate_risk_miles: number;
  high_risk_miles: number;
  severe_risk_miles: number;
  no_travel_miles: number;
  unknown_weather_miles: number;
  evaluated_miles: number;
  weather_coverage_complete: boolean;
  weather_coverage_pct: number;
  average_risk_score: number | null;
  max_wind_speed_mph: number | null;
  max_rain_rate_in_hr: number | null;
  max_snow_rate_in_hr: number | null;
  overall_risk_level: RiskLevel;
  overall_risk_label: RiskLabel;
}

export interface EvaluatedRoute {
  route_id: string;
  name: string;
  highways: string[];
  has_tolls: boolean;
  has_ferry: boolean;
  eta_method: 'segment_durations' | 'proportional';
  geometry: {
    type: 'LineString';
    coordinates: [number, number][];
  };
  summary: RouteSummary;
  checkpoints: Checkpoint[];
  segments: RouteSegment[];
  is_recommended: boolean;
}

export interface RouteEvaluationRequest {
  origin: {
    latitude: number;
    longitude: number;
    label?: string;
  };
  destination: {
    latitude: number;
    longitude: number;
    label?: string;
  };
  departure_time: string;
  load_weight: number;
  sampling_interval: SamplingInterval;
}

export interface RouteEvaluationResponse {
  routes: EvaluatedRoute[];
  recommended_route_id: string | null;
  recommendation_status: 'recommended' | 'no_safe_route' | 'incomplete_coverage' | 'no_routes';
  recommendation_explanation: string;
  weather_coverage_status: 'complete' | 'partial' | 'incomplete' | 'unavailable';
  routing_provider: string;
  routing_profile: string;
  truck_restrictions_supported: boolean;
  warnings: string[];
  metadata: {
    departure_time: string;
    load_weight_lb: number;
    sampling_interval_miles: SamplingInterval;
  };
}
