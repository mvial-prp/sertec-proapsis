/* SERTEC · app de terreno (funciona sin señal) */
'use strict';
const S = window.SERTEC;
const MAX_FOTOS = 14;
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const hoyISO = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

// ══════════════ ESTADO ══════════════
const DB = {tecnicos: [], clientes: {}, yo: ''};
let form = null;          // acta en curso (se guarda en el teléfono a cada cambio)
let cur = 1;
let reportes = [];

function formVacio() {
  return {appId: uid(), modo: 'nueva', acta: '', rev: '', tecnico: DB.yo || '', acompanante: [], fecha: hoyISO(), tipo: 'SERTEC',
    cliente: '', planta: '', contacto: '', referencia: '', colacion: 0, transporte: 1,
    equipos: [{nombre: '', serie: '', ini: '', fin: '', detalle: ''}], fotos: [], recomendaciones: '', materiales: '',
    firmante: '', nps: null, npsComentario: '', npsNo: false, idioma: 'es', actaAnterior: ''};
}

// ══════════════ IDIOMA (acta y pregunta al cliente) ══════════════
const TX = {
  es: {acta: 'Acta de servicio técnico', no: 'N°', datos: 'Datos generales', cliente: 'Cliente', solic: 'Solicitado por', ref: 'Referencia', fecha: 'Fecha',
    tecs: 'Técnico(s)', horas: 'Horas trabajadas', colac: m => ' (descontados ' + m + ' min de colación)', cont: 'Continuación de', trabajo: 'Trabajo realizado',
    equipo: 'Equipo', serie: 'ID/serie ', a: ' a ', recom: 'Recomendaciones', mat: 'Materiales utilizados', fotos: 'Registro fotográfico', foto: 'Foto', conf: 'Conformidad',
    tec: 'Técnico Proapsis', cli: 'Recibido por (cliente)', firmado: (f, h) => 'Firmado en terreno el ' + f + ' a las ' + h + ' h.', nActa: 'Acta',
    pag: (p, n) => 'Página ' + p + ' de ' + n, pendiente: 'pendiente', resumen: '📄 Resumen', recibe: '✍️ Recibido por (cliente)', recibeNom: 'Nombre de quien recibe',
    recibePh: 'Nombre completo', npsTit: '⭐ Pregunta al cliente', npsQ: '¿Qué tan probable es que recomiende Proapsis a un colega o conocido?',
    npsLo: '0 · Nada probable', npsHi: '10 · Muy probable', npsCom: 'Comentario (opcional)', npsComPh: '¿Algo que destacar o mejorar?', npsNo: 'El cliente prefirió no responder'},
  en: {acta: 'Technical Service Report', no: 'No.', datos: 'General information', cliente: 'Customer', solic: 'Requested by', ref: 'Reference', fecha: 'Date',
    tecs: 'Technician(s)', horas: 'Hours worked', colac: m => ' (' + m + ' min lunch break deducted)', cont: 'Continuation of', trabajo: 'Work performed',
    equipo: 'Equipment', serie: 'ID/serial ', a: ' to ', recom: 'Recommendations', mat: 'Materials used', fotos: 'Photos', foto: 'Photo', conf: 'Acceptance',
    tec: 'Proapsis technician', cli: 'Received by (customer)', firmado: (f, h) => 'Signed on site on ' + f + ' at ' + h + '.', nActa: 'Report',
    pag: (p, n) => 'Page ' + p + ' of ' + n, pendiente: 'pending', resumen: '📄 Summary', recibe: '✍️ Received by (customer)', recibeNom: 'Name of person receiving',
    recibePh: 'Full name', npsTit: '⭐ Customer question', npsQ: 'How likely are you to recommend Proapsis to a friend or colleague?',
    npsLo: '0 · Not at all likely', npsHi: '10 · Extremely likely', npsCom: 'Comment (optional)', npsComPh: 'Anything to highlight or improve?', npsNo: 'Customer preferred not to answer'}
};
const TXde = a => TX[(a && a.idioma) === 'en' ? 'en' : 'es'];
function aplicarIdioma() {
  const T = TXde(form);
  ['resumen', 'recibe', 'recibeNom', 'npsTit', 'npsQ', 'npsLo', 'npsHi', 'npsCom', 'npsNo'].forEach(k => { const el = $('t-' + k); if (el) el.textContent = T[k]; });
  $('firmante').placeholder = T.recibePh; $('npsCom').placeholder = T.npsComPh;
  document.querySelectorAll('.sig-clr').forEach(b => { b.textContent = form.idioma === 'en' ? 'Clear' : 'Limpiar'; });
}

// ══════════════ RED ══════════════
function enLinea() { return navigator.onLine; }
function pintarRed() {
  const r = $('red'); r.className = 'red ' + (enLinea() ? 'on' : 'off'); r.textContent = enLinea() ? 'En línea' : 'Sin señal';
}
window.addEventListener('online', () => { pintarRed(); sincronizar(); refrescarDatos(); });
window.addEventListener('offline', pintarRed);

// ══════════════ INICIO ══════════════
async function iniciar() {
  $('ver').textContent = 'SERTEC app v' + self.SERTEC_VERSION;
  pintarRed();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').then(reg => {
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller)
            modal('🔄', 'Nueva versión disponible', '', 'Toca para actualizar la app.', [['btn-or', 'Actualizar', () => { nw.postMessage('activar'); location.reload(); }], ['btn-out', 'Después', cerrarModal]]);
        });
      });
    });
  }
  const codigo = await S.meta.get('codigo');
  if (!codigo) { mostrar('sLogin'); $('hdrSub').textContent = 'Ingreso'; return; }
  await cargarDatosLocales();
  await refrescarDatos();
  form = (await S.meta.get('borrador')) || formVacio();
  fechaDeHoySiVacio();
  $('tabs').style.display = 'flex';
  armarFormulario();
  goTo(form._paso || 1);
  sincronizar();
  setInterval(() => { if (enLinea()) sincronizar(); }, 60000);
}

// ── Indicadores de carga ──
const SPIN = '<span class="spin"></span>';
function cargandoHTML(t) { return '<div class="cargando"><span class="spin grande"></span>' + t + '</div>'; }
function cargaOn(t) { $('cargaTxt').textContent = t || 'Cargando...'; $('carga').classList.add('open'); }
function cargaOff() { $('carga').classList.remove('open'); }

$('btnLogin').addEventListener('click', async () => {
  const c = $('codigo').value.trim().toUpperCase();
  const msg = $('loginMsg');
  if (!c) return;
  if (!enLinea()) { msg.innerHTML = '<div class="aviso err">Para ingresar la primera vez necesitas señal.</div>'; return; }
  msg.innerHTML = '<div class="aviso" style="display:flex;align-items:center">' + SPIN + 'Verificando código...</div>';
  $('btnLogin').disabled = true;
  try {
    await S.meta.set('codigo', c);
    const r = await S.llamar('login');
    await S.meta.set('yo', r.nombre);
    msg.innerHTML = '';
    location.reload();
  } catch (e) {
    await S.meta.del('codigo');
    msg.innerHTML = '<div class="aviso err">' + (/CODIGO/.test(e.message) ? 'Código no válido o desactivado.' : 'No se pudo conectar: ' + esc(e.message)) + '</div>';
    $('btnLogin').disabled = false;
  }
});

async function salir() {
  const cola = await S.lista('cola');
  if (cola.length && !confirm('Hay ' + cola.length + ' acta(s) sin enviar en este teléfono. Si cierras sesión no se pierden, pero no se enviarán hasta que vuelvas a ingresar. ¿Continuar?')) return;
  if (!confirm('¿Cerrar sesión en este teléfono?')) return;
  await S.meta.del('codigo'); location.reload();
}

