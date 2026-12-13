'use strict';
/*
 * Servidor básico de revisión de la landing de Preciar.
 * - Sirve la página estática (la carpeta raíz del repo).
 * - GET  /api/health    -> estado del servidor.
 * - POST /api/feedback  -> guarda un comentario de revisión.
 * - GET  /api/feedback  -> lista los comentarios (requiere REVISION_TOKEN).
 * Sin dependencias: alcanza con Node 18 o superior.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..');
const PUBLICO = path.join(__dirname, 'public');
const DATOS = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, 'data');
const ARCHIVO = path.join(DATOS, 'comentarios.json');
const MAX_CUERPO = 8 * 1024;
const MAX_COMENTARIOS = 1000;
const VENTANA_MS = 60 * 1000;
const MAX_POR_VENTANA = 10;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webp': 'image/webp', '.avif': 'image/avif', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8'
};
// Solo se sirve lo que es parte de la página; el código del servidor y los datos quedan afuera.
const PERMITIDOS = /^\/(index\.html|terminos\.html|img\/[\w.-]+|fotos\/[\w.-]+)?$/;

const accesos = new Map();
function limitado(ip) {
  const ahora = Date.now();
  const lista = (accesos.get(ip) || []).filter(t => ahora - t < VENTANA_MS);
  lista.push(ahora);
  accesos.set(ip, lista);
  if (accesos.size > 5000) accesos.clear();
  return lista.length > MAX_POR_VENTANA;
}

function limpiar(texto, max) {
  return String(texto == null ? '' : texto).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
}

function leerComentarios() {
  try { return JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')); } catch (e) { return []; }
}
function guardarComentarios(lista) {
  fs.mkdirSync(DATOS, { recursive: true });
  const tmp = ARCHIVO + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(lista, null, 2));
  fs.renameSync(tmp, ARCHIVO); // escritura atómica: no queda un archivo a medias si se corta
}

function cabeceras(extra) {
  return Object.assign({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Cache-Control': 'no-store'
  }, extra || {});
}
function json(res, estado, objeto, extra) {
  const cuerpo = JSON.stringify(objeto);
  res.writeHead(estado, cabeceras(Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(cuerpo) }, extra)));
  res.end(cuerpo);
}

function leerCuerpo(req) {
  return new Promise((resolve, reject) => {
    let tamano = 0, cortado = false; const trozos = [];
    req.on('data', t => {
      if (cortado) return; // ya respondimos 413: se descarta lo que siga llegando
      tamano += t.length;
      if (tamano > MAX_CUERPO) { cortado = true; trozos.length = 0; reject(Object.assign(new Error('Cuerpo demasiado grande'), { estado: 413 })); return; }
      trozos.push(t);
    });
    req.on('end', () => resolve(Buffer.concat(trozos).toString('utf8')));
    req.on('error', reject);
  });
}

function tokenValido(req) {
  const esperado = process.env.REVISION_TOKEN;
  if (!esperado) return null; // sin token configurado, el listado queda deshabilitado
  const recibido = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  return recibido.length === esperado.length && require('crypto').timingSafeEqual(Buffer.from(recibido), Buffer.from(esperado));
}

async function api(req, res, ruta) {
  const origen = process.env.ALLOWED_ORIGIN;
  const cors = origen ? { 'Access-Control-Allow-Origin': origen, 'Vary': 'Origin' } : {};
  if (req.method === 'OPTIONS') {
    res.writeHead(204, cabeceras(Object.assign({ 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization' }, cors)));
    return res.end();
  }
  if (ruta === '/api/health' && req.method === 'GET') {
    return json(res, 200, { ok: true, servicio: 'preciar-revision', version: require('../package.json').version, uptime: Math.round(process.uptime()) }, cors);
  }
  if (ruta === '/api/feedback' && req.method === 'POST') {
    const ip = req.socket.remoteAddress || 'desconocida';
    if (limitado(ip)) return json(res, 429, { ok: false, error: 'Demasiados envíos. Probá de nuevo en un minuto.' }, cors);
    if (!/^application\/json/i.test(req.headers['content-type'] || '')) return json(res, 415, { ok: false, error: 'Enviá el contenido como application/json.' }, cors);
    let datos;
    try { datos = JSON.parse(await leerCuerpo(req)); } catch (e) {
      if (e.estado === 413) {
        res.on('finish', () => req.destroy()); // cortamos la conexión después de contestar
        return json(res, 413, { ok: false, error: 'El comentario es demasiado largo.' }, Object.assign({ Connection: 'close' }, cors));
      }
      return json(res, 400, { ok: false, error: 'El JSON no es válido.' }, cors);
    }
    const mensaje = limpiar(datos && datos.mensaje, 1000);
    if (mensaje.length < 3) return json(res, 422, { ok: false, error: 'Escribí un comentario de al menos 3 caracteres.' }, cors);
    const lista = leerComentarios();
    const registro = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      fecha: new Date().toISOString(),
      nombre: limpiar(datos.nombre, 80),
      seccion: limpiar(datos.seccion, 60),
      dispositivo: limpiar(datos.dispositivo, 80),
      mensaje
    };
    lista.push(registro);
    guardarComentarios(lista.slice(-MAX_COMENTARIOS));
    return json(res, 201, { ok: true, id: registro.id }, cors);
  }
  if (ruta === '/api/feedback' && req.method === 'GET') {
    const valido = tokenValido(req);
    if (valido === null) return json(res, 503, { ok: false, error: 'Definí la variable REVISION_TOKEN para ver los comentarios.' }, cors);
    if (!valido) return json(res, 401, { ok: false, error: 'No autorizado.' }, cors);
    return json(res, 200, { ok: true, comentarios: leerComentarios() }, cors);
  }
  return json(res, 404, { ok: false, error: 'Ruta no encontrada.' }, cors);
}

function estatico(req, res, ruta) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, cabeceras({ Allow: 'GET, HEAD' })); return res.end(); }
  let archivo;
  if (ruta === '/revision') archivo = path.join(PUBLICO, 'revision.html');
  else if (PERMITIDOS.test(ruta)) archivo = path.join(RAIZ, ruta === '/' ? 'index.html' : ruta);
  else { res.writeHead(404, cabeceras({ 'Content-Type': 'text/plain; charset=utf-8' })); return res.end('No encontrado'); }
  fs.readFile(archivo, (err, buf) => {
    if (err) { res.writeHead(404, cabeceras({ 'Content-Type': 'text/plain; charset=utf-8' })); return res.end('No encontrado'); }
    res.writeHead(200, cabeceras({ 'Content-Type': MIME[path.extname(archivo)] || 'application/octet-stream', 'Content-Length': buf.length, 'Cache-Control': 'no-cache' }));
    res.end(req.method === 'HEAD' ? undefined : buf);
  });
}

function crearServidor() {
  return http.createServer((req, res) => {
    let ruta;
    try { ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400); return res.end(); }
    if (ruta.includes('..')) { res.writeHead(400); return res.end(); }
    if (ruta.startsWith('/api/')) {
      api(req, res, ruta).catch(() => json(res, 500, { ok: false, error: 'Error interno.' }));
    } else estatico(req, res, ruta);
  });
}

if (require.main === module) {
  const puerto = Number(process.env.PORT) || 3000;
  crearServidor().listen(puerto, () => {
    console.log('Preciar (revisión) en http://localhost:' + puerto);
    console.log('Formulario de comentarios: http://localhost:' + puerto + '/revision');
    if (!process.env.REVISION_TOKEN) console.log('Aviso: sin REVISION_TOKEN no se puede listar los comentarios (GET /api/feedback).');
  });
}
module.exports = { crearServidor };
