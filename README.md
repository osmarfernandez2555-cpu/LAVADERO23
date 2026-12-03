# Estación 23 · Turnero

Página de turnos para el lavadero Estación 23 (@estacion23.cba). El cliente elige servicios, día y horario (cada 40 minutos), reserva y se le abre WhatsApp al 351 595-3050 con todo el detalle para confirmar. El horario reservado queda bloqueado para todos al instante.

## Qué hay adentro

- `server.js`: servidor Node sin dependencias. Guarda los turnos en `turnos.json`.
- `public/index.html`: la página de turnos (lo que ve el cliente).
- `public/admin.html`: panel para ver, confirmar, cancelar (liberar) y bloquear turnos. Se entra en `/admin` con PIN.
- `public/img/`: logo y fotos de antes y después sacadas del Instagram.

## Probar en tu PC

```bash
node server.js
```

Abrí http://localhost:3000. El panel está en http://localhost:3000/admin (PIN por defecto: `2323`).

## Subir a Railway (paso a paso)

1. **Crear el repo en GitHub.** En github.com → New repository → nombre `estacion23-turnero` → Create. Subí todos los archivos de esta carpeta (botón "uploading an existing file", arrastrás todo y Commit).
2. **Nuevo proyecto en Railway.** railway.app → New Project → Deploy from GitHub repo → elegí `estacion23-turnero`. Railway detecta Node y ejecuta `npm start` solo.
3. **Agregar un Volume (importante).** En el servicio → pestaña Settings → Volumes → New Volume → Mount path: `/data`. Sin esto, los turnos se borran en cada deploy.
4. **Variables.** Pestaña Variables → agregá:
   - `ADMIN_PIN` = el PIN que quieras para el panel (no dejes el 2323).
   - `DATA_DIR` = `/data`
5. **Dominio público.** Settings → Networking → Generate Domain. Te da algo como `estacion23-turnero.up.railway.app`.
6. **Probar.** Abrí el dominio, reservá un turno de prueba, fijate que aparezca tachado, y en `/admin` cancelalo para liberarlo.
7. **Poner el link en Instagram.** Instagram → Editar perfil → Enlaces → Agregar enlace externo → pegá el dominio de Railway. Podés dejar también el de WhatsApp.

### Si algo falla

- **"Application failed to respond"**: revisá en Deploy Logs que diga `Estación 23 turnero en :PUERTO`. Railway pone la variable `PORT` solo; no la cambies.
- **Los turnos desaparecen después de un deploy**: falta el Volume en `/data` (paso 3) o la variable `DATA_DIR`.
- **El panel dice "PIN incorrecto"**: es el valor de `ADMIN_PIN` en Railway; después de cambiarlo, Railway redeploya solo.
- **Se ve "Vista previa: los turnos se guardan solo en este navegador"**: la página no encuentra el servidor. Si la servís desde otro dominio (por ejemplo GitHub Pages), poné la URL de Railway en `API_BASE` al principio del script de `index.html` y de `admin.html`.

## Cambiar horarios, precios o servicios

Todo está arriba de `server.js`, en `CONFIG`:

- `horarios`: de lunes (1) a sábado (6); `0: null` = domingo cerrado. El último turno es la hora `hasta`.
- `intervaloMin`: 40 minutos entre turnos.
- `servicios`: nombre, detalle y precio. Las ópticas cobran por unidad (hasta 4).

Si cambiás algo acá, copiá el mismo cambio en `DEFAULT_CFG` de `public/index.html` (se usa solo en la vista previa sin servidor).

## Cómo funciona el bloqueo

- Cada horario se puede reservar una sola vez. Los trabajos se pueden superponer: aunque un pulido dure más de 40 minutos, el siguiente horario sigue disponible.
- El turno queda "pendiente" hasta que lo confirmás en el panel. Si el cliente nunca manda el WhatsApp, lo cancelás y el horario se libera.
- Desde el panel podés bloquear un horario a mano (por ejemplo, si alguien reservó por teléfono).
