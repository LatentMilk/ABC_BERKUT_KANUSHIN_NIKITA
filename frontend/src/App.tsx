import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { EventJournal } from "./features/events/EventJournal";
import { SidebarPanel } from "./features/layout/SidebarPanel";
import { FleetMap } from "./features/map/FleetMap";
import { VehiclePanel } from "./features/vehicle/VehiclePanel";
import {
  fetchDashboard,
  fetchEventsSince,
  fetchSnapshot,
  fetchVehicleCard,
  type GpsTrackPoint,
  type FleetEvent,
  type Vehicle,
  type VehiclePosition,
} from "./shared/api/client";

const WS_URL = import.meta.env.VITE_WS_BASE_URL ?? "ws://localhost:8000/ws/fleet/live";
const EVENT_TYPE_OPTIONS: string[] = [
  "ALL",
  "DROWSINESS",
  "SPEEDING",
  "HARSH_BRAKING",
  "COLLISION_WARNING",
];
const EVENT_TYPE_LABELS: Record<string, string> = {
  DROWSINESS: "Сонливость",
  SPEEDING: "Превышение скорости",
  HARSH_BRAKING: "Резкое торможение",
  COLLISION_WARNING: "Риск столкновения",
};
const SEVERITY_LABELS: Record<string, string> = {
  LOW: "Низкий",
  MEDIUM: "Средний",
  CRITICAL: "Критический",
};
const TRACK_COORDINATE_EPSILON = 0.000001;
const TRACK_POINTS_LIMIT = 30;
const EVENT_POINTS_LIMIT = 30;
const POSITION_SMOOTHING_ALPHA = 0.35;

function isEventOnVisibleTrackPoint(
  eventItem: FleetEvent,
  trackPoints: GpsTrackPoint[],
  coordinateEpsilon: number,
): boolean {
  for (const trackPoint of trackPoints) {
    const latDelta = Math.abs(eventItem.lat - trackPoint.lat);
    const lonDelta = Math.abs(eventItem.lon - trackPoint.lon);
    if (latDelta <= coordinateEpsilon && lonDelta <= coordinateEpsilon) {
      return true;
    }
  }
  return false;
}

function smoothVehiclePosition(
  previousPosition: VehiclePosition | undefined,
  nextPosition: VehiclePosition,
): VehiclePosition {
  if (!previousPosition) {
    return nextPosition;
  }
  return {
    ...nextPosition,
    lat:
      previousPosition.lat +
      ((nextPosition.lat - previousPosition.lat) * POSITION_SMOOTHING_ALPHA),
    lon:
      previousPosition.lon +
      ((nextPosition.lon - previousPosition.lon) * POSITION_SMOOTHING_ALPHA),
  };
}

function exportEventsCsv(events: FleetEvent[]): void {
  const rows = [
    ["timestamp", "event_type", "severity", "device_id", "license_plate", "incident_count"],
    ...events.map((event) => [
      event.timestamp,
      event.event_type,
      event.severity,
      event.vehicle.device_id,
      event.vehicle.license_plate,
      String(event.incident_count),
    ]),
  ];
  const csvContent = rows.map((row) => row.join(",")).join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "events.csv";
  link.click();
  URL.revokeObjectURL(url);
}

