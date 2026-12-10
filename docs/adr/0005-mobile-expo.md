# ADR-0005 — App móvil con Expo

- Estado: aceptado · 2026-12-09 (decisión del CTO)
- Contexto: cámara, GPS y push son núcleo. iOS + Android con 1 dev.
- Decisión: Expo (SDK actual) + Expo Router + TypeScript. TanStack Query (estado de servidor), Zod (validación compartida), react-hook-form, NativeWind (tokens del design system), expo-camera / expo-image-picker / expo-location / expo-notifications / expo-image, react-native-maps. EAS Build y updates OTA.
- Disenso registrado: el Escéptico del council propuso PWA primero para posponer stores y la cuenta Apple. Se revisa tras la beta (M4).
- Versiones y APIs exactas: se confirman con Context7 al implementar (no verificadas aquí).