async function pintarOficina() {
  const u = await S.meta.get('oficina'), b = $('btnOficina');
  if (!b) return;
  b.style.display = u ? '' : 'none';
  b.onclick = () => window.open(u, '_blank');
}
async function cargarDatosLocales() {
  const db = await S.meta.get('db');
  DB.yo = (await S.meta.get('yo')) || '';
  if (db) armarDB(db);
  pintarOficina();
}
function armarDB(data) {
  DB.tecnicos = data.tecnicos || []; DB.clientes = {};
  (data.clientes || []).forEach(({cliente, planta, contacto}) => {
    DB.clientes[cliente] = DB.clientes[cliente] || {};
    DB.clientes[cliente][planta] = DB.clientes[cliente][planta] || {contactos: [], equipos: []};
    if (contacto && !DB.clientes[cliente][planta].contactos.includes(contacto)) DB.clientes[cliente][planta].contactos.push(contacto);
  });
  (data.equipos || []).forEach(({cliente, planta, equipo}) => {
    const p = DB.clientes[cliente] && DB.clientes[cliente][planta];
    if (p && !p.equipos.includes(equipo)) p.equipos.push(equipo);
  });
}
async function refrescarDatos() {
  if (!enLinea() || !(await S.meta.get('codigo'))) return;
  try {
    const r = await S.llamar('getDB');
    if (r.base && (await S.meta.get('base')) !== r.base) { await S.meta.set('reservas', []); await S.meta.set('base', r.base); }   // cambió la planilla: los números reservados ya no sirven
    await S.meta.set('db', {tecnicos: r.tecnicos, clientes: r.clientes, equipos: r.equipos});
    if (r.yo) { DB.yo = r.yo; await S.meta.set('yo', r.yo); }
    await S.meta.set('oficina', r.oficina || ''); pintarOficina();
    armarDB(r);
    await reponerReservas();
  } catch (e) {
    if (/CODIGO/.test(e.message)) { await S.meta.del('codigo'); alert('Tu código fue desactivado. Pide uno nuevo a Manuel.'); location.reload(); }
  }
}
// Siempre tener 2 números de acta reservados para trabajar sin señal
async function reponerReservas() {
  const pool = (await S.meta.get('reservas')) || [];
  const anio = String(new Date().getFullYear()).slice(-2);
  const vigentes = pool.filter(n => n.endsWith('-' + anio));
  if (vigentes.length >= 2) { if (vigentes.length !== pool.length) await S.meta.set('reservas', vigentes); return; }
  const r = await S.llamar('reservar', {cantidad: 2 - vigentes.length});
  await S.meta.set('reservas', vigentes.concat(r.numeros));
}
async function tomarNumero() {
  const pool = (await S.meta.get('reservas')) || [];
  const n = pool.shift() || '';
  await S.meta.set('reservas', pool);
  return n;
}

// ══════════════ GUARDADO AUTOMÁTICO DEL BORRADOR ══════════════
let tGuardar = null;
function guardarBorrador() {
  clearTimeout(tGuardar);
  tGuardar = setTimeout(() => { form._paso = cur; S.meta.set('borrador', form); }, 400);
}

// ══════════════ SELECTOR CON BÚSQUEDA ══════════════
let ssActual = null;
function selector(mountId, {placeholder, label, items, valor, onSelect, multiple}) {
  const m = $(mountId); m.innerHTML = '';
  const b = document.createElement('button'); b.type = 'button'; b.className = 'ss-btn';
  const pintar = v => {
    const txt = multiple ? (v || []).join(', ') : v;
    b.textContent = txt || placeholder; b.classList.toggle('v', !!txt);
  };
  pintar(valor);
  b.addEventListener('click', () => {
    ssActual = {label, items, onSelect: v => { onSelect(v); pintar(multiple ? form.acompanante : v); }, multiple, valor: () => multiple ? form.acompanante : null};
    abrirSS();
  });
  m.appendChild(b);
  return {pintar};
}
function abrirSS() {
  $('ssBuscar').value = ''; pintarSS(''); $('ssPop').classList.add('open');
  setTimeout(() => $('ssBuscar').focus(), 50);
}
function pintarSS(q) {
  const l = $('ssList'); l.innerHTML = '';
  const items = ssActual.items().filter(i => !q || i.toLowerCase().includes(q.toLowerCase()));
  const sel = ssActual.multiple ? ssActual.valor() : [];
  items.forEach(i => {
    const d = document.createElement('div'); d.className = 'ss-item';
    d.textContent = (ssActual.multiple ? (sel.includes(i) ? '☑ ' : '☐ ') : '') + i;
    d.addEventListener('click', () => { ssActual.onSelect(i); if (ssActual.multiple) pintarSS($('ssBuscar').value); else cerrarSS(); });
    l.appendChild(d);
  });
  if (!items.length) { const d = document.createElement('div'); d.className = 'ss-item muted'; d.textContent = 'Sin resultados'; l.appendChild(d); }
  if (q.trim() && !items.some(i => i.toLowerCase() === q.trim().toLowerCase())) {
    const a = document.createElement('div'); a.className = 'ss-item add'; a.textContent = '＋ Usar "' + q.trim() + '" como nuevo ' + ssActual.label;
    a.addEventListener('click', () => { ssActual.onSelect(q.trim()); if (ssActual.multiple) { $('ssBuscar').value = ''; pintarSS(''); } else cerrarSS(); });
    l.appendChild(a);
  }
}
function cerrarSS() { $('ssPop').classList.remove('open'); }
$('ssBuscar').addEventListener('input', e => pintarSS(e.target.value));
$('ssCerrar').addEventListener('click', cerrarSS);
$('ssPop').addEventListener('click', e => { if (e.target.id === 'ssPop') cerrarSS(); });

// ══════════════ FORMULARIO ══════════════
const sel = {};
function armarFormulario() {
  const plantaData = () => (DB.clientes[form.cliente] || {})[form.planta] || {contactos: [], equipos: []};
  sel.tecnico = selector('m-tecnico', {placeholder: 'Seleccionar técnico...', label: 'técnico', items: () => DB.tecnicos, valor: form.tecnico,
    onSelect: v => { form.tecnico = v; guardarBorrador(); }});
  sel.acomp = selector('m-acomp', {placeholder: 'Ninguno', label: 'técnico', multiple: true, items: () => DB.tecnicos.filter(t => t !== form.tecnico), valor: form.acompanante,
    onSelect: v => { const i = form.acompanante.indexOf(v); if (i >= 0) form.acompanante.splice(i, 1); else form.acompanante.push(v); guardarBorrador(); }});
  sel.cliente = selector('m-cliente', {placeholder: 'Seleccionar empresa...', label: 'empresa', items: () => Object.keys(DB.clientes).sort(), valor: form.cliente,
    onSelect: v => { if (v !== form.cliente) { form.planta = ''; form.contacto = ''; sel.planta.pintar(''); sel.contacto.pintar(''); } form.cliente = v; guardarBorrador(); }});
  sel.planta = selector('m-planta', {placeholder: 'Seleccionar planta...', label: 'planta', items: () => Object.keys(DB.clientes[form.cliente] || {}).sort(), valor: form.planta,
    onSelect: v => { if (v !== form.planta) { form.contacto = ''; sel.contacto.pintar(''); } form.planta = v; guardarBorrador(); renderEquipos(); }});
  sel.contacto = selector('m-contacto', {placeholder: 'Seleccionar contacto...', label: 'contacto', items: () => plantaData().contactos, valor: form.contacto,
    onSelect: v => { form.contacto = v; guardarBorrador(); }});
  $('fecha').value = form.fecha; $('fecha').max = hoyISO(); $('tipo').value = form.tipo; $('ref').value = form.referencia; $('idioma').value = form.idioma || 'es';
  aplicarIdioma();
  $('avisoDia').innerHTML = form.actaAnterior && form.modo !== 'editar' ? '<div class="aviso">📅 Continuación del <b>Acta ' + esc(form.actaAnterior) + '</b>. Revisa los datos copiados y completa lo de hoy. <a href="#" onclick="quitarVinculo();return false">Quitar vínculo</a></div>' : '';
  $('colacion').value = form.colacion; $('transporte').value = form.transporte; $('recom').value = form.recomendaciones; $('mat').value = form.materiales || '';
  $('firmante').value = form.firmante; $('firmanteEd').value = form.firmante; $('npsCom').value = form.npsComentario; $('npsNo').checked = !!form.npsNo;
  renderEquipos(); renderFotos(); renderNPS();
  $('avisoEdicion').innerHTML = form.modo === 'editar' ? '<div class="aviso">✏️ Corrigiendo <b>Acta ' + esc(form.acta) + '</b> (Rev ' + esc(form.rev) + '). Al guardar se crea una nueva revisión y queda registrado qué cambió. <a href="#" onclick="descartarEdicion();return false">Descartar</a></div>' : '';
  $('bloqueFirmas').style.display = form.modo === 'editar' ? 'none' : '';
  $('bloqueEdicion').style.display = form.modo === 'editar' ? '' : 'none';
  $('btnFinal').textContent = form.modo === 'editar' ? '💾 Guardar corrección' : '✓ Generar acta firmada';
  limpiarFirma('sigTec'); limpiarFirma('sigCli');
}
[['fecha', 'fecha'], ['tipo', 'tipo'], ['ref', 'referencia'], ['recom', 'recomendaciones'], ['mat', 'materiales'], ['firmante', 'firmante'], ['firmanteEd', 'firmante'], ['npsCom', 'npsComentario']]
  .forEach(([id, k]) => $(id).addEventListener('input', e => { form[k] = e.target.value; guardarBorrador(); }));