export default function App() {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [events, setEvents] = useState<FleetEvent[]>([]);
  const [dashboard, setDashboard] = useState<Record<string, number>>({});
  const [vehiclePositions, setVehiclePositions] = useState<Record<string, VehiclePosition>>({});
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");
  const [vehicleCard, setVehicleCard] = useState<{
    vehicle: Vehicle;
    last_speed_kph: number;
    recent_events: FleetEvent[];
    recent_track_points: GpsTrackPoint[];
  } | null>(null);
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [severityFilter, setSeverityFilter] = useState<string>("ALL");
  const [eventTypeFilter, setEventTypeFilter] = useState<string>("ALL");
  const [vehicleFilter, setVehicleFilter] = useState<string>("ALL");
  const [dateFromFilter, setDateFromFilter] = useState<string>("");
  const [dateToFilter, setDateToFilter] = useState<string>("");
  const [lastEventCursor, setLastEventCursor] = useState<string>("");
  const [loadError, setLoadError] = useState<string>("");
  const [selectedTrackPoints, setSelectedTrackPoints] = useState<GpsTrackPoint[]>([]);
  const [selectedEventPoints, setSelectedEventPoints] = useState<FleetEvent[]>([]);
  const lastEventCursorRef = useRef<string>("");
  const selectedDeviceIdRef = useRef<string>("");
  const selectedRequestIdRef = useRef<number>(0);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptsRef = useRef<number>(0);
  const lastMessageTsRef = useRef<number>(Date.now());
  const [mapFocusTarget, setMapFocusTarget] = useState<string>("");
  const [mapFocusSignal, setMapFocusSignal] = useState<number>(0);

  const resetAllFilters = useCallback(() => {
    setSearchTerm("");
    setSeverityFilter("ALL");
    setEventTypeFilter("ALL");
    setVehicleFilter("ALL");
    setDateFromFilter("");
    setDateToFilter("");
  }, []);

  const clearSelectedVehicle = useCallback(() => {
    selectedRequestIdRef.current += 1;
    selectedDeviceIdRef.current = "";
    setSelectedDeviceId("");
    setVehicleCard(null);
    setSelectedTrackPoints([]);
    setSelectedEventPoints([]);
    setMapFocusTarget("");
    setMapFocusSignal((previousSignal) => previousSignal + 1);
    resetAllFilters();
  }, [resetAllFilters]);

  const selectVehicle = useCallback((deviceId: string) => {
    selectedDeviceIdRef.current = deviceId;
    setSelectedDeviceId(deviceId);
    setVehicleFilter(deviceId || "ALL");
    setMapFocusTarget(deviceId);
    setMapFocusSignal((previousSignal) => previousSignal + 1);
  }, []);

  const appendTrackPoint = useCallback(
    (point: {
      deviceId: string;
      lat: number;
      lon: number;
      speedKph: number;
      heading: number;
      timestamp: string;
    }) => {
      if (!selectedDeviceIdRef.current || selectedDeviceIdRef.current !== point.deviceId) {
        return;
      }
      setSelectedTrackPoints((previousTrackPoints) => {
        const lastPoint =
          previousTrackPoints.length > 0
            ? previousTrackPoints[previousTrackPoints.length - 1]
            : undefined;
        const isSamePosition =
          lastPoint !== undefined &&
          Math.abs(lastPoint.lat - point.lat) < 0.000001 &&
          Math.abs(lastPoint.lon - point.lon) < 0.000001;
        if (isSamePosition) {
          return previousTrackPoints;
        }
        const nextTrackPoints: GpsTrackPoint[] = [
          ...previousTrackPoints,
          {
            id: Date.now(),
            vehicle: 0,
            timestamp: point.timestamp,
            lat: point.lat,
            lon: point.lon,
            speed_kph: point.speedKph,
            heading: point.heading,
          },
        ];
        return nextTrackPoints.slice(-TRACK_POINTS_LIMIT);
      });
    },
    [],
  );

  const syncFromSnapshotAndCursor = useCallback(async () => {
    const previousCursor = lastEventCursorRef.current;
    const [snapshot, freshDashboard] = await Promise.all([fetchSnapshot(), fetchDashboard()]);
    const positionsMap = snapshot.vehicle_positions.reduce<Record<string, VehiclePosition>>(
      (accumulator, currentPosition) => {
        accumulator[currentPosition.device_id] = currentPosition;
        return accumulator;
      },
      {},
    );
    setVehicles(snapshot.vehicles);
    setVehiclePositions(positionsMap);
    setDashboard(freshDashboard);
    if (previousCursor) {
      const newEvents = await fetchEventsSince(previousCursor);
      if (newEvents.length > 0) {
        setEvents((prevEvents) => [...newEvents, ...prevEvents].slice(0, 200));
        const newestTimestamp = newEvents[0]?.timestamp;
        if (newestTimestamp) {
          setLastEventCursor(newestTimestamp);
          lastEventCursorRef.current = newestTimestamp;
        }
      }
      return;
    }
    setEvents(snapshot.events);
    const snapshotCursor = snapshot.last_event_timestamp ?? "";
    setLastEventCursor(snapshotCursor);
    lastEventCursorRef.current = snapshotCursor;
  }, []);

  const reconnectWebSocket = useCallback(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.close();
    }
  }, []);

  useEffect(() => {
    void syncFromSnapshotAndCursor()
      .then(() => {
        setLoadError("");
      })
      .catch(() => {
        setLoadError("Не удалось загрузить данные с backend. Проверь docker-compose.");
      });
  }, [syncFromSnapshotAndCursor]);

  useEffect(() => {
    let isUnmounted = false;

    const connect = () => {
      wsRef.current = new WebSocket(WS_URL);
      wsRef.current.onopen = () => {
        reconnectAttemptsRef.current = 0;
        lastMessageTsRef.current = Date.now();
        wsRef.current?.send(JSON.stringify({ type: "ping" }));
        void syncFromSnapshotAndCursor()
          .then(() => {
            setLoadError("");
          })
          .catch(() => {
            setLoadError("Не удалось синхронизировать snapshot после reconnect.");
          });
      };
      wsRef.current.onmessage = (message) => {
        lastMessageTsRef.current = Date.now();
        const payload = JSON.parse(message.data) as Record<string, unknown>;
        if (payload.type === "event_created") {
          const currentCursor = lastEventCursorRef.current;
          if (currentCursor) {
            void fetchEventsSince(currentCursor).then((newEvents) => {
              if (newEvents.length === 0) {
                return;
              }
              setEvents((prevEvents) => [...newEvents, ...prevEvents].slice(0, 200));
              if (selectedDeviceIdRef.current) {
                setSelectedEventPoints((previousPoints) => {
                  const selectedId = selectedDeviceIdRef.current;
                  const relevantEvents = newEvents.filter(
                    (eventItem) => eventItem.vehicle.device_id === selectedId,
                  );
                  if (relevantEvents.length === 0) {
                    return previousPoints;
                  }
                  const nextPoints = [...relevantEvents, ...previousPoints];
                  const uniqueById = new Map<number, FleetEvent>();
                  for (const eventItem of nextPoints) {
                    uniqueById.set(eventItem.id, eventItem);
                  }
                  return Array.from(uniqueById.values()).slice(0, EVENT_POINTS_LIMIT);
                });
              }
              const newestTimestamp = newEvents[0]?.timestamp;
              if (newestTimestamp) {
                setLastEventCursor(newestTimestamp);
                lastEventCursorRef.current = newestTimestamp;
              }
            });
          } else {
            void syncFromSnapshotAndCursor();
          }
          void fetchDashboard().then(setDashboard);
        }
        if (payload.type === "gps_update") {
          const deviceId = String(payload.device_id ?? "");
          const lat = Number(payload.lat ?? NaN);
          const lon = Number(payload.lon ?? NaN);
          const speedKph = Number(payload.speed_kph ?? NaN);
          const heading = Number(payload.heading ?? NaN);
          const timestamp = String(payload.timestamp ?? "");
          if (deviceId && Number.isFinite(lat) && Number.isFinite(lon)) {
            setVehiclePositions((previous) => ({
              ...previous,
              [deviceId]: smoothVehiclePosition(previous[deviceId], {
                device_id: deviceId,
                lat,
                lon,
                speed_kph: Number.isFinite(speedKph) ? speedKph : 0,
                heading: Number.isFinite(heading) ? heading : 0,
                timestamp,
              }),
            }));
            appendTrackPoint({
              deviceId,
              lat,
              lon,
              speedKph: Number.isFinite(speedKph) ? speedKph : 0,
              heading: Number.isFinite(heading) ? heading : 0,
              timestamp,
            });
          }
        }
        if (payload.type === "gps_batch") {
          const updates = Array.isArray(payload.updates)
            ? (payload.updates as Array<Record<string, unknown>>)
            : [];
          setVehiclePositions((previous) => {
            const next = { ...previous };
            for (const update of updates) {
              const deviceId = String(update.device_id ?? "");
              const lat = Number(update.lat ?? NaN);
              const lon = Number(update.lon ?? NaN);
              const speedKph = Number(update.speed_kph ?? NaN);
              const heading = Number(update.heading ?? NaN);
              const timestamp = String(update.timestamp ?? "");
              if (!deviceId || !Number.isFinite(lat) || !Number.isFinite(lon)) {
                continue;
              }
              next[deviceId] = smoothVehiclePosition(next[deviceId], {
                device_id: deviceId,
                lat,
                lon,
                speed_kph: Number.isFinite(speedKph) ? speedKph : 0,
                heading: Number.isFinite(heading) ? heading : 0,
                timestamp,
              });
              appendTrackPoint({
                deviceId,
                lat,
                lon,
                speedKph: Number.isFinite(speedKph) ? speedKph : 0,
                heading: Number.isFinite(heading) ? heading : 0,
                timestamp,
              });
            }
            return next;
          });
        }
      };
      wsRef.current.onclose = () => {
        if (isUnmounted) {
          return;
        }
        setLoadError("WebSocket отключен. Переподключаемся...");
        const reconnectDelayMs = Math.min(
          30_000,
          1_000 * 2 ** reconnectAttemptsRef.current,
        );
        reconnectAttemptsRef.current += 1;
        reconnectTimerRef.current = setTimeout(connect, reconnectDelayMs);
      };
    };

    connect();
    return () => {
      isUnmounted = true;
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [appendTrackPoint, syncFromSnapshotAndCursor]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState !== "visible") {
        return;
      }
      void syncFromSnapshotAndCursor();
      reconnectWebSocket();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [reconnectWebSocket, syncFromSnapshotAndCursor]);

  useEffect(() => {
    const heartbeatInterval = setInterval(() => {
      if (document.visibilityState !== "visible") {
        return;
      }
      const hasStaleStream = Date.now() - lastMessageTsRef.current > 20_000;
      if (hasStaleStream) {
        void syncFromSnapshotAndCursor();
        reconnectWebSocket();
      }
    }, 10_000);
    return () => {
      clearInterval(heartbeatInterval);
    };
  }, [reconnectWebSocket, syncFromSnapshotAndCursor]);

  useEffect(() => {
    selectedDeviceIdRef.current = selectedDeviceId;
    if (!selectedDeviceId) {
      setVehicleCard(null);
      setSelectedTrackPoints([]);
      setSelectedEventPoints([]);
      return;
    }
    selectedRequestIdRef.current += 1;
    const currentRequestId = selectedRequestIdRef.current;
    void fetchVehicleCard(selectedDeviceId, {
      eventsLimit: EVENT_POINTS_LIMIT,
      trackPointsLimit: TRACK_POINTS_LIMIT,
    }).then((response) => {
      if (
        selectedDeviceIdRef.current !== selectedDeviceId ||
        currentRequestId !== selectedRequestIdRef.current
      ) {
        return;
      }
      setVehicleCard(response);
      setSelectedTrackPoints(response.recent_track_points);
      if (response.recent_events.length > 0) {
        setSelectedEventPoints(response.recent_events);
        return;
      }
      const fallbackEvents = events
        .filter((eventItem) => eventItem.vehicle.device_id === selectedDeviceId)
        .slice(0, EVENT_POINTS_LIMIT);
      setSelectedEventPoints(fallbackEvents);
    });
  }, [events, selectedDeviceId]);

  const criticalCount = useMemo(
    () => events.filter((event) => event.severity === "CRITICAL").length,
    [events],
  );
  const filteredEvents = useMemo(
    () =>
      events.filter((event) => {
        const matchesSearch =
          `${event.vehicle.license_plate} ${event.vehicle.driver_name} ${event.event_type}`
          .toLowerCase()
          .includes(searchTerm.toLowerCase());
        const matchesSeverity =
          severityFilter === "ALL" || event.severity === severityFilter;
        const matchesEventType =
          eventTypeFilter === "ALL" || event.event_type === eventTypeFilter;
        const matchesVehicle =
          vehicleFilter === "ALL" || event.vehicle.device_id === vehicleFilter;
        const matchesSelectedVehicle =
          !selectedDeviceId || event.vehicle.device_id === selectedDeviceId;
        const eventDate = new Date(event.timestamp);
        const fromDate = dateFromFilter ? new Date(dateFromFilter) : null;
        const toDate = dateToFilter ? new Date(dateToFilter) : null;
        const matchesFromDate = fromDate ? eventDate >= fromDate : true;
        const matchesToDate = toDate ? eventDate <= toDate : true;
        return (
          matchesSearch &&
          matchesSeverity &&
          matchesEventType &&
          matchesVehicle &&
          matchesSelectedVehicle &&
          matchesFromDate &&
          matchesToDate
        );
      }),
    [
      events,
      searchTerm,
      severityFilter,
      eventTypeFilter,
      vehicleFilter,
      selectedDeviceId,
      dateFromFilter,
      dateToFilter,
    ],
  );
  const selectedEventPointsOnTrack = useMemo(() => {
    return selectedEventPoints.filter((eventItem) =>
      isEventOnVisibleTrackPoint(eventItem, selectedTrackPoints, TRACK_COORDINATE_EPSILON),
    );
  }, [selectedEventPoints, selectedTrackPoints]);

  return (
    <main className="layout">
      <h1 className="page-title">Мониторинг автопарка</h1>
      {loadError ? (
        <div className="journal">
          <strong>Ошибка:</strong> {loadError}
        </div>
      ) : null}
      <div className="dispatcher-layout">
        <SidebarPanel
          searchTerm={searchTerm}
          onSearchTermChange={setSearchTerm}
          severityFilter={severityFilter}
          onSeverityFilterChange={setSeverityFilter}
          eventTypeFilter={eventTypeFilter}
          onEventTypeFilterChange={setEventTypeFilter}
          vehicleFilter={vehicleFilter}
          onVehicleFilterChange={setVehicleFilter}
          dateFromFilter={dateFromFilter}
          onDateFromFilterChange={setDateFromFilter}
          dateToFilter={dateToFilter}
          onDateToFilterChange={setDateToFilter}
          onResetFilters={resetAllFilters}
          onExportCsv={() => exportEventsCsv(filteredEvents)}
          metrics={dashboard}
          criticalCount={criticalCount}
          eventTypeOptions={EVENT_TYPE_OPTIONS}
          eventTypeLabels={EVENT_TYPE_LABELS}
          severityLabels={SEVERITY_LABELS}
          vehicleOptions={vehicles.map((vehicle) => ({
            deviceId: vehicle.device_id,
            label: `${vehicle.license_plate} / ${vehicle.driver_name}`,
          }))}
        />
        <section className="panel panel-map">
          {Object.keys(vehiclePositions).length === 0 ? (
            <div className="journal">
              <p>Ожидание первых GPS-данных... Карта обновится автоматически.</p>
            </div>
          ) : null}
          <FleetMap
            vehicles={vehicles}
            positions={vehiclePositions}
            selectedDeviceId={selectedDeviceId}
            selectedTrackPoints={selectedTrackPoints}
            selectedEventPoints={selectedEventPointsOnTrack}
            focusDeviceId={mapFocusTarget || selectedDeviceId}
            focusSignal={mapFocusSignal}
            onSelectVehicle={selectVehicle}
            onClearSelection={clearSelectedVehicle}
          />
          <EventJournal
            events={filteredEvents}
            selectedDeviceId={selectedDeviceId}
            onSelectVehicle={selectVehicle}
          />
        </section>
        <VehiclePanel
          vehicleCard={vehicleCard}
          onClearSelection={clearSelectedVehicle}
          eventTypeLabels={EVENT_TYPE_LABELS}
          severityLabels={SEVERITY_LABELS}
          onSelectVehicleFromEvent={selectVehicle}
        />
      </div>
    </main>
  );
}
