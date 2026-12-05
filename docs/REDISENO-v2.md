# Rediseño v2: cartelera por día

Feedback de Fran (5 dic): el diseño se ve "muy de IA", sobre todo las tarjetas y el look and feel. Cada día se siente como una lista interminable. Los filtros no están bien pensados. Hay que sumar animación donde ayude.

## Idea
Pasar de "lista infinita de tarjetas" a una **cartelera de papel por día**: elegís un día en una tira de fechas y ves solo los planes de ese día, ordenados por hora, como una grilla de cartelera impresa.

## Estructura de la lista
1. **Encabezado compacto**: "Eventos para hacer" (display, 28px, peso 600) y a la derecha un botón ícono de búsqueda (lupa SVG). Debajo, en muted 14px: "CABA y zona norte · actualizado el 5 dic".
2. **Tira de fechas** (sticky arriba al scrollear, fondo = bg con hairline inferior): scroll horizontal con los días de `desde` a `hasta`. Cada día es una columna de 48px: inicial del día (L M M J V S D, muted 12px), número (display 20px, tabular), y debajo un punto de 4px si ese día tiene eventos con los filtros actuales (sin punto si no hay). Los sábados y domingos llevan la inicial en accent. El día elegido tiene un fondo de tinta (`--ink`) con número en `--bg`, radio 12px; ese indicador es UN elemento que se desliza entre días (transform), no un cambio de clase en cada día. Al cargar, la tira se posiciona en el día elegido.
   - Día elegido por defecto: hoy si tiene eventos; si no, el próximo día con eventos.
   - A la izquierda de la tira, fijo, un acceso "Finde" (chip chico) que salta al sábado del finde actual o próximo.
3. **Filtros en una fila**, debajo de la tira:
   - **Dónde** como control segmentado de 3: `Todo` · `CABA` · `Zona norte`. (San Isidro deja de ser filtro principal: dentro de Zona norte aparece una segunda fila chica opcional "Solo San Isidro" como toggle de texto. Si complica, quitarlo.)
   - **Qué** como un botón "Qué hacer ▾" que abre una hoja inferior (bottom sheet) con categorías agrupadas, multi-selección:
     - Música y shows (Música, Recital, Concierto, Espectáculo, Teatro musical, Humor, Danza, Baile)
     - Ferias y comida (Feria, Gastronomía)
     - Arte, libros y cine (Arte y libros, Libros, Libros y música, Muestras, Cine, Casa museo, Museo y paseo)
     - Aire libre y deporte (Paseo, Ambiente, Running)
     - Navidad y talleres (Navidad, Taller, Festival)
     - Otros (todo lo que no matchee)
     Agrupar por `cat` con un mapa en JS; categorías desconocidas van a Otros.
   - **Solo gratis** como toggle (switch chico) a la derecha.
   - Cuando hay filtros activos, el botón "Qué hacer" muestra el número ("Qué hacer · 2") y aparece "Limpiar" como link de texto.
4. **Contenido del día elegido**:
   - Título del día: "Sábado 5 de diciembre" (display 22px) + "Hoy"/"Mañana"/"Feriado" si aplica, en accent 14px.
   - **Agenda del día** como filas tipo cartelera, NO tarjetas con borde: cada fila es un grid `56px 1fr` con la **hora** a la izquierda (tabular, 15px, peso 600; derivada de `cuando`: primer patrón `\b(\d{1,2})(?::(\d{2}))?\s*(?:h|hs)\b` o "desde las N"; si no hay, "—" muted) y a la derecha: título (display 18px/600), una línea de `res` (15px, secondary, 2 líneas máx con line-clamp), y meta muted 14px: `lugarCorto · precio`. Precio "Gratis" en verde (--ok), "Paga"/pill en ink, "Precio sin confirmar" muted. Separación entre filas: hairline de 1px. Toda la fila es el link al detalle (min 64px de alto). Ordenadas por hora (sin hora al final).
   - Los eventos de varios días (fin > ini) que siguen ese día aparecen con hora y una nota muted "Hasta el lun 7". Si un evento dura 7 días o más (ej. Villa Ocampo, feria de Plaza Mitre), NO va en la agenda del día: va en un bloque colapsado al final **"También abiertos estos días (N)"** (details/summary estilizado) con filas compactas de una línea.
   - Si el día no tiene eventos con los filtros: estado vacío con texto "No hay planes para este día con estos filtros" y un botón "Ver el próximo día con planes" que mueve la tira.
