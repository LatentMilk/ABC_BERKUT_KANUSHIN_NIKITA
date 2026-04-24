import {
  CircleMarker,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet";
import { Marker as LeafletMarker, divIcon, type PathOptions } from "leaflet";
import { useEffect, useRef } from "react";

import type {
  FleetEvent,
  GpsTrackPoint,
  Vehicle,
  VehiclePosition,
} from "../../shared/api/client";

type FleetMapProps = {
  vehicles: Vehicle[];
  positions: Record<string, VehiclePosition>;
  selectedDeviceId: string;
  selectedTrackPoints: GpsTrackPoint[];
  selectedEventPoints: FleetEvent[];
  focusDeviceId: string;
  focusSignal: number;
  onSelectVehicle: (deviceId: string) => void;
  onClearSelection: () => void;
};
const SEVERITY_LABELS: Record<string, string> = {
  LOW: "Низкий",
  MEDIUM: "Средний",
  CRITICAL: "Критический",
};

const DEFAULT_CENTER: [number, number] = [43.238949, 76.889709];

function buildVehicleIcon(isSelected: boolean) {
  return divIcon({
    className: isSelected ? "vehicle-marker vehicle-marker-selected" : "vehicle-marker",
    html: "🚗",
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

export function FleetMap({
  vehicles,
  positions,
  selectedDeviceId,
  selectedTrackPoints,
  selectedEventPoints,
  focusDeviceId,
  focusSignal,
  onSelectVehicle,
  onClearSelection,
}: FleetMapProps) {
  const severityToMarkerColor: Record<string, PathOptions> = {
    LOW: { color: "#16a34a", fillColor: "#22c55e" },
    MEDIUM: { color: "#ca8a04", fillColor: "#facc15" },
    CRITICAL: { color: "#dc2626", fillColor: "#ef4444" },
  };
  const markerRefs = useRef<Record<string, LeafletMarker | null>>({});
  const lastPanAtRef = useRef<number>(0);

  function ClearSelectionOnMapClick() {
    useMapEvents({
      click: () => {
        onClearSelection();
      },
    });
    return null;
  }

  function FocusSelectedVehicle() {
    const map = useMap();
    useEffect(() => {
      const focusedPosition = positions[focusDeviceId];
      if (!focusDeviceId || !focusedPosition) {
        return;
      }
      map.flyTo([focusedPosition.lat, focusedPosition.lon], Math.max(map.getZoom(), 14), {
        duration: 0.4,
      });
    }, [focusDeviceId, focusSignal, map]);
    return null;
  }

  function FollowSelectedVehicle() {
    const map = useMap();
    const selectedPosition = selectedDeviceId ? positions[selectedDeviceId] : undefined;
    useEffect(() => {
      if (!selectedDeviceId || !selectedPosition) {
        return;
      }
      const now = Date.now();
      if ((now - lastPanAtRef.current) < 700) {
        return;
      }
      const currentCenter = map.getCenter();
      const latDelta = selectedPosition.lat - currentCenter.lat;
      const lonDelta = selectedPosition.lon - currentCenter.lng;
      const movement = Math.sqrt(latDelta ** 2 + lonDelta ** 2);
      if (movement < 0.00012) {
        return;
      }
      lastPanAtRef.current = now;
      map.panTo([selectedPosition.lat, selectedPosition.lon], {
        animate: true,
        duration: 0.9,
        easeLinearity: 0.2,
        noMoveStart: true,
      });
    }, [map, selectedDeviceId, selectedPosition?.timestamp]);
    return null;
  }

  function ClosePopupWhenSelectionCleared() {
    const map = useMap();
    useEffect(() => {
      if (selectedDeviceId) {
        return;
      }
      map.closePopup();
    }, [map, selectedDeviceId, focusSignal]);
    return null;
  }

  function OpenSelectedVehiclePopup() {
    useEffect(() => {
      if (!selectedDeviceId) {
        return;
      }
      const marker = markerRefs.current[selectedDeviceId];
      if (!marker) {
        return;
      }
      marker.openPopup();
    }, [selectedDeviceId, focusSignal]);
    return null;
  }

  return (
    <MapContainer
      center={DEFAULT_CENTER}
      zoom={12}
      style={{ height: "420px", width: "100%" }}
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <ClearSelectionOnMapClick />
      <FocusSelectedVehicle />
      <FollowSelectedVehicle />
      <ClosePopupWhenSelectionCleared />
      <OpenSelectedVehiclePopup />
      {selectedDeviceId && selectedTrackPoints.length >= 2 ? (
        <Polyline
          key={`track-${selectedDeviceId}`}
          positions={selectedTrackPoints.map((point) => [point.lat, point.lon])}
          pathOptions={{ color: "#3b82f6", weight: 4, opacity: 0.8 }}
        />
      ) : null}
      {selectedDeviceId
        ? selectedEventPoints.map((eventItem) => {
        const markerColor = severityToMarkerColor[eventItem.severity] ?? {
          color: "#475569",
          fillColor: "#64748b",
        };
        return (
          <CircleMarker
            key={`event-${eventItem.id}`}
            center={[eventItem.lat, eventItem.lon]}
            radius={6}
            pathOptions={{
              ...markerColor,
              weight: 2,
              fillOpacity: 0.9,
            }}
          >
            <Popup>
              <div>
                <div>
                  <strong>{eventItem.event_type}</strong>
                </div>
                <div>Уровень: {SEVERITY_LABELS[eventItem.severity] ?? eventItem.severity}</div>
                <div>Время: {new Date(eventItem.timestamp).toLocaleString()}</div>
                <div>
                  Координаты: {eventItem.lat.toFixed(5)}, {eventItem.lon.toFixed(5)}
                </div>
              </div>
            </Popup>
          </CircleMarker>
        );
          })
        : null}
      {vehicles.map((vehicle) => {
        const position = positions[vehicle.device_id];
        if (!position) {
          return null;
        }
        const isSelected = selectedDeviceId === vehicle.device_id;
        return (
          <Marker
            key={vehicle.device_id}
            position={[position.lat, position.lon]}
            icon={buildVehicleIcon(isSelected)}
            ref={(markerInstance) => {
              markerRefs.current[vehicle.device_id] = markerInstance;
            }}
            eventHandlers={{
              click: () => onSelectVehicle(vehicle.device_id),
              popupclose: () => onClearSelection(),
            }}
          >
            <Popup autoPan={false}>
              <div>
                <div>{vehicle.license_plate}</div>
                <div>{vehicle.driver_name}</div>
                <div>Скорость: {position.speed_kph.toFixed(1)} км/ч</div>
                <div>{vehicle.is_online ? "онлайн" : "оффлайн"}</div>
              </div>
            </Popup>
        </Marker>
        );
      })}
    </MapContainer>
  );
}
