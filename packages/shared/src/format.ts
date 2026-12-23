// distance_m se mide contra el centro de una zona de 330 m a 1 km: por debajo de 500 m no se da cifra.
export function formatDistance(meters: number): string {
  if (meters < 500) return "muy cerca";
  return `${(meters / 1000).toFixed(1).replace(".", ",")}\u00a0km`;
}

// Los espacios entre cifra y unidad son de no separación: con letra grande no queda "2" arriba y "h" abajo.
// seen_at viene redondeado hacia abajo a 15 min: los minutos también van de 15 en 15.
export function formatTimeAgo(iso: string, now = Date.now()): string {
  const minutes = Math.floor((now - Date.parse(iso)) / 60_000);
  // Incluye fechas en el futuro (reloj del teléfono atrasado).
  if (minutes < 15) return "hace un momento";
  if (minutes < 60) return `hace ${minutes - (minutes % 15)}\u00a0min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `hace ${hours}\u00a0h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return days === 1 ? "hace 1\u00a0día" : `hace ${days}\u00a0días`;
  const weeks = Math.floor(days / 7);
  return weeks === 1 ? "hace 1\u00a0semana" : `hace ${weeks}\u00a0semanas`;
}
