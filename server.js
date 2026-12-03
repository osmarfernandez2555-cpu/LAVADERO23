// Estación 23 — Turnero
// Servidor sin dependencias (Node 18+). Guarda los turnos en un JSON.
// En Railway: montar un Volume en /data para que los turnos no se borren en cada deploy.

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || (fs.existsSync('/data') ? '/data' : path.join(__dirname, 'data'));
const DB_FILE = path.join(DATA_DIR, 'turnos.json');
const ADMIN_PIN = process.env.ADMIN_PIN || '2323';
const TZ = 'America/Argentina/Cordoba';
const PUBLIC_DIR = path.join(__dirname, 'public');

// ───────── Configuración del negocio ─────────
const CONFIG = {
  negocio: 'Estación 23',
  whatsapp: '5493515953050',
  direccion: 'Francisco de Toledo 1630, Córdoba',
  intervaloMin: 40,
  diasAdelante: 14,
  // 0 = domingo … 6 = sábado. null = cerrado.
  horarios: {
    0: null,
    1: { desde: '08:00', hasta: '18:00' },
    2: { desde: '08:00', hasta: '18:00' },
    3: { desde: '08:00', hasta: '18:00' },
    4: { desde: '08:00', hasta: '18:00' },
    5: { desde: '08:00', hasta: '18:00' },
    6: { desde: '08:00', hasta: '13:20' },
  },
  servicios: [
    { id: 'lavado', nombre: 'Lavado de vehículo', detalle: 'Interior y exterior, banda negra y cera', precio: 15000 },
    { id: 'pulido', nombre: 'Pulido completo', detalle: 'Pulido de toda la carrocería', precio: 100000 },
    { id: 'opticas', nombre: 'Restauración de ópticas', detalle: 'Pulido y sellado · precio por óptica', precio: 30000, porUnidad: true, maxUnidades: 4 },
    { id: 'motor', nombre: 'Limpieza de motor', detalle: 'Desengrase y limpieza del vano motor', precio: 30000 },
    { id: 'tapizados', nombre: 'Limpieza de tapizados', detalle: 'Techo, butacas, piso completo y baúl', precio: 60000 },
  ],
};

// ───────── Utilidades de fecha (hora de Córdoba) ─────────
function ahoraCba() {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date()).map(x => [x.type, x.value])
  );
  return { fecha: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
}
const aMin = hhmm => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const aHHMM = min => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
function diaSemana(fecha) { const [y, m, d] = fecha.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); }
function sumarDias(fecha, n) { const [y, m, d] = fecha.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1, d + n)); return t.toISOString().slice(0, 10); }
function slotsDe(fecha) {
  const h = CONFIG.horarios[diaSemana(fecha)];
  if (!h) return [];
  const out = [];
  for (let t = aMin(h.desde); t <= aMin(h.hasta); t += CONFIG.intervaloMin) out.push(aHHMM(t));
  return out;
}

// ───────── Base de datos (archivo JSON) ─────────
fs.mkdirSync(DATA_DIR, { recursive: true });
let db = { reservas: [] };
try { db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch { /* primera vez */ }
function guardar() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}
const activas = () => db.reservas.filter(r => r.estado !== 'cancelado');

