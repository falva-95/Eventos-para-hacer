# Funciones locales (sin login) — v3

Pedido de Fran (5 dic): guardar eventos, ocultar, recordar filtros, compartir y recordatorio en calendario. Sin exportar/importar. Todo en el dispositivo, sin servidor.

## Almacenamiento
- `localStorage`, una sola clave `eventos:v1` con JSON `{guardados:{[id]:{ev, guardadoEl}}, ocultos:{[id]:fin}, filtros:{donde, sanIsidro, cats:[], gratis}}`. Envolver lectura/escritura en try/catch (modo privado, cuota): si falla, la app sigue sin persistir.
- `guardados` guarda una **copia completa del evento** (`ev`) para que siga existiendo aunque `events.json` se renueve. Al cargar datos nuevos, si el id existe en `events.json`, refrescar la copia con la versión nueva.
- Limpieza al iniciar: borrar `ocultos` y `guardados` cuyo `fin` sea anterior a hoy − 7 días.
- Pedir almacenamiento persistente una vez: `navigator.storage?.persist?.()` (sin UI).

## 1. Guardar → "Mis planes"
- En cada fila de la agenda: un botón ícono marcador (bookmark SVG 18px) alineado a la derecha, 44×44 de área táctil, que NO abre el detalle (stopPropagation). Lleno en ink cuando está guardado. `aria-pressed`.
- En el detalle: botón "Guardar" / "Guardado" junto a las acciones (secundario).
- Vista "Mis planes": acceso desde el encabezado, un botón ícono marcador al lado de la lupa con contador chico si hay guardados. Muestra los guardados agrupados por fecha (como la búsqueda), próximos primero, y los ya pasados en un bloque colapsado "Ya pasaron". Estado vacío: "Todavía no guardaste planes. Tocá el marcador de un evento para tenerlo acá". Volver con "Cerrar" o Esc.
- Un guardado cuyo id ya no está en `events.json` se muestra igual desde la copia, con la nota muted "Ya no figura en la agenda actual".
- Feedback: al guardar, el ícono hace una escala breve 0.85→1 en 200ms `--ease-out` (feedback, frecuencia decenas/sesión, sutil). Un aviso abajo (toast) "Guardado en Mis planes" con acción "Ver" que entra desde abajo 200ms y se va solo a los 2.5s; al quitar, "Quitado de Mis planes" con "Deshacer".

## 2. Ocultar
- En el detalle: botón de texto "No me interesa" (muted, al final de las acciones). Al tocarlo: vuelve a la agenda, el evento desaparece y toast "Ocultaste {título}" con "Deshacer".
- Los ocultos no aparecen en agenda, puntos de la tira, conteos, "También abiertos" ni búsqueda. Sí aparecen en Mis planes si además están guardados (guardar gana: guardar un oculto lo des-oculta).
- Al final de la agenda, si hay ocultos ese día: link muted "Mostrar N ocultos" que los lista con opción "Volver a mostrar".

## 3. Recordar filtros
- Persistir Dónde, Solo San Isidro, categorías de "Qué hacer" y Solo gratis cada vez que cambian; restaurarlos al abrir. "Limpiar" también limpia lo guardado. No persistir el día elegido ni la búsqueda.

## 4. Compartir
- En el detalle: botón "Compartir" (ícono share). Usa `navigator.share({title, text: res + ' · ' + cuando + ' · ' + lugarCorto, url: location.origin + location.pathname + '#evento-' + id})`. Si no existe `navigator.share`, copiar el link con `navigator.clipboard.writeText` y toast "Link copiado". Ignorar AbortError.
- Abrir un link compartido `#evento-id` debe funcionar en frío (ya funciona: verificar).

## 5. Recordatorio en el calendario
- El .ics agrega `BEGIN:VALARM / ACTION:DISPLAY / DESCRIPTION:<título> / TRIGGER:-PT2H / END:VALARM` cuando se pudo leer la hora del evento; en ese caso el VEVENT deja de ser de día completo: `DTSTART;TZID=America/Argentina/Buenos_Aires:YYYYMMDDTHHMM00` del primer día con esa hora y `DTEND` +2h (incluir VTIMEZONE mínimo de Buenos Aires, UTC-3 sin horario de verano). Sin hora: se mantiene de día completo con `TRIGGER;RELATED=START:-PT15H` (aviso a las 9 del día anterior). Agregar `URL:` con el link del evento.

## Layout de acciones del detalle
Fila 1: "Agregar al calendario" (principal) + "Cómo llegar". Fila 2: "Guardar" + "Compartir" (secundarios, mismo estilo que "Cómo llegar"). Debajo, link de texto "No me interesa".

## Restricciones
Mismas que docs/REDISENO-v2.md: vanilla, sin dependencias, `esc()` en todo dato, copy rioplatense sin emojis ni exclamaciones, animación solo transform/opacity con `--ease-out`, reduced-motion respetado. Subir `VERSION` de `public/sw.js` a `eventos-v4`.
