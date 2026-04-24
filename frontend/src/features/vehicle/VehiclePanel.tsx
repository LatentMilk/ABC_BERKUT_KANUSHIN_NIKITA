import type { FleetEvent, Vehicle } from "../../shared/api/client";

type VehiclePanelData = {
  vehicle: Vehicle;
  last_speed_kph: number;
  recent_events: FleetEvent[];
};

type VehiclePanelProps = {
  vehicleCard: VehiclePanelData | null;
  onClearSelection: () => void;
  eventTypeLabels: Record<string, string>;
  severityLabels: Record<string, string>;
  onSelectVehicleFromEvent: (deviceId: string) => void;
};

export function VehiclePanel({
  vehicleCard,
  onClearSelection,
  eventTypeLabels,
  severityLabels,
  onSelectVehicleFromEvent,
}: VehiclePanelProps) {
  return (
    <aside className="panel">
      {vehicleCard ? (
        <>
          <div className="vehicle-panel-header">
            <h3>Карточка: {vehicleCard.vehicle.license_plate}</h3>
            <button className="secondary-button" onClick={onClearSelection}>
              × Закрыть
            </button>
          </div>
          <div className="vehicle-summary">
            <div className="vehicle-summary-item">
              <span className="vehicle-summary-label">Водитель</span>
              <span className="vehicle-summary-value">{vehicleCard.vehicle.driver_name}</span>
            </div>
            <div className="vehicle-summary-item">
              <span className="vehicle-summary-label">Последняя скорость</span>
              <span className="vehicle-summary-value">
                {vehicleCard.last_speed_kph.toFixed(1)} км/ч
              </span>
            </div>
            <div className="vehicle-summary-item">
              <span className="vehicle-summary-label">Статус</span>
              <span className="vehicle-summary-value">
                {vehicleCard.vehicle.is_online ? "Онлайн" : "Оффлайн"}
              </span>
            </div>
          </div>
          <h4>Последние события машины</h4>
          <div className="scroll-container table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Машина</th>
                  <th>Событие</th>
                  <th>Уровень</th>
                  <th>Время</th>
                </tr>
              </thead>
              <tbody>
                {vehicleCard.recent_events.map((eventItem) => (
                  <tr key={eventItem.id}>
                    <td>
                      <button
                        className="link-button"
                        onClick={() => onSelectVehicleFromEvent(eventItem.vehicle.device_id)}
                      >
                        {eventItem.vehicle.license_plate}
                      </button>
                    </td>
                    <td>{eventTypeLabels[eventItem.event_type] ?? eventItem.event_type}</td>
                    <td>{severityLabels[eventItem.severity] ?? eventItem.severity}</td>
                    <td>{new Date(eventItem.timestamp).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <>
          <h3>Карточка машины</h3>
          <p>Выбери машину на карте или кликни на номер в таблице событий.</p>
        </>
      )}
    </aside>
  );
}