$('colacion').addEventListener('input', e => { form.colacion = Number(e.target.value) || 0; guardarBorrador(); });
$('transporte').addEventListener('input', e => { form.transporte = Number(e.target.value) || 0; guardarBorrador(); });
$('idioma').addEventListener('change', e => { form.idioma = e.target.value; aplicarIdioma(); guardarBorrador(); });
function quitarVinculo() { form.actaAnterior = ''; $('avisoDia').innerHTML = ''; guardarBorrador(); }
$('npsNo').addEventListener('change', e => { form.npsNo = e.target.checked; if (form.npsNo) form.nps = null; renderNPS(); guardarBorrador(); });

function renderEquipos() {
  const c = $('eqContainer'); c.innerHTML = '';
  const eqs = ((DB.clientes[form.cliente] || {})[form.planta] || {}).equipos || [];
  form.equipos.forEach((eq, i) => {
    const card = document.createElement('div'); card.className = 'eq-card';
    card.innerHTML = '<div class="eq-num">Equipo ' + (i + 1) + '</div>' + (form.equipos.length > 1 ? '<button class="eq-del" type="button">✕</button>' : '') +
      '<div class="f"><label>Equipo</label><div id="m-eq' + i + '"></div></div>' +
      '<div class="f"><label>ID / N° serie (si no va en el nombre)</label><input id="se' + i + '"></div>' +
      '<div class="frow"><div class="f"><label>Hora inicio</label><input type="time" id="ini' + i + '"></div><div class="f"><label>Hora fin</label><input type="time" id="fin' + i + '"></div></div>';
    c.appendChild(card);
    const d = card.querySelector('.eq-del'); if (d) d.addEventListener('click', () => { if (confirm('¿Quitar el equipo ' + (i + 1) + '?')) { form.equipos.splice(i, 1); guardarBorrador(); renderEquipos(); } });
    selector('m-eq' + i, {placeholder: 'Seleccionar equipo...', label: 'equipo', items: () => eqs, valor: eq.nombre, onSelect: v => { eq.nombre = v; guardarBorrador(); }});
    [['se', 'serie'], ['ini', 'ini'], ['fin', 'fin']].forEach(([p, k]) => { const el = $(p + i); el.value = eq[k] || ''; el.addEventListener('input', () => { eq[k] = el.value; guardarBorrador(); }); });
  });
}
function addEquipo() { form.equipos.push({nombre: '', serie: '', ini: '', fin: '', detalle: ''}); guardarBorrador(); renderEquipos(); }

function renderTrabajo() {
  const c = $('trabajoContainer'); c.innerHTML = '';
  form.equipos.forEach((eq, i) => {
    const card = document.createElement('div'); card.className = 'card';
    card.innerHTML = '<div class="ctitle">🔧 ' + esc(eq.nombre || 'Equipo ' + (i + 1)) + (eq.serie ? ' — ' + esc(eq.serie) : '') + '</div><div class="f"><label>Detalle del trabajo realizado</label><textarea rows="5" placeholder="Describe el trabajo realizado..."></textarea></div>';
    const ta = card.querySelector('textarea'); ta.value = eq.detalle || '';
    ta.addEventListener('input', () => { eq.detalle = ta.value; guardarBorrador(); });
    c.appendChild(card);
  });
}

// ── Fotos (se comprimen y quedan en el teléfono hasta enviarse) ──
function comprimir(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = e => { const img = new Image(); img.onload = () => {
      const M = 1600, k = Math.min(1, M / Math.max(img.width, img.height));
      const cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      res({src: cv.toDataURL('image/jpeg', 0.8), w: cv.width, h: cv.height});
    }; img.onerror = rej; img.src = e.target.result; };
    r.onerror = rej; r.readAsDataURL(file);
  });
}
$('fotoInput').addEventListener('change', async function () {
  const libres = MAX_FOTOS - form.fotos.length;
  const files = Array.from(this.files).slice(0, Math.max(libres, 0));
  if (this.files.length > files.length) alert('Máximo ' + MAX_FOTOS + ' fotos por acta.');
  for (const f of files) {
    try { const c = await comprimir(f); form.fotos.push({src: c.src, w: c.w, h: c.h, caption: '', nombre: f.name.replace(/\.\w+$/, '')}); }
    catch (e) { alert('No se pudo leer ' + f.name); }
  }
  this.value = ''; guardarBorrador(); renderFotos();
});
function renderFotos() {
  const g = $('fotosGrid'); g.innerHTML = '';
  form.fotos.forEach((f, i) => {
    const d = document.createElement('div'); d.className = 'foto';
    d.innerHTML = '<img><span class="ord">' + (i + 1) + '</span><button class="x" type="button">✕</button><input placeholder="¿Qué muestra?">';
    const img = d.querySelector('img');
    if (f.src) img.src = f.src; else if (f.id) cargarMiniatura(f.id, img);
    d.querySelector('.x').addEventListener('click', () => { if (confirm('¿Quitar la foto ' + (i + 1) + '?')) { form.fotos.splice(i, 1); guardarBorrador(); renderFotos(); } });
    const inp = d.querySelector('input'); inp.value = f.caption || ''; inp.addEventListener('input', () => { f.caption = inp.value; guardarBorrador(); });
    g.appendChild(d);
  });
  $('fotoCount').textContent = '(' + form.fotos.length + '/' + MAX_FOTOS + ')';
}
async function cargarMiniatura(id, img) {
  if (!enLinea()) return;
  img.classList.add('cargandoImg');
  try { const r = await S.llamar('archivo', {id, miniatura: true}); img.src = 'data:' + r.tipo + ';base64,' + r.data; } catch (e) {}
  finally { img.classList.remove('cargandoImg'); }
}

