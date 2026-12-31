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

// El día en que se perdió. Se guarda al mediodía local (hoy: ahora), que es lo que la base redondea.
const noonOrNow = (date: Date, now: number) => new Date(Math.min(date.getTime(), now)).toISOString();

export function daysAgo(days: number, now = Date.now()) {
  if (days === 0) return new Date(now).toISOString();
  const date = new Date(now);
  date.setDate(date.getDate() - days);
  date.setHours(12, 0, 0, 0);
  return noonOrNow(date, now);
}

/** Pone las barras mientras se escribe: "09122026" → "09/12/2026". */
export function maskDay(text: string) {
  const digits = text.replace(/\D/g, "").slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join("/");
}

/** null: no es una fecha "dd/mm/aaaa", es futura o anterior a 2020 (la base no la acepta). */
export function parseDay(input: string, now = Date.now()): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(input);
  if (!match) return null;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(year, month - 1, day, 12);
  // 31/02 no existe: Date lo correría a marzo.
  if (date.getDate() !== day || date.getMonth() !== month - 1 || year < 2020) return null;
  const tomorrow = new Date(now);
  tomorrow.setHours(24, 0, 0, 0);
  return date < tomorrow ? noonOrNow(date, now) : null;
}

export function dayInput(iso: string) {
  const date = new Date(iso);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(date.getDate())}/${two(date.getMonth() + 1)}/${date.getFullYear()}`;
}
