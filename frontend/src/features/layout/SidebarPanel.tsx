type SidebarPanelProps = {
  searchTerm: string;
  onSearchTermChange: (value: string) => void;
  severityFilter: string;
  onSeverityFilterChange: (value: string) => void;
  eventTypeFilter: string;
  onEventTypeFilterChange: (value: string) => void;
  vehicleFilter: string;
  onVehicleFilterChange: (value: string) => void;
  dateFromFilter: string;
  onDateFromFilterChange: (value: string) => void;
  dateToFilter: string;
  onDateToFilterChange: (value: string) => void;
  onResetFilters: () => void;
  onExportCsv: () => void;
  metrics: Record<string, number>;
  criticalCount: number;
  eventTypeOptions: string[];
  eventTypeLabels: Record<string, string>;
  severityLabels: Record<string, string>;
  vehicleOptions: Array<{ deviceId: string; label: string }>;
};

export function SidebarPanel({
  searchTerm,
  onSearchTermChange,
  severityFilter,
  onSeverityFilterChange,
  eventTypeFilter,
  onEventTypeFilterChange,
  vehicleFilter,
  onVehicleFilterChange,
  dateFromFilter,
  onDateFromFilterChange,
  dateToFilter,
  onDateToFilterChange,
  onResetFilters,
  onExportCsv,
  metrics,
  criticalCount,
  eventTypeOptions,
  eventTypeLabels,
  severityLabels,
  vehicleOptions,
}: SidebarPanelProps) {
  return (
    <aside className="panel">
      <h2 className="panel-title">Управление</h2>
      <div className="sidebar-actions">
        <button className="primary-button" onClick={onExportCsv}>
          Экспорт CSV
        </button>
        <button className="secondary-button" onClick={onResetFilters}>
          Сбросить фильтры
        </button>
      </div>
      <div className="scroll-container cards-scroll">
        <div className="cards cards-sidebar">
          <div className="card">Онлайн: {metrics.online_count ?? 0}</div>
          <div className="card">Оффлайн: {metrics.offline_count ?? 0}</div>
          <div className="card">Событий за 1ч: {metrics.events_last_hour ?? 0}</div>
          <div className="card">Событий за 24ч: {metrics.events_last_day ?? 0}</div>
        </div>
      </div>
      <p className="critical-counter">Критических в потоке: {criticalCount}</p>
      <div className="filters filters-sidebar">
        <input
          placeholder="Поиск по номеру или водителю"
          value={searchTerm}
          onChange={(event) => onSearchTermChange(event.target.value)}
        />
        <select
          value={severityFilter}
          onChange={(event) => onSeverityFilterChange(event.target.value)}
        >
          <option value="ALL">Все уровни</option>
          <option value="LOW">{severityLabels.LOW}</option>
          <option value="MEDIUM">{severityLabels.MEDIUM}</option>
          <option value="CRITICAL">{severityLabels.CRITICAL}</option>
        </select>
        <select
          value={eventTypeFilter}
          onChange={(event) => onEventTypeFilterChange(event.target.value)}
        >
          {eventTypeOptions.map((eventType) => (
            <option key={eventType} value={eventType}>
              {eventType === "ALL"
                ? "Все типы событий"
                : (eventTypeLabels[eventType] ?? eventType)}
            </option>
          ))}
        </select>
        <select
          value={vehicleFilter}
          onChange={(event) => onVehicleFilterChange(event.target.value)}
        >
          <option value="ALL">Все машины</option>
          {vehicleOptions.map((vehicleOption) => (
            <option key={vehicleOption.deviceId} value={vehicleOption.deviceId}>
              {vehicleOption.label}
            </option>
          ))}
        </select>
        <input
          type="datetime-local"
          value={dateFromFilter}
          onChange={(event) => onDateFromFilterChange(event.target.value)}
        />
        <input
          type="datetime-local"
          value={dateToFilter}
          onChange={(event) => onDateToFilterChange(event.target.value)}
        />
      </div>
    </aside>
  );
}