// ── Firmas ──
function initFirma(id) {
  const cv = $(id), ctx = cv.getContext('2d'); let on = false, lx = 0, ly = 0;
  const pt = e => { const r = cv.getBoundingClientRect(), s = e.touches ? e.touches[0] : e; return [(s.clientX - r.left) * cv.width / r.width, (s.clientY - r.top) * cv.height / r.height]; };
  const linea = e => { if (!on) return; const [x, y] = pt(e); ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(x, y); ctx.strokeStyle = '#111'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.stroke(); [lx, ly] = [x, y]; cv.classList.add('ok'); cv.dataset.firmado = '1'; };
  cv.addEventListener('pointerdown', e => { on = true; [lx, ly] = pt(e); cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', linea);
  cv.addEventListener('pointerup', () => on = false);
  cv.addEventListener('pointercancel', () => on = false);
}
function limpiarFirma(id) { const cv = $(id); cv.getContext('2d').clearRect(0, 0, cv.width, cv.height); cv.classList.remove('ok'); cv.dataset.firmado = ''; }
document.querySelectorAll('.sig-clr').forEach(b => b.addEventListener('click', () => limpiarFirma(b.dataset.c)));
function firmaJPG(id) {
  const s = $(id), o = document.createElement('canvas'); o.width = s.width; o.height = s.height;
  const x = o.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, o.width, o.height); x.drawImage(s, 0, 0);
  return o.toDataURL('image/jpeg', 0.85);
}

// ── NPS ──
function renderNPS() {
  const c = $('nps'); c.innerHTML = '';
  for (let i = 0; i <= 10; i++) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = i;
    if (form.nps === i) b.className = 'on';
    b.addEventListener('click', () => { form.nps = i; form.npsNo = false; $('npsNo').checked = false; renderNPS(); guardarBorrador(); });
    c.appendChild(b);
  }
}

// ══════════════ NAVEGACIÓN ══════════════
const TIT = ['', 'Datos generales', 'Equipos y tiempos', 'Trabajo realizado', 'Revisar y firmar'];
function mostrar(id) { document.querySelectorAll('.scr').forEach(s => s.classList.remove('act')); $(id).classList.add('act'); window.scrollTo(0, 0); }
function goTo(n) {
  if (n > cur) for (let k = cur; k < n; k++) if (!validar(k)) return;
  cur = n; mostrar('s' + n);
  if (n === 3) renderTrabajo();
  if (n === 4) renderResumen();
  $('hdrSub').textContent = (form.modo === 'editar' ? 'Corrección ' + form.acta + ' · ' : '') + TIT[n];
  marcarTab('tabNueva');
  guardarBorrador();
}
function irNueva() { if (fechaDeHoySiVacio()) armarFormulario(); goTo(cur || 1); }
// Un acta nueva sin datos ingresados siempre parte con la fecha de hoy (el borrador vacío pudo quedar de otro día)
function fechaDeHoySiVacio() {
  if (!form || form.modo !== 'nueva' || form.fecha === hoyISO()) return false;
  const tocada = form.cliente || form.referencia || form.fotos.length || form.equipos.some(e => e.nombre || e.ini || e.detalle);
  if (tocada) return false;
  form.fecha = hoyISO(); form._fechaOk = ''; guardarBorrador(); return true;
}
function validar(n) {
  if (n === 1) {
    if (!form.tecnico) return alerta('Selecciona el técnico responsable');
    if (!form.cliente) return alerta('Selecciona la empresa');
    if (!form.planta) return alerta('Selecciona la planta');
    if (!form.referencia.trim()) return alerta('Ingresa la referencia');
    if (!form.fecha) return alerta('Ingresa la fecha');
    if (form.fecha > hoyISO()) return alerta('La fecha no puede ser posterior a hoy');
    if (form.modo === 'nueva' && form.fecha < hoyISO() && form._fechaOk !== form.fecha) {
      if (!confirm('La fecha del acta es ' + fechaLarga(form.fecha) + ', anterior a hoy. ¿Es correcta?')) return false;
      form._fechaOk = form.fecha; guardarBorrador();
    }
  }
  if (n === 2) for (let i = 0; i < form.equipos.length; i++) {
    const e = form.equipos[i];
    if (!e.nombre) return alerta('Equipo ' + (i + 1) + ': selecciona o escribe el equipo');
    if (!e.ini || !e.fin) return alerta('Equipo ' + (i + 1) + ': indica hora de inicio y fin');
    if (e.fin <= e.ini) return alerta('Equipo ' + (i + 1) + ': la hora de fin debe ser posterior a la de inicio');
  }
  if (n === 3 && form.equipos.some(e => !String(e.detalle || '').trim())) return alerta('Describe el trabajo realizado en cada equipo');
  return true;
}
function alerta(m) { alert(m); return false; }

