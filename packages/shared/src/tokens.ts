// Tokens de docs/DESIGN.md: único lugar con los hex. Sin imports en runtime, para que
// Node y Tailwind puedan cargar este archivo directamente.
import type { ReportKind } from "./enums";

export const color = {
  bg: "#EFF2EE",
  surface: "#FBFCFA",
  ink: "#16241F",
  "ink-2": "#3B4B45",
  line: "#6F8078",
  primary: "#1E5B50",
  // "Presionado: oscurecer 8 %" aplicado a primary.
  "primary-pressed": "#1C544A",
  "on-primary": "#FFFFFF",
  selected: "#CFE5DC",
  accent: "#F2B544",
} as const;

// icon: nombre del icono en Lucide.
export const status = {
  lost: { label: "Perdido", icon: "circle-alert", fill: "#8F1D2C", text: "#FFFFFF", ring: "#8F1D2C" },
  shelter: { label: "En refugio", icon: "house", fill: "#3C76B8", text: "#FFFFFF", ring: "#234F85" },
  community: { label: "Comunitario", icon: "users", fill: "#A38BCB", text: "#16241F", ring: "#5B4584" },
  sighted: { label: "Avistado", icon: "eye", fill: "#F2B544", text: "#16241F", ring: "#8A5B00" },
  reunited: { label: "Reunido", icon: "circle-check", fill: "#D9F0B0", text: "#22380A", ring: "#4F7A17" },
} as const;

// El enum de la base dice "sheltered"; el token, "shelter". "reunited" sale de report_status.
export const statusForKind = {
  lost: "lost",
  sighted: "sighted",
  sheltered: "shelter",
  community: "community",
} as const satisfies Record<ReportKind, keyof typeof status>;

export const typography = {
  family: {
    display: "Gabarito_700Bold",
    "display-extra": "Gabarito_800ExtraBold",
    text: "Figtree_500Medium",
    "text-semibold": "Figtree_600SemiBold",
    "text-bold": "Figtree_700Bold",
  },
  // [tamaño, interlineado]. 14 es el mínimo absoluto.
  size: {
    meta: [14, 18],
    body: [16, 22],
    card: [18, 22],
    title: [24, 30],
    greeting: [28, 32],
    name: [36, 40],
  },
} as const;

export const radius = { badge: 8, photo: 14, card: 20, bar: 28, pill: 999 } as const;

export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24 } as const;

// Medidas fijas: margen lateral, target táctil mínimo, botón primario, foto de tarjeta e insignia.
export const size = { screen: 20, touch: 48, cta: 56, photo: 84, badge: 28 } as const;

// Sombras tintadas con primary (el sufijo es el alfa). Solo barra, hojas y tarjetas sobre mapa.
export const elevation = {
  card: `0px 6px 16px -8px ${color.primary}4D`,
  bar: `0px -10px 28px -6px ${color.primary}2E`,
} as const;

export const motion = {
  // progress: una pasada del indicador de carga. toast: cuánto queda a la vista.
  duration: { fast: 120, base: 200, progress: 1000, toast: 4000 },
  spring: { stiffness: 100, damping: 20 },
  pressedScale: 0.98,
} as const;