// ───────── HTTP ─────────
function json(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}
function leerBody(req) {
  return new Promise((ok, mal) => {
    let s = '';
    req.on('data', c => { s += c; if (s.length > 20000) { mal(new Error('grande')); req.destroy(); } });
    req.on('end', () => { try { ok(s ? JSON.parse(s) : {}); } catch (e) { mal(e); } });
  });
}
const txt = (v, max) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const esAdmin = req => {
  const pin = String(req.headers['x-admin-pin'] || '');
  return pin.length === ADMIN_PIN.length && crypto.timingSafeEqual(Buffer.from(pin), Buffer.from(ADMIN_PIN));
};

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json' };
function estatico(req, res, pathname) {
  if (pathname === '/') pathname = '/index.html';
  if (pathname === '/admin') pathname = '/admin.html';
  const file = path.normalize(path.join(PUBLIC_DIR, pathname));
  if (!file.startsWith(PUBLIC_DIR)) return json(res, 403, { error: 'Prohibido' });
  fs.readFile(file, (err, data) => {
    if (err) return json(res, 404, { error: 'No encontrado' });
    const ext = path.extname(file);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=604800' });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    // Público
    if (req.method === 'GET' && p === '/api/config') {
      return json(res, 200, { ...CONFIG, hoy: ahoraCba() });
    }
    if (req.method === 'GET' && p === '/api/disponibilidad') {
      const hoy = ahoraCba();
      const dias = [];
      for (let i = 0; i < CONFIG.diasAdelante; i++) {
        const fecha = sumarDias(hoy.fecha, i);
        const tomados = new Set(activas().filter(r => r.fecha === fecha).map(r => r.hora));
        const slots = slotsDe(fecha).map(hora => ({
          hora,
          libre: !tomados.has(hora) && !(i === 0 && aMin(hora) <= hoy.min + 20),
        }));
        dias.push({ fecha, abierto: slots.length > 0, slots });
      }
      return json(res, 200, { hoy: hoy.fecha, dias });
    }
    if (req.method === 'POST' && p === '/api/reservas') {
      const b = await leerBody(req);
      const fecha = txt(b.fecha, 10), hora = txt(b.hora, 5);
      const hoy = ahoraCba();
      const ultimo = sumarDias(hoy.fecha, CONFIG.diasAdelante - 1);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || fecha < hoy.fecha || fecha > ultimo) return json(res, 400, { error: 'La fecha no es válida.' });
      if (!slotsDe(fecha).includes(hora)) return json(res, 400, { error: 'Ese horario no existe para ese día.' });
      if (fecha === hoy.fecha && aMin(hora) <= hoy.min + 20) return json(res, 400, { error: 'Ese horario ya pasó. Elegí otro.' });
      const servicios = (Array.isArray(b.servicios) ? b.servicios : []).map(s => {
        const def = CONFIG.servicios.find(x => x.id === s.id);
        if (!def) return null;
        const cant = def.porUnidad ? Math.min(Math.max(parseInt(s.cantidad, 10) || 1, 1), def.maxUnidades || 4) : 1;
        return { id: def.id, nombre: def.nombre, cantidad: cant, subtotal: def.precio * cant };
      }).filter(Boolean);
      if (!servicios.length) return json(res, 400, { error: 'Elegí al menos un servicio.' });
      const nombre = txt(b.nombre, 60), vehiculo = txt(b.vehiculo, 60);
      if (nombre.length < 2) return json(res, 400, { error: 'Falta tu nombre.' });
      if (vehiculo.length < 2) return json(res, 400, { error: 'Falta el vehículo.' });
      const lugar = b.lugar === 'domicilio' ? 'domicilio' : 'local';
      const direccion = txt(b.direccion, 120);
      if (lugar === 'domicilio' && direccion.length < 4) return json(res, 400, { error: 'Falta la dirección para ir a domicilio.' });
      // Chequeo y alta en el mismo tick: no hay doble reserva
      if (activas().some(r => r.fecha === fecha && r.hora === hora)) {
        return json(res, 409, { error: 'Alguien acaba de tomar ese turno. Elegí otro horario.' });
      }
      const reserva = {
        id: crypto.randomBytes(4).toString('hex').toUpperCase(),
        fecha, hora, servicios,
        total: servicios.reduce((a, s) => a + s.subtotal, 0),
        nombre, vehiculo,
        telefono: txt(b.telefono, 30),
        lugar, direccion: lugar === 'domicilio' ? direccion : '',
        estado: 'pendiente',
        creado: new Date().toISOString(),
      };
      db.reservas.push(reserva);
      guardar();
      return json(res, 201, reserva);
    }

    // Admin
    if (p.startsWith('/api/admin/')) {
      if (!esAdmin(req)) return json(res, 401, { error: 'PIN incorrecto.' });
      if (req.method === 'GET' && p === '/api/admin/reservas') {
        const desde = txt(url.searchParams.get('desde'), 10) || ahoraCba().fecha;
        const lista = db.reservas.filter(r => r.fecha >= desde).sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
        return json(res, 200, { reservas: lista });
      }
      const m = p.match(/^\/api\/admin\/reservas\/([A-Z0-9]+)$/);
      if (m && req.method === 'PATCH') {
        const b = await leerBody(req);
        const r = db.reservas.find(x => x.id === m[1]);
        if (!r) return json(res, 404, { error: 'No existe ese turno.' });
        if (!['pendiente', 'confirmado', 'cancelado', 'hecho'].includes(b.estado)) return json(res, 400, { error: 'Estado inválido.' });
        if (b.estado !== 'cancelado' && r.estado === 'cancelado' && activas().some(x => x.fecha === r.fecha && x.hora === r.hora)) {
          return json(res, 409, { error: 'Ese horario ya lo tomó otra persona.' });
        }
        r.estado = b.estado; guardar();
        return json(res, 200, r);
      }
      if (req.method === 'POST' && p === '/api/admin/bloqueos') {
        const b = await leerBody(req);
        const fecha = txt(b.fecha, 10), hora = txt(b.hora, 5);
        if (!slotsDe(fecha).includes(hora)) return json(res, 400, { error: 'Horario inválido.' });
        if (activas().some(r => r.fecha === fecha && r.hora === hora)) return json(res, 409, { error: 'Ese horario ya está ocupado.' });
        const r = { id: crypto.randomBytes(4).toString('hex').toUpperCase(), fecha, hora, servicios: [], total: 0, nombre: 'Bloqueado', vehiculo: '—', telefono: '', lugar: 'local', direccion: '', estado: 'bloqueado', creado: new Date().toISOString() };
        db.reservas.push(r); guardar();
        return json(res, 201, r);
      }
      return json(res, 404, { error: 'No encontrado' });
    }

    if (req.method === 'GET') return estatico(req, res, p);
    return json(res, 405, { error: 'Método no permitido' });
  } catch (e) {
    console.error(e);
    return json(res, 500, { error: 'Error del servidor. Probá de nuevo.' });
  }
});

server.listen(PORT, () => console.log(`Estación 23 turnero en :${PORT} · datos en ${DB_FILE}`));