function horasTotales() {
  const ini = form.equipos.map(e => e.ini).filter(Boolean).sort(), fin = form.equipos.map(e => e.fin).filter(Boolean).sort();
  if (!ini.length || !fin.length) return 0;
  const m = s => { const p = s.split(':'); return +p[0] * 60 + +p[1]; };
  return Math.round(((m(fin[fin.length - 1]) - m(ini[0])) - (form.colacion || 0)) / 6) / 10;
}
const fechaLarga = iso => { const p = String(iso).split('-'); if (p.length !== 3) return iso; const M = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre']; return (+p[2]) + ' de ' + M[+p[1] - 1] + ' de ' + p[0]; };
const coma = n => String(n).replace('.', ',');
const fechaLargaEn = iso => { const p = String(iso).split('-'); if (p.length !== 3) return iso; const M = ['January','February','March','April','May','June','July','August','September','October','November','December']; return M[+p[1] - 1] + ' ' + (+p[2]) + ', ' + p[0]; };
const fechaTxt = (iso, idioma) => idioma === 'en' ? fechaLargaEn(iso) : fechaLarga(iso);
const numTxt = (n, idioma) => idioma === 'en' ? String(n) : coma(n);

function renderResumen() {
  const fila = (k, v) => v ? '<tr><td>' + k + '</td><td>' + esc(v) + '</td></tr>' : '';
  const T = TXde(form);
  let h = '<table class="resumen" style="width:100%;border-collapse:collapse">' +
    fila(T.cliente, form.cliente + (form.planta ? ' – ' + form.planta : '')) + fila(T.solic, form.contacto) + fila(T.ref, form.referencia) +
    fila(T.fecha, fechaTxt(form.fecha, form.idioma)) + fila(T.tecs, [form.tecnico].concat(form.acompanante).join(', ')) +
    fila(T.horas, numTxt(horasTotales(), form.idioma) + ' h' + (form.colacion ? T.colac(form.colacion) : '')) +
    fila(T.cont, form.actaAnterior ? T.nActa + ' ' + form.actaAnterior : '') + '</table>';
  form.equipos.forEach((e, i) => { h += '<div style="margin-top:10px"><b>' + esc(e.nombre || T.equipo + ' ' + (i + 1)) + '</b> <span style="color:#888;font-size:13px">' + esc(e.serie || '') + ' ' + esc(e.ini) + '–' + esc(e.fin) + '</span><div class="pre">' + esc(e.detalle) + '</div></div>'; });
  if (form.recomendaciones) h += '<div style="margin-top:10px"><b>' + T.recom + '</b><div class="pre">' + esc(form.recomendaciones) + '</div></div>';
  if (form.materiales) h += '<div style="margin-top:10px"><b>' + T.mat + '</b><div class="pre">' + esc(form.materiales) + '</div></div>';
  h += '<div style="margin-top:10px;color:#888;font-size:13px">' + form.fotos.length + (form.idioma === 'en' ? ' photo(s)' : ' foto(s)') + '</div>';
  $('resumen').innerHTML = h;
}

// ══════════════ GENERAR / GUARDAR ══════════════
$('btnFinal').addEventListener('click', async () => {
  for (const n of [1, 2, 3]) if (!validar(n)) { goTo(n); return; }
  if (form.fotos.some(f => !String(f.caption || '').trim()) && !confirm('Hay fotos sin explicación. ¿Continuar igual?')) return;
  if (form.modo === 'editar') return guardarCorreccion();
  if (!$('sigTec').dataset.firmado) return alerta('Falta la firma del técnico');
  if (!form.firmante.trim()) return alerta('Indica el nombre de quien recibe');
  if (!$('sigCli').dataset.firmado) return alerta('Falta la firma del cliente');
  if (form.nps === null && !form.npsNo) return alerta('Falta la respuesta del cliente a la pregunta de recomendación (o marca que prefirió no responder)');
  const btn = $('btnFinal'), txtBtn = btn.textContent; btn.disabled = true;
  btn.innerHTML = '<span class="spin blanco"></span>Generando acta...';
  try {
    const numero = await tomarNumero();
    const firmadoEn = Date.now();
    const sigTec = firmaJPG('sigTec'), sigCli = firmaJPG('sigCli');
    const pdf = await generarPDF(Object.assign({}, form, {numero, sigTec, sigCli, firmadoEn}));
    const datos = {numero, tecnico: form.tecnico, acompanante: form.acompanante.join(', '), fecha: form.fecha, tipo: form.tipo,
      cliente: form.cliente, planta: form.planta, contacto: form.contacto, referencia: form.referencia, colacion: form.colacion, transporte: form.transporte,
      equipos: form.equipos, fotos: form.fotos, recomendaciones: form.recomendaciones, materiales: form.materiales || '', firmante: form.firmante,
      sigTec, sigCli, firmadoEn, pdf: pdf.dataUrl, nps: form.npsNo ? '' : form.nps, npsComentario: form.npsComentario,
      idioma: form.idioma || 'es', actaAnterior: form.actaAnterior || ''};
    await recordarServicio(datos);
    await S.guardar('cola', {appId: form.appId, tipo: 'nueva', datos: limpiarObj(datos), creado: Date.now(), intentos: 0});
    const nombre = 'Acta ' + (numero || 'pendiente') + ' Rev 01.pdf';
    const blob = pdf.blob;
    form = formVacio(); await S.meta.set('borrador', form); armarFormulario(); cur = 1;
    registrarSync(); sincronizar();
    modal('✅', 'Acta firmada', numero ? 'N° ' + numero : 'N° pendiente',
      'Quedó guardada en el teléfono y se enviará sola a revisión cuando haya señal.' + (numero ? '' : '<br>El número se asignará al enviarla.'),
      [['btn-or', '📤 Compartir PDF con el cliente', () => compartir(blob, nombre)], ['btn-out', '📄 Ver PDF', () => verBlob(blob)], ['btn-out', 'Nueva acta', () => { cerrarModal(); goTo(1); }]]);
  } catch (e) { alert('No se pudo generar el acta: ' + e.message); }
  finally { btn.disabled = false; btn.textContent = txtBtn; }
});

async function guardarCorreccion() {
  const datos = {acta: form.acta, tecnico: form.tecnico, acompanante: form.acompanante.join(', '), fecha: form.fecha, tipo: form.tipo,
    cliente: form.cliente, planta: form.planta, contacto: form.contacto, referencia: form.referencia, colacion: form.colacion, transporte: form.transporte,
    equipos: form.equipos, fotos: form.fotos, recomendaciones: form.recomendaciones, materiales: form.materiales || '', firmante: form.firmante,
    idioma: form.idioma || 'es', actaAnterior: form.actaAnterior || ''};
  await S.guardar('cola', {appId: uid(), tipo: 'actualizar', datos: limpiarObj(datos), creado: Date.now(), intentos: 0});
  const acta = form.acta;
  form = formVacio(); await S.meta.set('borrador', form); armarFormulario(); cur = 1;
  registrarSync(); sincronizar();
  modal('💾', 'Corrección guardada', 'Acta ' + acta, 'Se enviará cuando haya señal. Ahí se crea la nueva revisión con el detalle de los cambios y el acta vuelve a revisión.', [['btn-or', 'Ver mis actas', () => { cerrarModal(); irActas(); }]]);
}
function descartarEdicion() { if (!confirm('¿Descartar la corrección?')) return; form = formVacio(); S.meta.set('borrador', form); armarFormulario(); goTo(1); }

async function compartir(blob, nombre) {
  const file = new File([blob], nombre, {type: 'application/pdf'});
  if (navigator.canShare && navigator.canShare({files: [file]})) {
    try { await navigator.share({files: [file], title: nombre}); } catch (e) {}
  } else verBlob(blob, nombre);
}
function verBlob(blob, nombre) {
  const u = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = u; a.target = '_blank'; if (nombre) a.download = nombre; a.click();
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}

// ══════════════ PDF EN EL TELÉFONO (Rev 01) ══════════════
let logoPDF = null;
async function cargarLogo() {
  if (logoPDF) return logoPDF;
  const b = await (await fetch('img/logo-pdf.jpg')).blob();
  logoPDF = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); });
  return logoPDF;
}
function dimImagen(src) { return new Promise(r => { const i = new Image(); i.onload = () => r([i.width, i.height]); i.onerror = () => r([4, 3]); i.src = src; }); }

// Limpia texto escrito en el celular: caracteres invisibles (espacios de ancho cero que meten algunos teclados)
// y símbolos que la fuente del PDF no puede dibujar (emojis, viñetas raras).
const WINANSI_EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
function limpiarTexto(t) {
  if (typeof t !== 'string' || t.startsWith('data:')) return t;
  return t.replace(/[\u200B-\u200F\u2060\uFEFF\u00AD]/g, '').replace(/[\u00A0\u2007\u202F]/g, ' ')
    .replace(/[\u25AA\u25AB\u25CF\u25E6\u2023\u2043\u2219\u25A0\u25A1\u27A2\u2794\u2192\u2713\u2714\u2705]/g, '•')
    .replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\n\t\x20-\xFF]/g, c => WINANSI_EXTRA.includes(c) ? c : '')
    .replace(/^[ \t]+/gm, '');
}
function limpiarObj(o) {
  if (typeof o === 'string') return limpiarTexto(o);
  if (Array.isArray(o)) return o.map(limpiarObj);
  if (o && typeof o === 'object') { const r = {}; for (const k in o) r[k] = limpiarObj(o[k]); return r; }
  return o;
}
function horaCorta(d) { return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }

