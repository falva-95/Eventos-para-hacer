# Cómo actualizar los eventos (cada 15 días)

Este procedimiento lo sigue la tarea programada los días 1 y 16 de cada mes. También sirve para hacerlo a mano.

## Objetivo
Reescribir `public/events.json` con los eventos de **hoy a hoy + 30 días** en **CABA y zona norte**, con foco en Saavedra, Núñez, Belgrano, Villa Urquiza, Palermo, Recoleta, Retiro, Olivos, Vicente López, San Isidro, Tigre/Nordelta, Pilar y Escobar, más salidas alternativas (fiestas, shows chicos, cenas a puertas cerradas, catas, juegos), validarlo y hacer push a `main`. Vercel publica solo.

## Pasos
1. Calculá `HOY` (fecha de Buenos Aires, AAAA-MM-DD) y `HASTA` = HOY + 30 días.
2. Leé el `public/events.json` actual. Los eventos que siguen vigentes se pueden conservar, pero volvé a verificar fecha, horario y precio.
3. Investigá en la web (búsqueda estándar, varias en paralelo). Fuentes que funcionaron:
   - Agenda oficial: buenosaires.gob.ar (agenda del mes, eventos-etiquetas), turismo.buenosaires.gob.ar, linda.buenosaires.gob.ar
   - Municipios: San Isidro, Vicente López, Tigre (y notas de Norte en Línea, Norte Informa, sprensalibre, Locally, Qué Pasa Web)
   - Medios y agendas: Time Out Buenos Aires, Ciudad Capital, El Economista, Baires Secreta, iProfesional, Oazis, Eventbrite
   - Buscá también fechas especiales del período (feriados, fiestas, festivales de verano, ferias, recitales grandes, carreras).
   Apuntá a 80 a 120 eventos, mezclando gratis y pagos y distintas categorías, cubriendo cada barrio de la lista y sumando planes alternativos según los gustos guardados en `docs/GUSTOS.md` (si existe).
4. Armá cada evento con el formato exacto de abajo. Reglas:
   - Español rioplatense (vos), sin emojis, frases cortas y concretas.
   - `precio`: `gratis` solo si la fuente lo confirma; `pago` si tiene costo; `confirmar` si no figura.
   - Lo que no puedas confirmar va en `nota` (ej.: "No encontré el horario"). No inventes datos.
   - `muni: "San Isidro"` en los eventos del partido de San Isidro (Martínez, Beccar, Boulogne, Villa Adelina, Acassuso).
   - `fuentes`: al menos un link real (http/https) que hayas leído.
   - `id`: minúsculas y guiones, único.
   - `barrio`: barrio de CABA o localidad de zona norte (ej. "Núñez", "Olivos", "Pilar").
   - `cat` de esta lista: Música, Recital, Concierto, Fiesta, Humor, Teatro, Danza, Baile, Feria, Gastronomía, Cata, Arte y libros, Muestras, Cine, Museo y paseo, Paseo, Ambiente, Running, Deporte, Navidad, Taller, Festival, Juegos, Alternativo.
5. Encabezado: `actualizado` = HOY, `desde` = HOY, `hasta` = HASTA, `zonas` = "CABA y zona norte", `nota` = "Datos de la agenda oficial de la Ciudad, notas municipales y medios. Lo marcado como sin confirmar no figura en la fuente: verificalo antes de ir."
6. Validá y podá: `node scripts/validate-events.mjs public/events.json --prune HOY`. Si hay errores, corregilos y repetí hasta `OK`.
7. Corré los tests: `node --test 'scripts/*.test.mjs'`.
8. Commit en `main` con el mensaje `Eventos del HOY al HASTA (N eventos)` y push. No cambies `sw.js` (los datos van network-first).
9. Verificá con la herramienta de Vercel `web_fetch_vercel_url` que `https://eventos-para-hacer.vercel.app/events.json` muestre el `actualizado` nuevo (el deploy tarda menos de un minuto).

## Formato de cada evento
```json
{"id":"noche-librerias","t":"La Noche de las Librerías","zona":"CABA","lugarCorto":"Av. Corrientes","cat":"Libros",
 "ini":"2026-12-19","fin":"2026-12-19","cuando":"Sábado 19 de diciembre, desde las 18 h",
 "lugar":"Av. Corrientes peatonal, entre Callao y Cerrito","dir":"Av. Corrientes, entre Callao y Cerrito",
 "precio":"gratis","precioTxt":"Entrada libre y gratuita.","res":"Una línea que diga por qué ir.",
 "desc":"Dos a cuatro oraciones.","prog":[["18 h","Apertura"]],"nota":"","fuentes":[["https://...","Nombre de la fuente"]]}
```
`zona` es `CABA` o `Zona norte`. `pill` (opcional) es un texto corto que reemplaza la etiqueta de precio, por ejemplo `$15.000`.
