type DashboardCardsProps = {
  metrics: Record<string, number>;
};

export function DashboardCards({ metrics }: DashboardCardsProps) {
  return (
    <div className="cards">
      <div className="card">Онлайн: {metrics.online_count ?? 0}</div>
      <div className="card">Оффлайн: {metrics.offline_count ?? 0}</div>
      <div className="card">Событий за 1ч: {metrics.events_last_hour ?? 0}</div>
      <div className="card">Событий за 24ч: {metrics.events_last_day ?? 0}</div>
    </div>
  );
}