5. **Búsqueda**: el botón lupa abre una barra de búsqueda que reemplaza el encabezado. Mientras hay texto, se ignora el día elegido y se muestran resultados de todos los días agrupados por fecha (encabezado pequeño por fecha). Esc o "Cancelar" cierra y vuelve a la vista por día.
6. Pie: "Actualizado el …" + nota, como ahora.
7. Avisos (sin conexión / datos viejos) se mantienen arriba.

## Detalle
Se mantiene el contenido y los botones (Agregar al calendario, Cómo llegar, fuentes, para confirmar, anterior/siguiente). Ajustes de look: sin caja con borde para los datos clave; usar una lista definida con hairlines a ancho completo. Título display 30px/600. Debajo del título, una línea de meta: hora · lugarCorto · precio.
Anterior/siguiente recorren los eventos del día elegido (o de los resultados de búsqueda).

## Look and feel (anti "IA")
- Nada de tarjetas blancas con borde redondeado repetidas. La lista es una cartelera: tipografía, hora y hairlines.
- Fondo papel `--bg` actual; superficies elevadas solo para la tira sticky y el bottom sheet.
- Un solo acento (teal) para: indicador de fin de semana, "Hoy", estado activo y botón principal del detalle. El día elegido va en tinta, no en teal.
- Pesos 400/500/600. Sin sombras salvo el bottom sheet (sombra neutra suave). Grilla de 4px.
- Íconos: SVG de línea 18px, stroke 1.75, color de texto.

## Animación (pasó el filtro de find-animation-opportunities)
Usar estas curvas como variables CSS: `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`, `--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1)`. Solo `transform` y `opacity`.
| # | Dónde | Propósito | Frecuencia | Movimiento |
|---|---|---|---|---|
| 1 | Indicador del día elegido en la tira | Consistencia espacial | Decenas por sesión | `transform: translateX()` al nuevo día, 240ms `--ease-out` |
| 2 | Cambio de día (agenda) | Evitar cambio brusco | Decenas por sesión | Contenido sale y entra con `opacity 0→1` + `translateX(±12px)` según dirección (día siguiente entra desde la derecha), 180ms `--ease-out`. Sin stagger. |
| 3 | Bottom sheet "Qué hacer" | Consistencia espacial | Ocasional | Entra `translateY(100%)→0` 320ms `--ease-drawer`, backdrop `opacity 0→.4` 200ms; sale por el mismo borde 240ms. Arrastrar hacia abajo para cerrar (umbral 80px o velocidad > 0.11 px/ms). |
| 4 | Lista → detalle y vuelta | Consistencia espacial | Ocasional | Detalle entra `translateX(24px)+opacity 0` → 0, 240ms `--ease-out`; volver: la lista entra desde `-24px`. Usar View Transitions API si existe (`document.startViewTransition`) con fallback a clases. |
| 5 | Feedback al tocar fila, día, chip, botones | Feedback | Decenas por sesión | `:active { transform: scale(.98) }` (días: `.94`), `transition: transform 140ms var(--ease-out)` |
| 6 | Primera carga | Evitar aparición brusca | 1 vez por apertura | Filas del primer día: `opacity 0, translateY(8px)` → 0 con stagger de 40ms (máx 8 filas), 280ms `--ease-out`. Solo la primera vez. |
| 7 | Bloque "También abiertos" | Indicación de estado | Ocasional | Chevron rota 180° 200ms; el contenido aparece con opacity 160ms. |

Rechazados: contadores animados (dato que se lee), pulso en "En curso" (loop sin vida real), parallax del encabezado, hover-lift en filas.
`@media (prefers-reduced-motion: reduce)`: dejar solo cambios de opacidad de 120ms, sin desplazamientos. Hovers solo bajo `@media (hover: hover) and (pointer: fine)`.

## Restricciones
- Vanilla HTML/CSS/JS, sin build ni dependencias, rutas relativas. Escape de todo dato (`esc()`), links solo http/https.
- Mantener: registro del service worker, manifest, banners, .ics, Maps, hash routing `#evento-<id>`, modo oscuro.
- Subir `VERSION` en `public/sw.js` a `eventos-v3`.
- Copy en español rioplatense (vos), sin emojis, sin signos de exclamación, sin punto final en etiquetas.
