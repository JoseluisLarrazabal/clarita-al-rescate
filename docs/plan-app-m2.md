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
Hecha (`20261223200000_app_v1.sql`). Llamadas, ejemplos y códigos de error: [`../supabase/README.md`](../supabase/README.md). Lo decidido al construirla:
- **`publish_report(...)`**: crea aviso, atributos y fotos en una transacción y devuelve el id. `security invoker`: valen los mismos permisos, políticas y topes de antes. Lleva `client_ref uuid`, único por autor: si la respuesta se pierde y la cola reintenta, devuelve el aviso ya creado sin duplicarlo ni gastar cupo, también con dos llamadas a la vez. Las fotos se suben antes; si nunca se publica, la limpieza de 24 h las borra.
- **El insert directo en `reports` se mantiene:** con `security invoker` la función necesita esos mismos permisos, y el insert suelto no permite nada que ella no permita (mismas políticas y tope). Lo único que se puede hacer por ahí es un aviso sin fotos. La app publica solo por la función.
- **`search_reports`**: `seen_since` compara con la `seen_at` redondeada, la que ya es pública (con la exacta, afinando el filtro se deducía). La regla de "público" va en línea, como en `match_reports`: con 10.000 avisos y el índice recorriendo casi todos, pasó de 77–260 ms a 12–36 ms (p50, máquina cargada).
- **`closed_at`** en `reports`, puesta por la base al salir de `active` y borrada al volver; de `closed` a `reunited` toma la fecha del reencuentro. `reunited` es final. Reabrir desde `closed` gasta un cupo de la hora (el mismo tope de publicar): abrir y cerrar en bucle recalcularía coincidencias bajo un candado global.
- **`report_matches(report_id)`**: solo el autor de un perdido activo y no oculto. Columnas públicas del otro aviso, `match_id`, `match_status` y `similarity`; nunca score ni fechas del par. Uno por autor (el confirmado y, si no, el mejor), sin rechazados ni avisos que ya no son públicos, máximo 20.
- **`similarity` (provisional, SIN CALIBRAR):** `high` con score ≥ 0,65, `medium` el resto; vive en `private.similarity`. No hay piso: esconder por score puede esconder al perro correcto (distancia y fecha solas dan R@10 0,86). El 0,65 sale de la caché de embeddings de la fase 2 de [`ml/benchmark-preliminar.md`](ml/benchmark-preliminar.md) (Tulum, DINOv2 con recorte, mismos pesos del híbrido; 82 pares del mismo perro y 7.424 de perros distintos): entre los 10 primeros de cada consulta, con ≥ 0,65 el 56 % es el mismo perro (contra ~10 % con ≥ 0,45), lo pasan el 23 % de los pares correctos y el 0,2 % de los otros. Es otra zona y el recorte no es el de producción (sin el margen del 10 %): se recalibra con fotos de Cochabamba.
- **`decide_match(match_id, is_same)`**: solo el autor del perdido, solo desde `suggested`, con quién y cuándo. **Se puede deshacer** (sin `is_same`): un toque por error en "No es" escondería para siempre al perro que se busca, y deshacer no afecta a nadie más.
- **Mis avisos sin función propia:** con las políticas de hoy el autor lee sus avisos, atributos, fotos y solicitudes; faltaba solo el permiso de lectura de `bbox`. `storage_path`, `embedding` y `score` siguen sin lectura. Las coincidencias, con `report_matches` por cada perdido activo.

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
