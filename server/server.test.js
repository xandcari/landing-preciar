'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'preciar-'));
process.env.REVISION_TOKEN = 'token-de-prueba';
const { crearServidor } = require('./server');

let servidor, base;
test.before(async () => {
  servidor = crearServidor();
  await new Promise(r => servidor.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + servidor.address().port;
});
test.after(() => servidor.close());

const post = (cuerpo, tipo) => fetch(base + '/api/feedback', { method: 'POST', headers: { 'Content-Type': tipo || 'application/json' }, body: typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo) });

test('health responde ok', async () => {
  const r = await fetch(base + '/api/health');
  assert.strictEqual(r.status, 200);
  assert.strictEqual((await r.json()).ok, true);
});

test('sirve la página y los términos', async () => {
  assert.strictEqual((await fetch(base + '/')).status, 200);
  assert.strictEqual((await fetch(base + '/terminos.html')).status, 200);
  assert.strictEqual((await fetch(base + '/revision')).status, 200);
});

test('no expone el código del servidor ni los datos', async () => {
  assert.strictEqual((await fetch(base + '/server/server.js')).status, 404);
  assert.strictEqual((await fetch(base + '/package.json')).status, 404);
  assert.strictEqual((await fetch(base + '/%2e%2e/package.json')).status, 404);
});

test('guarda un comentario válido y lo lista con token', async () => {
  const r = await post({ nombre: 'Marcos', seccion: 'Portada', mensaje: 'Se ve bien en el celular' });
  assert.strictEqual(r.status, 201);
  const lista = await fetch(base + '/api/feedback', { headers: { Authorization: 'Bearer token-de-prueba' } });
  assert.strictEqual(lista.status, 200);
  const j = await lista.json();
  assert.strictEqual(j.comentarios.length, 1);
  assert.strictEqual(j.comentarios[0].mensaje, 'Se ve bien en el celular');
});

test('rechaza comentarios vacíos, JSON roto y tipo incorrecto', async () => {
  assert.strictEqual((await post({ mensaje: ' ' })).status, 422);
  assert.strictEqual((await post('{no es json')).status, 400);
  assert.strictEqual((await post('hola', 'text/plain')).status, 415);
});

test('rechaza cuerpos demasiado grandes', async () => {
  assert.strictEqual((await post({ mensaje: 'x'.repeat(20000) })).status, 413);
});

test('el listado exige token', async () => {
  assert.strictEqual((await fetch(base + '/api/feedback')).status, 401);
  assert.strictEqual((await fetch(base + '/api/feedback', { headers: { Authorization: 'Bearer otro' } })).status, 401);
});

test('limita los envíos repetidos', async () => {
  let ultimo = 0;
  for (let i = 0; i < 15; i++) ultimo = (await post({ mensaje: 'comentario ' + i })).status;
  assert.strictEqual(ultimo, 429);
});