async function generarPDF(a) {
  a = limpiarObj(a);
  const T = TXde(a), en = a.idioma === 'en';
  const {jsPDF} = window.jspdf;
  const doc = new jsPDF({unit: 'mm', format: 'a4'});
  const W = 210, H = 297, M = 14, CW = W - 2 * M;
  const DK = [51, 63, 72], OR = [222, 124, 0], GR = [110, 120, 128];
  const numero = a.numero || T.pendiente;
  let y = M;
  const logo = await cargarLogo();
  const enc = () => {
    doc.addImage(logo, 'JPEG', M, y, 46, 11);
    doc.setTextColor(...DK); doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text(T.acta, W - M, y + 4, {align: 'right'});
    doc.setTextColor(...OR); doc.setFontSize(15); doc.text(T.no + ' ' + numero, W - M, y + 10, {align: 'right'});
    doc.setTextColor(...GR); doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.text('Rev 01 · ' + a.tipo, W - M, y + 14, {align: 'right'});
    y += 17; doc.setDrawColor(...OR); doc.setLineWidth(0.8); doc.line(M, y, W - M, y); y += 5;
  };
  const salto = alto => { if (y + alto > H - 16) { doc.addPage(); y = M; enc(); } };
  const seccion = t => { salto(14); doc.setFillColor(...DK); doc.rect(M, y, CW, 6.5, 'F'); doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.text(t, M + 2.5, y + 4.5); y += 9; };
  const parrafo = (t, x, w, tam) => {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(tam || 9.5); doc.setTextColor(...DK);
    doc.splitTextToSize(String(t || ''), w).forEach(l => { salto(5); doc.text(l, x, y + 3.5); y += 4.6; });
  };
  enc();
  seccion(T.datos);
  const filas = [[T.cliente, a.cliente + (a.planta ? ' – ' + a.planta : '')], [T.solic, a.contacto || '—'], [T.ref, a.referencia],
    [T.fecha, fechaTxt(a.fecha, a.idioma)], [T.tecs, [a.tecnico].concat(a.acompanante || []).join(', ')],
    [T.horas, numTxt(horasTotales(), a.idioma) + ' h' + (a.colacion ? T.colac(a.colacion) : '')]];
  if (a.actaAnterior) filas.push([T.cont, T.nActa + ' ' + a.actaAnterior]);
  filas.forEach(([k, v]) => {
    const ls = doc.splitTextToSize(String(v), CW - 48); const h = Math.max(6, ls.length * 4.6 + 1.6);
    salto(h); doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(...GR); doc.text(k, M + 1.5, y + 4);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...DK); ls.forEach((l, i) => doc.text(l, M + 46, y + 4 + i * 4.6));
    y += h; doc.setDrawColor(227, 227, 227); doc.setLineWidth(0.2); doc.line(M, y, W - M, y);
  });
  y += 3;
  seccion(T.trabajo);
  a.equipos.forEach((e, i) => {
    salto(16); doc.setFillColor(242, 243, 244); doc.rect(M, y, CW, 6.5, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(...DK); const t = e.nombre || T.equipo + ' ' + (i + 1); doc.text(t, M + 2, y + 4.5);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...GR); doc.text((e.serie ? T.serie + e.serie + ' · ' : '') + e.ini + T.a + e.fin, W - M - 2, y + 4.5, {align: 'right'});
    y += 8.5; parrafo(e.detalle, M + 2, CW - 4); y += 3;
  });
  if (a.recomendaciones) { seccion(T.recom); parrafo(a.recomendaciones, M + 2, CW - 4); y += 3; }
  if (a.materiales) { seccion(T.mat); parrafo(a.materiales, M + 2, CW - 4); y += 3; }
  if (a.fotos.length) {
    seccion(T.fotos);
    const BW = (CW - 6) / 2, BH = 62;
    for (let i = 0; i < a.fotos.length; i += 2) {
      salto(BH + 10);
      for (let j = 0; j < 2; j++) {
        const f = a.fotos[i + j]; if (!f) continue;
        const x0 = M + j * (BW + 6);
        if (f.src) {
          const [w, h] = f.w ? [f.w, f.h] : await dimImagen(f.src);
          const k = Math.min(BW / w, BH / h), iw = w * k, ih = h * k;
          doc.addImage(f.src, 'JPEG', x0 + (BW - iw) / 2, y + (BH - ih) / 2, iw, ih);
        }
        doc.setFontSize(8.5); doc.setTextColor(...DK);
        const cap = doc.splitTextToSize(T.foto + ' ' + (i + j + 1) + '. ' + (f.caption || ''), BW);
        cap.slice(0, 2).forEach((l, n) => doc.text(l, x0 + BW / 2, y + BH + 4 + n * 3.8, {align: 'center'}));
      }
      y += BH + 12;
    }
  }
  seccion(T.conf);
  salto(48);
  const FW = (CW - 16) / 2;
  [[a.sigTec, T.tec, a.tecnico], [a.sigCli, T.cli, a.firmante]].forEach(([img, rol, nom], j) => {
    const x0 = M + j * (FW + 16);
    doc.addImage(img, 'JPEG', x0 + (FW - 60) / 2, y, 60, 28.5);
    doc.setDrawColor(...DK); doc.setLineWidth(0.3); doc.line(x0, y + 30, x0 + FW, y + 30);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...GR); doc.text(rol, x0 + FW / 2, y + 34, {align: 'center'});
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...DK); doc.text(String(nom || ''), x0 + FW / 2, y + 38.5, {align: 'center'});
  });
  y += 43;
  const fd = new Date(a.firmadoEn);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...GR);
  doc.text(T.firmado(en ? fd.toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric'}) : fd.toLocaleDateString('es-CL'), horaCorta(fd)), M, y);
  const n = doc.getNumberOfPages();
  for (let p = 1; p <= n; p++) {
    doc.setPage(p); doc.setDrawColor(221, 221, 221); doc.setLineWidth(0.2); doc.line(M, H - 11, W - M, H - 11);
    doc.setFontSize(7.5); doc.setTextColor(140, 140, 140);
    doc.text('Proapsis SpA · Carretera General San Martín 6000, of. 202, Colina · ' + T.nActa + ' ' + numero + ' Rev 01 · ' + T.pag(p, n), W / 2, H - 7, {align: 'center'});
  }
  const blob = doc.output('blob');
  const dataUrl = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); });
  return {blob, dataUrl};
}

// ══════════════ ENVÍO ══════════════
async function registrarSync() {
  try { const reg = await navigator.serviceWorker.ready; if (reg.sync) await reg.sync.register('enviar-actas'); } catch (e) {}
}
async function sincronizar() {
  if (!enLinea()) { pintarPendientes(); return; }
  try { await S.sincronizar(); } catch (e) {}
  await pintarPendientes();
  if ($('sActas').classList.contains('act')) { pintarCola(); cargarActas(); }
  try { await reponerReservas(); } catch (e) {}
}
async function pintarPendientes() {
  const n = (await S.lista('cola')).length, b = $('nPend');
  b.style.display = n ? '' : 'none'; b.textContent = n;
}

