import type { FleetEvent } from "../../shared/api/client";

type EventJournalProps = {
  events: FleetEvent[];
};

const severityLabels: Record<string, string> = {
  LOW: "Низкий",
  MEDIUM: "Средний",
  CRITICAL: "Критический",
};

const eventTypeLabels: Record<string, string> = {
  DROWSINESS: "Сонливость",
  SPEEDING: "Превышение скорости",
  HARSH_BRAKING: "Резкое торможение",
  COLLISION_WARNING: "Риск столкновения",
};

export function EventJournal({ events }: EventJournalProps) {
  return (
    <div className="journal">
      <h3>Журнал событий</h3>
      <table className="data-table">
        <thead>
          <tr>
            <th>Время</th>
            <th>Машина</th>
            <th>Событие</th>
            <th>Уровень</th>
            <th>Инцидент</th>
          </tr>
        </thead>
        <tbody>
          {events.slice(0, 30).map((event) => (
            <tr key={event.id}>
              <td>{new Date(event.timestamp).toLocaleTimeString()}</td>
              <td>{event.vehicle.license_plate}</td>
              <td>{eventTypeLabels[event.event_type] ?? event.event_type}</td>
              <td>
                <span className={`severity severity-${event.severity.toLowerCase()}`}>
                  {severityLabels[event.severity] ?? event.severity}
                </span>
              </td>
              <td>x{event.incident_count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
