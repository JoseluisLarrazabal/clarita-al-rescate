# Checklist de accesibilidad (CLA-39)

Reglas: [`DESIGN.md`](DESIGN.md) §8. Cada PR con pantallas pasa la parte A. La parte B se hace en un teléfono real, antes de la beta y cuando cambie un flujo.

## A. En cada PR (emulador Android, 360 dp)
1. **Letra al 200 %:** `adb shell settings put system font_scale 2.0`. Nada cortado ni tapado; todo se alcanza con scroll. Volver a `1.0` al terminar.
2. **Áreas de toque:** 48 dp o más (`size.touch`), también en enlaces.
3. **Nombre y rol:** cada control tiene `accessibilityRole` y un nombre que se entiende sin ver la pantalla. Los iconos solos usan `IconButton`, que exige `label`. Revisar con `adb shell uiautomator dump --compressed`.
4. **Estado:** seleccionado, desactivado y ocupado van en `accessibilityState`; no solo en el color.
5. **Color:** los estados del aviso llevan icono y palabra (`StatusBadge`). Texto AA y bordes 3:1: `tokens.test.ts` los comprueba si se usan los tokens.
6. **Cambios que aparecen solos:** errores, vacíos y falta de señal se anuncian con `useAnnounce`, una vez y solo en la pantalla visible.
7. **Gestos:** deslizar, arrastrar o mantener presionado siempre tiene un botón equivalente.
8. **Teclado abierto:** el campo activo y el botón principal quedan a la vista. El error de un campo está escrito junto a él.
9. **Movimiento:** con "quitar animaciones" activado, nada se mueve más que un fundido y no se pierde información.
10. **Texto:** frases cortas, sin jerga; el error dice qué pasó y qué hacer ([`brand.md`](brand.md)).

## B. En un teléfono real, con lector de pantalla
TalkBack en Android; VoiceOver cuando haya iOS (M4-14). Con la pantalla sin mirar, solo deslizando y con doble toque:

| Flujo | Se logra si la persona puede |
|---|---|
| Cerca y detalle | Elegir zona, filtrar, abrir un aviso, saber su estado y volver |
| F1 "Vi un perrito" | Elegir foto, lugar y publicar; saber si quedó publicado o pendiente |
| F2 "Perdí a mi perrito" | Entrar a su cuenta, completar y corregir un error del formulario |
| F3 "¿Es él?" | Comparar, decidir y deshacer |
| F5 Contacto | Pedir, leer y aceptar o rechazar |

En cada uno: el orden de lectura sigue el orden visual, el foco entra en la hoja al abrirla y vuelve al control que la abrió, nada se lee dos veces y ningún control queda sin nombre.

## Estado
| Pantalla | A | B |
|---|---|---|
| Componentes base (#18) | Hecho, salvo 9 en dispositivo | Pendiente |
| Cerca y detalle (#24) | Hecho, salvo 9 en dispositivo | Pendiente |
| "Vi un perrito" | Hecho, salvo 9 en dispositivo | Pendiente |
| Entrar, perfil y cuenta en "Mis avisos" | Hecho, salvo 9 en dispositivo | Pendiente |
| "Perdí a mi perrito" | Hecho, salvo 9 en dispositivo | Pendiente |
| Mis avisos, aviso propio y edición | Pendiente en el emulador (solo revisión de código) | Pendiente |
| "Perritos parecidos" y la comparación "¿Es él?" | Pendiente en el emulador (solo revisión de código) | Pendiente |
| Pedir contacto en el detalle de un aviso | Pendiente en el emulador (solo revisión de código) | Pendiente |
| Solicitudes recibidas y enviadas | Pendiente en el emulador (solo revisión de código) | Pendiente |

**No verificado:** TalkBack y VoiceOver reales, en ninguna pantalla. No hay teléfono conectado a esta máquina; en el emulador solo se revisó el árbol de accesibilidad.
