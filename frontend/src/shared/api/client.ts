export type Vehicle = {
  id: number;
  device_id: string;
  license_plate: string;
  driver_name: string;
  last_seen_at: string;
  is_online: boolean;
};

export type FleetEvent = {
  id: number;
  event_type: string;
  severity: string;
  timestamp: string;
  lat: number;
  lon: number;
  incident_count: number;
  vehicle: Vehicle;
};

export type VehiclePosition = {
  device_id: string;
  lat: number;
  lon: number;
  speed_kph: number;
  heading: number;
  timestamp: string;
};

export type GpsTrackPoint = {
  id: number;
  vehicle: number;
  timestamp: string;
  lat: number;
  lon: number;
  speed_kph: number;
  heading: number;
};

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000/api";

export async function fetchVehicles(): Promise<Vehicle[]> {
  const response = await fetch(`${API_BASE_URL}/vehicles`);
  return await response.json();
}

export async function fetchEvents(): Promise<FleetEvent[]> {
  const response = await fetch(`${API_BASE_URL}/events`);
  return await response.json();
}

export async function fetchEventsSince(since: string): Promise<FleetEvent[]> {
  const response = await fetch(`${API_BASE_URL}/events?since=${encodeURIComponent(since)}`);
  return await response.json();
}

export async function fetchDashboard(): Promise<Record<string, number>> {
  const response = await fetch(`${API_BASE_URL}/dashboard`);
  return await response.json();
}

export async function fetchSnapshot(): Promise<{
  last_event_timestamp: string | null;
  last_gps_timestamp: string | null;
  vehicles: Vehicle[];
  vehicle_positions: VehiclePosition[];
  events: FleetEvent[];
}> {
  const response = await fetch(`${API_BASE_URL}/snapshot`);
  return await response.json();
}

export async function fetchVehicleCard(deviceId: string): Promise<{
  vehicle: Vehicle;
  last_speed_kph: number;
  recent_events: FleetEvent[];
  recent_track_points: GpsTrackPoint[];
}> {
  const response = await fetch(`${API_BASE_URL}/vehicles/${deviceId}`);
  return await response.json();
}