// ══════════════ MIS ACTAS ══════════════
async function irActas() {
  mostrar('sActas'); $('hdrSub').textContent = 'Actas';
  marcarTab('tabActas'); pintarBtnPlanilla();
  await pintarCola(); cargarActas();
}
async function pintarCola() {
  const cola = (await S.lista('cola')).sort((a, b) => b.creado - a.creado);
  $('tituloCola').style.display = cola.length ? '' : 'none';
  $('avisoCola').innerHTML = cola.length ? '<div class="aviso">' + cola.length + ' pendiente(s) de envío. Se envían solas cuando hay señal. <b>No desinstales la app ni borres sus datos</b> mientras haya pendientes.' +
    (enLinea() ? ' <a href="#" onclick="enviarAhora();return false">Enviar ahora</a>' : '') + '</div>' : '';
  const l = $('listaCola'); l.innerHTML = '';
  cola.forEach(it => {
    const d = it.datos, t = it.tipo === 'nueva' ? 'Acta ' + (d.numero || '(n° al enviar)') : it.tipo === 'actualizar' ? 'Corrección Acta ' + d.acta : 'Enviar a revisión ' + d.acta;
    const el = document.createElement('div'); el.className = 'item';
    el.innerHTML = '<div style="flex:1"><div class="t">' + esc(t) + '</div><div class="s">' + esc((d.cliente || '') + (d.planta ? ' — ' + d.planta : '')) + ' · ' + esc(d.referencia || '') + '</div>' +
      (it.error ? '<div class="s" style="color:#b71c1c">Último intento: ' + esc(it.error) + '</div>' : '') + '</div><span class="badge ' + (it.error && it.intentos > 2 ? 'b-err' : 'b-pend') + '">Por enviar</span>';
    el.addEventListener('click', () => modal('⏳', t, '', 'Está guardada en este teléfono y se enviará a la planilla cuando haya señal. Una vez enviada aparece abajo, en "Actas en la planilla", y ahí se puede abrir y corregir.' + (it.error ? '<br><br>Último intento: ' + esc(it.error) : ''),
      [['btn-or', enLinea() ? 'Enviar ahora' : 'Sin señal: se enviará después', () => { cerrarModal(); if (enLinea()) enviarAhora(); }], ['btn-out', 'Cerrar', cerrarModal]]));
    l.appendChild(el);
  });
  pintarPendientes();
}
async function enviarAhora() {
  $('avisoCola').innerHTML = '<div class="aviso" style="display:flex;align-items:center">' + SPIN + 'Enviando...</div>';
  await sincronizar(); await pintarCola(); cargarActas();
}
async function cargarActas() {
  const l = $('listaActas');
  if (!enLinea()) { l.innerHTML = '<div class="vacio">Sin señal: la lista de actas se ve con conexión.</div>'; return; }
  l.innerHTML = cargandoHTML('Cargando actas...');
  try { const r = await S.llamar('misActas'); reportes = r.reportes || []; pintarActas(); }
  catch (e) { l.innerHTML = '<div class="vacio">No se pudo cargar: ' + esc(e.message) + '</div>'; }
}
function claseEstado(e) { e = e || ''; if (e === 'Borrador') return 'b-pend'; if (e.startsWith('Pendiente')) return 'b-rev'; if (e.startsWith('Por')) return 'b-err'; if (e.startsWith('Enviada (')) return 'b-pend'; if (e.startsWith('Revisada') || e === 'Enviado') return 'b-ok'; return 'b-gris'; }
let filtroActas = 'todas', limiteActas = 50;
function filtrarActas(f) { filtroActas = f; limiteActas = 50; $('fTodas').classList.toggle('on', f === 'todas'); $('fMias').classList.toggle('on', f === 'mias'); pintarActas(); }
async function pintarBtnPlanilla() {
  const base = await S.meta.get('base'), b = $('btnPlanilla');
  b.style.display = base ? '' : 'none';
  b.onclick = () => window.open('https://docs.google.com/spreadsheets/d/' + base + '/edit', '_blank');
}
function pintarActas() {
  const q = $('buscar').value.trim().toLowerCase(), l = $('listaActas'); l.innerHTML = ''; $('masActas').innerHTML = '';
  const todas = reportes.filter(r => (filtroActas !== 'mias' || r.mia) && (!q || [r.acta, r.cliente, r.planta, r.tecnico, r.referencia].join(' ').toLowerCase().includes(q)));
  const f = todas.slice(0, limiteActas);
  if (!f.length) { l.innerHTML = '<div class="vacio">Sin resultados.</div>'; return; }
  if (todas.length > f.length) {
    const b = document.createElement('button'); b.className = 'btn btn-out'; b.textContent = 'Ver más (' + (todas.length - f.length) + ' restantes)';
    b.onclick = () => { limiteActas += 50; pintarActas(); }; $('masActas').appendChild(b);
  }
  f.forEach(r => {
    const d = document.createElement('div'); d.className = 'item';
    d.innerHTML = '<div style="flex:1"><div class="t">Acta ' + esc(r.acta) + (r.rev ? ' <span style="font-size:11px;color:#999">Rev ' + esc(r.rev) + '</span>' : '') + '</div><div class="s">' + esc(r.cliente) + (r.planta ? ' — ' + esc(r.planta) : '') + ' · ' + esc(r.fecha) + '</div><div class="s">' + esc(r.referencia) + ' · ' + esc(r.tecnico) + '</div></div><span class="badge ' + claseEstado(r.estado) + '">' + esc(r.estado) + '</span>';
    d.addEventListener('click', () => abrirActa(r.acta));
    l.appendChild(d);
  });
}
$('buscar').addEventListener('input', () => { limiteActas = 50; pintarActas(); });

let actaVista = null;
async function abrirActa(acta) {
  mostrar('sDetalle'); $('dTit').textContent = 'Acta ' + acta; $('dSub').textContent = ''; $('dBadge').textContent = '';
  $('dAcciones').innerHTML = ''; $('dCuerpo').innerHTML = cargandoHTML('Cargando acta...');
  try {
    const r = await S.llamar('getActa', {acta}); const a = actaVista = r.data;
    $('dSub').textContent = a.cliente + (a.planta ? ' — ' + a.planta : '') + ' · ' + a.fecha + (a.rev ? ' · Rev ' + a.rev : '');
    $('dBadge').className = 'badge ' + claseEstado(a.estado); $('dBadge').textContent = a.estado || '(sin estado)';
    const acc = $('dAcciones');
    const mk = (cls, txt, fn) => { const b = document.createElement('button'); b.className = 'btn ' + cls; b.textContent = txt; b.addEventListener('click', fn); acc.appendChild(b); };
    const pdfId = (a.pdf.match(/[-\w]{25,}/) || [])[0];
    if (pdfId) mk('btn-dk', '📄 Ver PDF (Rev ' + a.rev + ')', () => abrirPDF(pdfId, 'Acta ' + a.acta + ' Rev ' + a.rev + '.pdf'));
    if (a.editable) mk('btn-or', '✏️ Corregir acta', () => corregir(a));
    mk('btn-out', '📅 Agregar día a este servicio', () => nuevaDesde(a, a.acta));
    if (a.mia === false) acc.insertAdjacentHTML('beforeend', '<div class="aviso">Acta de ' + esc(a.tecnico) + ': solo de consulta.</div>');
    if (a.editable) acc.insertAdjacentHTML('beforeend', '<div class="aviso">Puedes corregirla cuando quieras: cada corrección crea una nueva revisión y queda registrado qué cambió.</div>');
    const fila = (k, v) => v ? '<tr><td>' + k + '</td><td>' + esc(v) + '</td></tr>' : '';
    let h = '<div class="card"><table class="resumen" style="width:100%;border-collapse:collapse">' + fila('Referencia', a.referencia) + fila('Solicitado por', a.contacto) +
      fila('Técnico(s)', [a.tecnico, a.acompanante].filter(Boolean).join(', ')) + fila('Horas', a.horas ? a.horas + ' h' : '') + fila('Recibido por', a.firmante) + '</table></div>';
    (a.equipos || []).forEach((e, i) => { h += '<div class="card"><div class="ctitle">🔧 ' + esc(e.nombre || 'Equipo ' + (i + 1)) + (e.serie ? ' — ' + esc(e.serie) : '') + '</div><div class="pre">' + esc(e.detalle) + '</div></div>'; });
    if (a.recomendaciones) h += '<div class="card"><div class="ctitle">⚠️ Recomendaciones</div><div class="pre">' + esc(a.recomendaciones) + '</div></div>';
    if (a.materiales) h += '<div class="card"><div class="ctitle">🔩 Materiales utilizados</div><div class="pre">' + esc(a.materiales) + '</div></div>';
    if ((a.fotos || []).length) h += '<div class="card"><div class="ctitle">📸 Fotos</div><div class="foto-grid" id="dFotos"></div></div>';
    $('dCuerpo').innerHTML = h;
    (a.fotos || []).forEach((f, i) => {
      const d = document.createElement('div'); d.className = 'foto'; d.innerHTML = '<img><span class="ord">' + (i + 1) + '</span><div style="font-size:12px;color:#666;margin-top:3px">' + esc(f.caption) + '</div>';
      $('dFotos').appendChild(d); if (f.id) cargarMiniatura(f.id, d.querySelector('img'));
    });
  } catch (e) { $('dCuerpo').innerHTML = '<div class="aviso err">' + esc(e.message) + '</div>'; }
}
async function abrirPDF(id, nombre) {
  cargaOn('Descargando PDF...');
  try {
    const r = await S.llamar('archivo', {id});
    const bin = atob(r.data), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const blob = new Blob([u8], {type: 'application/pdf'});
    modal('📄', nombre, '', '', [['btn-or', 'Compartir', () => compartir(blob, nombre)], ['btn-out', 'Abrir', () => verBlob(blob, nombre)], ['btn-out', 'Cerrar', cerrarModal]]);
  } catch (e) { alert('No se pudo abrir el PDF: ' + e.message); }
  finally { cargaOff(); }
}
async function corregir(a) {
  if (form && (form.referencia || form.cliente) && form.modo === 'nueva' && !confirm('Tienes un acta nueva a medio llenar y se va a descartar para abrir esta corrección. ¿Continuar?')) return;
  form = Object.assign(formVacio(), {modo: 'editar', acta: a.acta, rev: a.rev, tecnico: a.tecnico, acompanante: String(a.acompanante || '').split(',').map(s => s.trim()).filter(Boolean),
    fecha: a.fecha, tipo: a.tipo || 'SERTEC', cliente: a.cliente, planta: a.planta, contacto: a.contacto, referencia: a.referencia,
    colacion: a.colacion, transporte: a.transporte, equipos: (a.equipos || []).map(e => ({nombre: e.nombre, serie: e.serie, ini: e.ini, fin: e.fin, detalle: e.detalle})),
    fotos: (a.fotos || []).map(f => ({id: f.id, url: f.url, caption: f.caption})), recomendaciones: a.recomendaciones, materiales: a.materiales || '', firmante: a.firmante,
    idioma: a.idioma || 'es', actaAnterior: a.actaAnterior || ''});
  if (!form.equipos.length) form.equipos = [{nombre: '', serie: '', ini: '', fin: '', detalle: ''}];
  DB.clientes[a.cliente] = DB.clientes[a.cliente] || {}; DB.clientes[a.cliente][a.planta] = DB.clientes[a.cliente][a.planta] || {contactos: [], equipos: []};
  await S.meta.set('borrador', form); armarFormulario(); cur = 1; goTo(1);
}
async function enviarRevision(acta) {
  if (!confirm('Al enviarla a revisión ya no podrás modificarla. ¿Continuar?')) return;
  await S.guardar('cola', {appId: uid(), tipo: 'enviar', datos: {acta, referencia: actaVista && actaVista.referencia, cliente: actaVista && actaVista.cliente}, creado: Date.now(), intentos: 0});
  cargaOn('Enviando a revisión...');
  try { registrarSync(); await sincronizar(); } finally { cargaOff(); }
  irActas();
}

