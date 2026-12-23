# Plan — App del MVP (M2 en el teléfono y lo que le falta a la base)

Escrito por el agente el 2026-12-23 bajo el objetivo del CTO de avanzar sin pausa. Las decisiones marcadas **CTO** esperan su palabra; el resto se puede cambiar sin costo grande. Base: [`ux-flows.md`](ux-flows.md), [`DESIGN.md`](DESIGN.md), [`brand.md`](brand.md) (textos), [`plan-rls-v1.md`](plan-rls-v1.md), [`plan-storage-v1.md`](plan-storage-v1.md), [`plan-pipeline-v1.md`](plan-pipeline-v1.md).

## Orden (un PR por fila)
| # | PR | Issues | Depende de |
|---|---|---|---|
| 1 | Base para la app: migración `app_v1` | parte de M2-03, 05, 10, 13, 16 | pipeline mergeado |
| 2 | Cerca (lista) y detalle, sin sesión | M2-10, M2-14 | 1 |
| 3 | Sesión anónima, publicar avistamiento, cola sin red | M2-01 (parte), M2-03, M2-05 | 2 |
| 4 | Cuenta por correo, perfil y WhatsApp | M2-01, M2-02 | 3 |
| 5 | Publicar perdido, Mis avisos, reunido | M2-04, M2-16, M2-17 | 4 |
| 6 | Coincidencias "¿Es él?" y contacto | M2-13, M2-15 | 5 |
| 7 | Mapa | M2-11 | build propio |
| — | Buscar con foto | M2-12 | **gate M0 (CLA-28)** |

## Migración `app_v1`
- **`publish_report(...)`**: crea aviso, atributos y fotos en una transacción y devuelve el id. `security invoker`: valen los mismos permisos, políticas y topes de hoy. Lleva `client_ref uuid`, único por autor: si la respuesta se pierde y la cola reintenta, devuelve el aviso ya creado en vez de duplicarlo ni gastar otro cupo de la hora. Las fotos se suben antes; si nunca se publica, la limpieza de 24 h las borra.
- **`search_reports`**: parámetro `seen_since` (el filtro de fecha tiene que ir en la base porque hay paginación).
- **`closed_at`** en `reports`, puesta por la base al cambiar `status`. Un aviso reunido no se reabre.
- **`report_matches(report_id)`**: solo para el autor del aviso perdido. Devuelve las columnas públicas del otro aviso más `similarity` en dos niveles (`high`, `medium`); nunca el score ni `created_at` del par. Un solo aviso por autor: 10 avistamientos falsos de una cuenta no deben tapar al bueno. Umbrales sin calibrar.
- **`decide_match(match_id, is_same)`**: solo el autor del perdido, solo desde `suggested`. Rechazado = deja de salir.
- Todo con pgTAP por rol, como en `rls_v1`.

## Decisiones de la app
- **Datos:** `supabase-js` + TanStack Query. Respuestas validadas con Zod en el borde. Leer no crea sesión; la sesión anónima nace al publicar, no al abrir la app (el backlog decía "al abrir"): menos usuarios fantasma y menos datos guardados de quien solo mira.
- **Sesión guardada** en AsyncStorage, como indica Supabase, con `android:allowBackup=false` para que no salga en la copia de Google.
- **Ubicación:** se pide al tocar "Usar mi ubicación", con explicación antes del aviso del sistema. Sin permiso: elegir zona de una lista fija de Cochabamba. La búsqueda manda el centro redondeado a 3 decimales (unos 110 m): el servidor no necesita más.
- **Cola sin red:** un avistamiento a la vez en almacenamiento local, con la foto copiada al directorio de la app. Se envía al publicar, al volver la app al frente y al recuperar la señal. Se borra al confirmarse. Sin tarea en segundo plano en el MVP: el texto no promete más ("Se subirá cuando tengas señal" pasa a "Se subirá cuando abras la app con señal").
- **Foto:** cámara o galería, reducida a 1600 px y JPEG 80 en el teléfono, sin EXIF. La ubicación nunca se lee del EXIF.
- **Cuenta:** código por correo para convertir la sesión anónima sin perder avisos. Google necesita credenciales OAuth: **CTO**. Apple va con iOS (M4-14).
- **Mapa:** MapLibre con teselas de OpenFreeMap, sin clave ni tarjeta. No corre en Expo Go: necesita build propio. Elegir punto en F1 y F2 usa GPS o zona de la lista hasta que haya mapa.
- **Sin perro en la foto:** el aviso de F1 llega después, en Mis avisos, porque la foto se procesa al hacerse público el aviso.
- **Candidatos inmediatos** de F1 y F2: dependen de buscar con foto (gate). Hasta entonces, el texto es "Te avisamos si aparece uno parecido".

## Necesita al CTO
1. Cuenta de Supabase y proyecto activo, para probar contra la nube.
2. `android.package` / `ios.bundleIdentifier`: no se puede cambiar después de publicar. Propuesta: `app.claritaalrescate`.
3. Credenciales OAuth de Google y un SMTP para los códigos: el correo integrado de Supabase es solo para pruebas.
4. Dominio para universal links y la web pública, o quedarse con la URL de Supabase.

## Verificación por PR
`typecheck`, `lint`, `test`, `build`, pgTAP si toca la base; recorrido real en el emulador contra Supabase local, con y sin red, permisos negados y letra al 200 %; gate de UI y gate sensible en 1, 3, 4 y 6.
