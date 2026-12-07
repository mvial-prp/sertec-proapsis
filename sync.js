/* SERTEC · capa de datos compartida entre la app y el service worker:
   almacenamiento local (IndexedDB), llamadas al motor y envío de la cola. */
(function (g) {
  const DB_NAME = 'sertec', DB_VER = 1;
  let _db = null;

  function abrir() {
    if (_db) return Promise.resolve(_db);
    return new Promise(function (res, rej) {
      const r = indexedDB.open(DB_NAME, DB_VER);
      r.onupgradeneeded = function () {
        const db = r.result;
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
        if (!db.objectStoreNames.contains('cola')) db.createObjectStore('cola', {keyPath: 'appId'});
        if (!db.objectStoreNames.contains('enviadas')) db.createObjectStore('enviadas', {keyPath: 'appId'});
      };
      r.onsuccess = function () { _db = r.result; res(_db); };
      r.onerror = function () { rej(r.error); };
    });
  }
  function tx(store, modo, fn) {
    return abrir().then(function (db) {
      return new Promise(function (res, rej) {
        const t = db.transaction(store, modo), s = t.objectStore(store);
        let out; const r = fn(s);
        if (r) r.onsuccess = function () { out = r.result; };
        t.oncomplete = function () { res(out); };
        t.onerror = function () { rej(t.error); };
        t.onabort = function () { rej(t.error); };
      });
    });
  }
  const meta = {
    get: function (k) { return tx('meta', 'readonly', function (s) { return s.get(k); }); },
    set: function (k, v) { return tx('meta', 'readwrite', function (s) { return s.put(v, k); }); },
    del: function (k) { return tx('meta', 'readwrite', function (s) { return s.delete(k); }); }
  };
  function lista(store) { return tx(store, 'readonly', function (s) { return s.getAll(); }); }
  function guardar(store, obj) { return tx(store, 'readwrite', function (s) { return s.put(obj); }); }
  function borrar(store, k) { return tx(store, 'readwrite', function (s) { return s.delete(k); }); }

  // ── Motor (Apps Script) ─────────────────────────────────────────
  function llamar(action, datos) {
    return meta.get('codigo').then(function (codigo) {
      const body = Object.assign({}, datos || {}, {action: action, codigo: codigo || ''});
      // text/plain para evitar la consulta previa CORS
      return fetch(g.SERTEC_API, {method: 'POST', body: JSON.stringify(body), redirect: 'follow'})
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(function (j) {
          if (!j.ok) { const e = new Error(j.error || 'Error del servidor'); e.servidor = true; throw e; }
          return j;
        });
    });
  }

  // ── Envío de la cola ────────────────────────────────────────────
  let enCurso = null;
  // La app y el service worker pueden intentar enviar al mismo tiempo: un candado común evita duplicados
  function conCandado(fn) {
    const L = (typeof navigator !== 'undefined' && navigator.locks) ? navigator.locks : null;
    return L ? L.request('sertec-envio', fn) : fn();
  }
  function sincronizar() {
    if (enCurso) return enCurso;
    enCurso = conCandado(async function () {
      const items = (await lista('cola')).sort(function (a, b) { return a.creado - b.creado; });
      let enviados = 0, errores = 0;
      for (const previo of items) {
        const it = await tx('cola', 'readonly', function (s) { return s.get(previo.appId); });
        if (!it) continue;   // ya lo envió otro proceso
        try {
          await enviarItem(it);
          enviados++;
        } catch (e) {
          it.intentos = (it.intentos || 0) + 1;
          it.error = e.message;
          await guardar('cola', it);
          errores++;
          if (!e.servidor) break;   // sin conexión: no seguir intentando el resto
        }
      }
      return {enviados: enviados, errores: errores, pendientes: (await lista('cola')).length};
    }).finally(function () { enCurso = null; });
    return enCurso;
  }

  async function enviarItem(it) {
    const d = it.datos;
    // 1) fotos nuevas
    for (const f of (d.fotos || [])) {
      if (!f.id && f.src) {
        const r = await llamar('subirFoto', {acta: d.acta || '', foto: f.src, nombre: (f.nombre || 'foto') + '.jpg'});
        f.id = r.id; f.url = r.url;
        await guardar('cola', it);   // guarda avance: si se corta, no se vuelve a subir
      }
    }
    const fotos = (d.fotos || []).map(function (f) { return {id: f.id, url: f.url || '', caption: f.caption || ''}; });
    let r;
    if (it.tipo === 'nueva') {
      r = await llamar('subirActa', Object.assign({}, d, {fotos: fotos, appId: it.appId, pdf: d.numero ? d.pdf : ''}));
    } else if (it.tipo === 'actualizar') {
      r = await llamar('actualizarActa', Object.assign({}, d, {fotos: fotos}));
    } else if (it.tipo === 'enviar') {
      r = await llamar('enviarRevision', {acta: d.acta});
    }
    await guardar('enviadas', {
      appId: it.appId, tipo: it.tipo, acta: (r && r.acta) || d.acta || d.numero, rev: r && r.rev,
      pdfId: r && r.pdfId, cliente: d.cliente, planta: d.planta, referencia: d.referencia,
      fecha: d.fecha, enviado: Date.now(), nota: r && r.nota
    });
    await borrar('cola', it.appId);
    return r;
  }

  g.SERTEC = {meta: meta, lista: lista, guardar: guardar, borrar: borrar, llamar: llamar, sincronizar: sincronizar};
})(typeof self !== 'undefined' ? self : window);