// ══════════════ AGREGAR DÍA A UN SERVICIO ══════════════
function marcarTab(id) { ['tabNueva', 'tabDia', 'tabActas'].forEach(t => $(t).classList.toggle('on', t === id)); }
// Datos que se repiten entre días; se guardan en el teléfono para poder prellenar sin señal
async function recordarServicio(d) {
  const r = (await S.meta.get('recientes')) || [];
  const base = {acta: d.numero || '', fecha: d.fecha, tecnico: d.tecnico, acompanante: d.acompanante, tipo: d.tipo, cliente: d.cliente, planta: d.planta,
    contacto: d.contacto, referencia: d.referencia, colacion: d.colacion, transporte: d.transporte, firmante: d.firmante, idioma: d.idioma,
    equipos: (d.equipos || []).map(e => ({nombre: e.nombre, serie: e.serie})), guardado: Date.now()};
  await S.meta.set('recientes', [base].concat(r).slice(0, 15));
}
async function irDia() {
  mostrar('sDia'); $('hdrSub').textContent = 'Agregar día'; marcarTab('tabDia');
  $('buscarDia').value = '';
  await pintarDia();
  if (enLinea() && !reportes.length) {
    $('listaDia').insertAdjacentHTML('beforeend', cargandoHTML('Cargando actas...'));
    try { const r = await S.llamar('misActas'); reportes = r.reportes || []; } catch (e) {}
    pintarDia();
  }
}
async function pintarDia() {
  const q = $('buscarDia').value.trim().toLowerCase(), l = $('listaDia'); l.innerHTML = '';
  const loc = (await S.meta.get('recientes')) || [];
  const vistos = new Set(loc.map(x => x.acta).filter(Boolean));
  const items = loc.map(x => ({local: x, acta: x.acta, cliente: x.cliente, planta: x.planta, referencia: x.referencia, fecha: x.fecha, tecnico: x.tecnico}))
    .concat(reportes.filter(r => r.mia && !vistos.has(r.acta)).slice(0, 80))
    .filter(r => !q || [r.acta, r.cliente, r.planta, r.referencia, r.tecnico].join(' ').toLowerCase().includes(q));
  if (!items.length) { l.innerHTML = '<div class="vacio">' + (enLinea() ? 'No hay actas tuyas para continuar.' : 'Sin señal: solo aparecen las actas hechas en este teléfono.') + '</div>'; return; }
  items.slice(0, 40).forEach(r => {
    const d = document.createElement('div'); d.className = 'item';
    d.innerHTML = '<div style="flex:1"><div class="t">' + (r.acta ? 'Acta ' + esc(r.acta) : 'Acta sin número aún') + '</div><div class="s">' + esc(r.cliente) + (r.planta ? ' — ' + esc(r.planta) : '') + ' · ' + esc(r.fecha) + '</div><div class="s">' + esc(r.referencia) + '</div></div>' +
      (r.local ? '<span class="badge b-gris">En este teléfono</span>' : '');
    d.addEventListener('click', () => elegirDia(r));
    l.appendChild(d);
  });
}
$('buscarDia').addEventListener('input', pintarDia);
async function elegirDia(r) {
  if (r.local) return nuevaDesde(r.local, r.acta);
  cargaOn('Cargando acta...');
  try { const x = await S.llamar('getActa', {acta: r.acta}); cargaOff(); nuevaDesde(x.data, r.acta); }
  catch (e) { cargaOff(); alert('No se pudo cargar el acta: ' + e.message); }
}
async function nuevaDesde(a, acta) {
  if (form && (form.referencia || form.cliente) && !confirm(form.modo === 'editar' ? 'Tienes una corrección abierta y se va a descartar. ¿Continuar?' : 'Tienes un acta a medio llenar y se va a reemplazar por la del nuevo día. ¿Continuar?')) return;
  const acomp = Array.isArray(a.acompanante) ? a.acompanante : String(a.acompanante || '').split(',').map(x => x.trim()).filter(Boolean);
  form = Object.assign(formVacio(), {tecnico: a.tecnico || DB.yo || '', acompanante: acomp, tipo: a.tipo || 'SERTEC', cliente: a.cliente || '', planta: a.planta || '',
    contacto: a.contacto || '', referencia: a.referencia || '', colacion: Number(a.colacion) || 0, transporte: a.transporte === undefined ? 1 : Number(a.transporte) || 0,
    firmante: a.firmante || '', idioma: a.idioma === 'en' ? 'en' : 'es', actaAnterior: acta || '',
    equipos: (a.equipos || []).map(e => ({nombre: e.nombre || '', serie: e.serie || '', ini: '', fin: '', detalle: ''}))});
  if (!form.equipos.length) form.equipos = [{nombre: '', serie: '', ini: '', fin: '', detalle: ''}];
  if (form.cliente) { DB.clientes[form.cliente] = DB.clientes[form.cliente] || {}; if (form.planta) DB.clientes[form.cliente][form.planta] = DB.clientes[form.cliente][form.planta] || {contactos: [], equipos: []}; }
  await S.meta.set('borrador', form); armarFormulario(); cur = 1; goTo(1);
}

// ══════════════ MODAL ══════════════
function modal(ico, tit, acta, sub, btns) {
  $('mIco').textContent = ico; $('mTit').textContent = tit; $('mActa').textContent = acta; $('mSub').innerHTML = sub;
  const c = $('mBtns'); c.innerHTML = '';
  btns.forEach(([cls, txt, fn]) => { const b = document.createElement('button'); b.className = 'btn ' + cls; b.textContent = txt; b.addEventListener('click', fn); c.appendChild(b); });
  $('modal').classList.add('open');
}
function cerrarModal() { $('modal').classList.remove('open'); }

initFirma('sigTec'); initFirma('sigCli');
iniciar();
