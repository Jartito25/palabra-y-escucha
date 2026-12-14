/* Palabra y Escucha — devocionario personal.
   La app (este archivo) es pública; los textos viven en un almacén PRIVADO de GitHub
   y se guardan también en el aparato para funcionar sin conexión. */
(function () {
'use strict';

var REPO_DATOS = 'palabra-y-escucha-datos', RAMA = 'main', API = localStorage.getItem('pye-api') || 'https://api.github.com';

/* ---------- Iconos ---------- */
var S = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
var IC = {
  atras: S + '<path d="M15 18l-6-6 6-6"/></svg>',
  lupa: S + '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
  menos: S + '<path d="M4 18l4-10 4 10M5.5 14h5M15 13h6"/></svg>',
  mas: S + '<path d="M3 18l4-10 4 10M4.5 14h5M14 13h7M17.5 9.5v7"/></svg>',
  luna: S + '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>',
  sol: S + '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  lapiz: S + '<path d="M4 20h4L19 9l-4-4L4 16v4z"/></svg>',
  ajustes: S + '<path d="M4 6h16M4 12h16M4 18h16"/></svg>',
  pdf: S + '<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4"/></svg>',
  foto: S + '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M21 17l-5-5-8 7"/></svg>',
  cruz: S + '<path d="M12 3v18M7 8h10"/></svg>',
  nube: S + '<path d="M7 18a5 5 0 1 1 1-9.9A6 6 0 0 1 19 10a4 4 0 0 1 0 8z"/></svg>',
  mas2: S + '<path d="M12 5v14M5 12h14"/></svg>'
};

/* ---------- Utilidades ---------- */
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
function $(sel) { return document.querySelector(sel); }
function slugify(s) { return norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'nota'; }
function utf8a64(t) { var b = new TextEncoder().encode(t), s = ''; for (var i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); }
function bytesDe64(s) { var b = atob(s.replace(/\n/g, '')), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; }
function blobA64(b) { return new Promise(function (ok) { var r = new FileReader(); r.onload = function () { ok(String(r.result).split(',')[1]); }; r.readAsDataURL(b); }); }
function tipoDe(path) { return /\.pdf$/i.test(path) ? 'application/pdf' : /\.png$/i.test(path) ? 'image/png' : 'image/jpeg'; }
var app = document.getElementById('app');
var ajustes = {};
try { ajustes = JSON.parse(localStorage.getItem('pye-ajustes') || '{}'); } catch (e) {}
function guardarAjustes() { localStorage.setItem('pye-ajustes', JSON.stringify(ajustes)); }
function aplicarAjustes() {
  document.documentElement.classList.toggle('noche', !!ajustes.noche);
  document.documentElement.style.setProperty('--letra', (ajustes.letra || 20) + 'px');
  var tc = document.querySelector('meta[name=theme-color]'); if (tc) tc.content = ajustes.noche ? '#231B15' : '#D9661F';
}

/* ---------- Almacén del aparato (IndexedDB) ----------
   archivos:   copia de lo que hay en GitHub  {path, sha, texto | blob | pendienteDescarga}
   pendientes: cambios hechos aquí que aún no han subido {path, texto | blob, fecha}
   varios:     sello, etc. */
var db;
function abrirDB() {
  return new Promise(function (ok, mal) {
    var r = indexedDB.open('palabra-y-escucha', 2);
    r.onupgradeneeded = function () {
      var d = r.result;
      ['archivos', 'pendientes'].forEach(function (n) { if (!d.objectStoreNames.contains(n)) d.createObjectStore(n, { keyPath: 'path' }); });
      if (!d.objectStoreNames.contains('varios')) d.createObjectStore('varios');
    };
    r.onsuccess = function () { db = r.result; ok(); };
    r.onerror = function () { mal(r.error); };
  });
}
function tx(store, modo, fn) {
  return new Promise(function (ok, mal) {
    var t = db.transaction(store, modo), s = t.objectStore(store), res = fn(s);
    t.oncomplete = function () { ok(res && res.result); }; t.onerror = function () { mal(t.error); };
  });
}
function todos(store) { return tx(store, 'readonly', function (s) { return s.getAll(); }); }
function poner(store, v) { return tx(store, 'readwrite', function (s) { return s.put(v); }); }
function quitar(store, k) { return tx(store, 'readwrite', function (s) { return s.delete(k); }); }
function leer(store, k) { return tx(store, 'readonly', function (s) { return s.get(k); }); }
function leerVario(k) { return tx('varios', 'readonly', function (s) { return s.get(k); }); }
function guardarVario(k, v) { return tx('varios', 'readwrite', function (s) { return s.put(v, k); }); }

/* ---------- Formato de cada texto (texto plano UTF-8) ----------
   Título: …
   Carpeta: 07
   Foto: a.jpg, b.jpg
   PDF: a.pdf
   Origen: …
   ---
   (texto) */
function leerNota(path, raw) {
  raw = String(raw || '').replace(/\r\n/g, '\n');
  var i = raw.indexOf('\n---\n'), hdr = i >= 0 ? raw.slice(0, i) : '', body = i >= 0 ? raw.slice(i + 5) : raw, h = {};
  hdr.split('\n').forEach(function (l) { var m = l.match(/^([^:]+):\s?(.*)$/); if (m) h[m[1].trim()] = m[2]; });
  var lista = function (v) { return (v || '').split(',').map(function (s) { return s.trim(); }).filter(function (s) { return s && s[0] !== '('; }); };
  return { id: path.replace(/^textos\//, '').replace(/\.txt$/, ''), path: path, t: h['Título'] || 'Sin título', f: (h['Carpeta'] || '07').slice(0, 2),
    img: lista(h['Foto']).map(function (f) { return 'img/' + f; }), pdf: lista(h['PDF']).map(function (f) { return 'pdf/' + f; }),
    o: h['Origen'] || '', tr: h['Transcripción'] || '', est: h['Estado'] || '', x: body.replace(/^\n+/, '').replace(/\s+$/, ''), cab: h };
}
function escribirNota(n) {
  var h = Object.assign({}, n.cab || {});
  h['Título'] = n.t; h['Carpeta'] = n.f + ' ' + nombreCarpeta(n.f); if (n.est) h['Estado'] = n.est;
  h['Foto'] = n.img.length ? n.img.map(function (p) { return p.replace(/^img\//, ''); }).join(', ') : '(sin foto)';
  if (n.pdf.length) h['PDF'] = n.pdf.map(function (p) { return p.replace(/^pdf\//, ''); }).join(', '); else delete h['PDF'];
  var orden = ['Título', 'Carpeta', 'Estado', 'Foto', 'PDF', 'Origen', 'Transcripción'], ks = orden.filter(function (k) { return k in h; })
    .concat(Object.keys(h).filter(function (k) { return orden.indexOf(k) < 0; }));
  return ks.map(function (k) { return k + ': ' + h[k]; }).join('\n') + '\n---\n\n' + n.x.replace(/\s+$/, '') + '\n';
}

/* ---------- Datos en memoria ---------- */
var meta = null, notas = [], porId = {}, archivos = {}, pendientes = {};
function cargarLocal() {
  return Promise.all([todos('archivos'), todos('pendientes')]).then(function (r) {
    archivos = {}; pendientes = {};
    r[0].forEach(function (a) { archivos[a.path] = a; });
    r[1].forEach(function (p) { pendientes[p.path] = p; });
    rehacer();
  });
}
function contenido(path) { return pendientes[path] || archivos[path]; }
function rehacer() {
  var c = contenido('carpetas.json');
  try { meta = c && c.texto ? JSON.parse(c.texto) : null; } catch (e) { meta = null; }
  var paths = {};
  Object.keys(archivos).concat(Object.keys(pendientes)).forEach(function (p) { if (/^textos\/.*\.txt$/.test(p)) paths[p] = 1; });
  notas = Object.keys(paths).map(function (p) { var a = contenido(p); return a && a.texto != null ? leerNota(p, a.texto) : null; }).filter(Boolean);
  notas.forEach(function (n) { n.pend = !!pendientes[n.path]; });
  notas.sort(function (a, b) { return norm(a.t).localeCompare(norm(b.t), 'es'); });
  porId = {}; notas.forEach(function (n) { porId[n.id] = n; });
}
function deCarpeta(f) { return notas.filter(function (n) { return n.f === f; }); }
function nombreCarpeta(f) { return meta && meta.carpetas[f] ? meta.carpetas[f].nombre : ''; }

/* Imágenes y PDF guardados en el aparato → direcciones que el navegador puede mostrar */
var urls = {};
function urlDe(path) {
  if (urls[path]) return Promise.resolve(urls[path]);
  var a = contenido(path);
  var listo = a && a.blob ? Promise.resolve(a.blob) : descargarArchivo(path);
  return listo.then(function (b) { if (!b) return ''; urls[path] = URL.createObjectURL(b); return urls[path]; }, function () { return ''; });
}
function ponerImagenes(raiz) {
  (raiz || app).querySelectorAll('img[data-src]').forEach(function (im) {
    urlDe(im.getAttribute('data-src')).then(function (u) { if (u) im.src = u; else im.style.visibility = 'hidden'; });
  });
}

/* ---------- GitHub ---------- */
function gh(ruta, opc) {
  opc = opc || {};
  var h = { 'Authorization': 'Bearer ' + ajustes.token, 'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  if (opc.body) h['Content-Type'] = 'application/json';
  return fetch(API + ruta, { method: opc.method || 'GET', headers: h, body: opc.body ? JSON.stringify(opc.body) : undefined, cache: 'no-store' })
    .then(function (r) {
      if (r.status === 204) return null;
      return r.json().then(function (j) { if (!r.ok) { var e = new Error(j.message || r.status); e.status = r.status; throw e; } return j; });
    });
}
function repo() { return '/repos/' + ajustes.usuario + '/' + REPO_DATOS; }
function descargarArchivo(path) {
  var a = archivos[path];
  if (!a || !a.sha || !ajustes.token || !navigator.onLine) return Promise.resolve(null);
  return gh(repo() + '/git/blobs/' + a.sha).then(function (j) {
    var bytes = bytesDe64(j.content), nuevo = { path: path, sha: a.sha };
    if (/\.(txt|json)$/.test(path)) nuevo.texto = new TextDecoder().decode(bytes); else nuevo.blob = new Blob([bytes], { type: tipoDe(path) });
    archivos[path] = nuevo; return poner('archivos', nuevo).then(function () { return nuevo.blob || null; });
  });
}

var sincronizando = false, ultimoError = '';
function estado(t) { var e = $('#estado'); if (e) e.textContent = t; }
function sincronizar() {
  if (sincronizando || !ajustes.token || !navigator.onLine) return Promise.resolve(false);
  sincronizando = true; ultimoError = ''; var cambio = false;
  // 1) Subir lo cambiado en este aparato
  var subir = Object.keys(pendientes).reduce(function (p, path) {
    return p.then(function () {
      var pe = pendientes[path], cont = pe.texto != null ? Promise.resolve(utf8a64(pe.texto)) : blobA64(pe.blob);
      return cont.then(function (c64) {
        var cuerpo = { message: 'Cambio desde ' + (navigator.userAgent.match(/iPad|iPhone|Android|Macintosh|Windows/) || ['un aparato'])[0], content: c64, branch: RAMA };
        if (archivos[path] && archivos[path].sha) cuerpo.sha = archivos[path].sha;
        var put = function () { return gh(repo() + '/contents/' + encodeURI(path), { method: 'PUT', body: cuerpo }); };
        return put().catch(function (e) {
          if (e.status !== 409 && e.status !== 422) throw e;
          // Otro aparato lo cambió antes: se queda el cambio más reciente (este)
          return gh(repo() + '/contents/' + encodeURI(path) + '?ref=' + RAMA).then(function (j) { cuerpo.sha = j.sha; return put(); }, function () { delete cuerpo.sha; return put(); });
        });
      }).then(function (j) {
        var nuevo = { path: path, sha: j.content.sha }; if (pe.texto != null) nuevo.texto = pe.texto; else nuevo.blob = pe.blob;
        archivos[path] = nuevo; delete pendientes[path];
        return poner('archivos', nuevo).then(function () { return quitar('pendientes', path); });
      });
    });
  }, Promise.resolve());
  // 2) Bajar lo que haya cambiado en GitHub
  return subir.then(function () { return gh(repo() + '/git/trees/' + RAMA + '?recursive=1'); }).then(function (arbol) {
    var remotos = {};
    arbol.tree.forEach(function (t) { if (t.type === 'blob') remotos[t.path] = t.sha; });
    var bajar = Object.keys(remotos).filter(function (p) {
      return !pendientes[p] && (!archivos[p] || archivos[p].sha !== remotos[p]) && /^(textos\/.*\.txt|carpetas\.json|img\/.*|pdf\/.*)$/.test(p);
    });
    var hechos = 0;
    var pasos = bajar.map(function (p) {
      return function () {
        if (/^pdf\//.test(p)) { archivos[p] = { path: p, sha: remotos[p] }; return poner('archivos', archivos[p]); } // los PDF se bajan al abrirlos
        archivos[p] = { path: p, sha: remotos[p] };
        return descargarArchivo(p).then(function () { hechos++; if (hechos % 10 === 0) estado('Descargando… ' + hechos + ' de ' + bajar.length); });
      };
    });
    var borrar = Object.keys(archivos).filter(function (p) { return !(p in remotos) && !pendientes[p]; });
    cambio = bajar.length > 0 || borrar.length > 0;
    // de 4 en 4 para ir más rápido
    var i = 0;
    function hilo() { if (i >= pasos.length) return Promise.resolve(); var f = pasos[i++]; return f().then(hilo); }
    return Promise.all([hilo(), hilo(), hilo(), hilo()]).then(function () {
      return Promise.all(borrar.map(function (p) { delete archivos[p]; if (urls[p]) { URL.revokeObjectURL(urls[p]); delete urls[p]; } return quitar('archivos', p); }));
    });
  }).then(function () {
    ajustes.ultimaSync = new Date().toISOString(); guardarAjustes();
    sincronizando = false; if (cambio) rehacer(); return cambio;
  }, function (e) {
    sincronizando = false; ultimoError = e.status === 401 ? 'La llave de GitHub no vale o ha caducado.' : 'No se pudo sincronizar (' + e.message + ').';
    console.error(e); return false;
  });
}
function sincronizarYRepintar() {
  var dentroDeEdicion = /^#\/(e|nueva|ajustes|conectar)/.test(location.hash);
  return sincronizar().then(function (c) { if (!meta || (c && !dentroDeEdicion) || /^#\/ajustes/.test(location.hash)) pintar(); });
}
window.addEventListener('online', sincronizarYRepintar);
document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') sincronizarYRepintar(); });
setInterval(function () { if (document.visibilityState === 'visible') sincronizarYRepintar(); }, 5 * 60 * 1000);

function guardarLocal(path, valor) {
  var p = Object.assign({ path: path, fecha: new Date().toISOString() }, valor);
  pendientes[path] = p; if (urls[path]) { URL.revokeObjectURL(urls[path]); delete urls[path]; }
  return poner('pendientes', p);
}

/* ---------- Navegación (Atrás siempre funciona) ---------- */
function prof() { return (history.state && history.state.d) || 0; }
function ir(hash) { history.pushState({ d: prof() + 1 }, '', hash); pintar(); window.scrollTo(0, 0); }
function reemplazar(hash) { history.replaceState({ d: prof() }, '', hash); pintar(); window.scrollTo(0, 0); }
function atras(padre) {
  if (prof() > 0) history.back();
  else { history.replaceState({ d: 0 }, '', padre || '#/'); pintar(); window.scrollTo(0, 0); }
}
window.addEventListener('popstate', function () { pintar(); });
document.addEventListener('click', function (e) {
  var a = e.target.closest('a[data-ir]'); if (a) { e.preventDefault(); ir(a.getAttribute('href')); return; }
  var b = e.target.closest('[data-atras]'); if (b) { e.preventDefault(); atras(b.getAttribute('data-atras')); }
});
function barra(titulo, padre, extra) {
  return '<div class="barra"><button class="atras" data-atras="' + esc(padre) + '" aria-label="Atrás">' + IC.atras + 'Atrás</button>' +
    '<span class="titulo">' + esc(titulo) + '</span>' + (extra || '') + '</div>';
}
function selloHTML() {
  return contenido('img/sello.jpg') ? '<img class="sello" data-src="img/sello.jpg" alt="Sello de la hermandad">' : '<div class="sello sello-vacio" aria-hidden="true">Sello</div>';
}

/* ---------- Pantallas ---------- */
function pintar() { pintar2(); ponerImagenes(); }
function pintar2() {
  var h = decodeURIComponent(location.hash.replace(/^#\/?/, '')), p = h.split('/');
  document.title = 'Palabra y Escucha';
  if (!ajustes.token && p[0] !== 'ajustes') return conectar();
  if (!meta) return esperando();
  if (!h && !entrado) return entrada();
  if (!h) return portada();
  if (p[0] === 'c') return carpeta(p[1]);
  if (p[0] === 'n') return nota(p.slice(1).join('/'));
  if (p[0] === 'e') return editar(p.slice(1).join('/'));
  if (p[0] === 'nueva') return editar(null, p[1]);
  if (p[0] === 'buscar') return buscar(p.slice(1).join('/'));
  if (p[0] === 'pendientes') return pantallaPendientes();
  if (p[0] === 'ajustes') return pantallaAjustes();
  portada();
}

/* Pantalla de entrada: la imagen grande (o el sello) y, al tocarla, la portada. Sale una vez cada vez que se abre la app. */
var entrado = false;
function entrada() {
  var src = contenido('img/entrada.jpg') ? 'img/entrada.jpg' : contenido('img/sello.jpg') ? 'img/sello.jpg' : '';
  if (!src) { entrado = true; return portada(); }
  app.innerHTML = '<button class="entrada" id="ent" aria-label="Entrar"><img data-src="' + src + '" alt="Sello de la hermandad">' +
    '<span class="ent-titulo">Palabra y Escucha</span><span class="ent-toca">Toca para entrar</span></button>';
  $('#ent').onclick = function () { entrado = true; pintar(); window.scrollTo(0, 0); };
}

function esperando() {
  app.innerHTML = '<div class="pagina"><header class="cabecera"><div class="marca">' + selloHTML() + '<div><h1>Palabra y Escucha</h1><p>Devocionario del sacerdote</p></div></div></header>' +
    '<div class="formulario"><p class="aviso" id="estado">' + (ultimoError ? esc(ultimoError) : 'Trayendo tus textos por primera vez… (solo pasa una vez en cada aparato)') + '</p>' +
    (ultimoError ? '<button class="boton-grande" id="rei">Volver a intentarlo</button><a class="boton-grande" href="#/ajustes" data-ir>Ajustes</a>' : '') + '</div></div>';
  var r = $('#rei'); if (r) r.onclick = function () { ultimoError = ''; esperando(); sincronizarYRepintar(); };
}

function conectar() {
  app.innerHTML = '<div class="pagina"><header class="cabecera"><div class="marca">' + selloHTML() + '<div><h1>Palabra y Escucha</h1><p>Devocionario del sacerdote</p></div></div></header>' +
    '<form class="formulario" id="fc"><p class="aviso">' + IC.nube + ' Es la primera vez que abres el devocionario en este aparato. Pega tu llave de GitHub para traer tus textos. Solo se hace una vez.</p>' +
    '<label>Llave de GitHub<input type="password" id="k" autocomplete="off" placeholder="github_pat_…"></label><p class="nota-ayuda" id="err"></p>' +
    '<button class="boton-grande boton-lleno" type="submit">Conectar</button></form></div>';
  $('#fc').onsubmit = function (e) {
    e.preventDefault(); var k = $('#k').value.trim(); if (!k) return;
    ajustes.token = k; $('#err').textContent = 'Comprobando…';
    gh('/user').then(function (u) {
      ajustes.usuario = u.login; return gh(repo());
    }).then(function () {
      guardarAjustes(); reemplazar('#/'); sincronizarYRepintar();
    }).catch(function (er) {
      delete ajustes.token;
      $('#err').textContent = er.status === 401 ? 'Esa llave no vale. Cópiala otra vez entera.' : er.status === 404 ? 'La llave no tiene permiso para el almacén «' + REPO_DATOS + '».' : 'No hay conexión. Prueba cuando tengas internet.';
    });
  };
}

function portada() {
  var html = '<div class="pagina"><header class="cabecera"><div class="marca">' + selloHTML() +
    '<div><h1>Palabra y Escucha</h1><p>Devocionario del sacerdote</p></div>' +
    '<a href="#/ajustes" data-ir class="boton-icono ajustes" aria-label="Ajustes">' + IC.ajustes + '</a></div>' +
    '<label class="buscador">' + IC.lupa + '<span class="oculto">Buscar</span><input id="q" type="search" placeholder="Buscar una oración o bendición…" autocomplete="off"></label></header>' +
    '<main class="contenido">';
  meta.grupos.forEach(function (g) {
    html += '<section class="grupo"><h2>' + esc(g.nombre) + '</h2><div class="rejilla">';
    g.carpetas.forEach(function (f, i) {
      var c = meta.carpetas[f], n = deCarpeta(f).length, ancha = (i === g.carpetas.length - 1 && g.carpetas.length % 2 === 1);
      html += '<a href="#/c/' + f + '" data-ir class="tarjeta' + (ancha ? ' ancha' : '') + '"><img data-src="' + esc(c.portada) + '" alt="">' +
        '<span class="pie"><span class="nombre">' + esc(c.nombre) + '</span><span class="cuenta">' + (n === 1 ? '1 texto' : n + ' textos') + '</span></span></a>';
    });
    html += '</div></section>';
  });
  html += '<a href="#/nueva" data-ir class="boton-grande">' + IC.mas2 + 'Añadir una oración nueva</a>';
  var np = notas.filter(aMedias).length, na = meta.carpetas['99'] ? deCarpeta('99').length : 0;
  if (np || na) html += '<p class="enlaces-pie">' + (np ? '<a href="#/pendientes" data-ir>Textos a medias o por revisar (' + np + ')</a>' : '') +
    (na ? '<a href="#/c/99" data-ir>Archivo (' + na + ')</a>' : '') + '</p>';
  html += '<div class="firma">' + selloHTML() + '<span>Palabra y Escucha</span></div></main></div>';
  app.innerHTML = html; ponerImagenes();
  var q = $('#q');
  q.addEventListener('input', function () { if (q.value.trim()) ir('#/buscar/' + encodeURIComponent(q.value)); });
}

function aMedias(n) { return /^(Borrador|Por revisar)/.test(n.est || '') && n.f !== '99'; }
function pantallaPendientes() {
  var l = notas.filter(aMedias);
  app.innerHTML = '<div class="pagina">' + barra('A medias o por revisar', '#/') +
    '<p class="nota-ayuda" style="margin:0 16px">Cuando hayas revisado uno, ábrelo, toca el lápiz y cambia «Estado» a «Terminada».</p>' +
    '<ul class="lista">' + (l.length ? l.map(function (n) { return fila(n, '', n.est); }).join('') : '<li class="vacio">No queda ninguno.</li>') + '</ul></div>';
  ponerImagenes();
}
function fila(n, q, sub) {
  var img = n.img[0] ? '<img data-src="' + esc(n.img[0]) + '" alt="">' : '<span class="sin-foto">' + IC.cruz + '</span>';
  var s = sub ? esc(sub) : q ? fragmento(n, q) : esc(nombreCarpeta(n.f));
  return '<li><a class="fila" href="#/n/' + encodeURIComponent(n.id) + '" data-ir>' + img + '<span class="txt"><span class="t">' + resaltar(n.t, q) + '</span><span class="s">' + s + '</span></span></a></li>';
}
function resaltar(t, q) {
  t = String(t || ''); if (!q) return esc(t);
  var i = norm(t).indexOf(norm(q)); if (i < 0) return esc(t);
  return esc(t.slice(0, i)) + '<mark>' + esc(t.slice(i, i + q.length)) + '</mark>' + esc(t.slice(i + q.length));
}
function fragmento(n, q) {
  var x = String(n.x || '').replace(/^[#~=] /gm, '').replace(/\s+/g, ' '), i = norm(x).indexOf(norm(q));
  if (i < 0) return esc(nombreCarpeta(n.f));
  var a = Math.max(0, i - 25);
  return (a ? '…' : '') + resaltar(x.slice(a, i + q.length + 40), q) + '…';
}

function carpeta(f) {
  if (!meta.carpetas[f]) return portada();
  var lista = deCarpeta(f);
  app.innerHTML = '<div class="pagina">' + barra(nombreCarpeta(f), '#/', '<a href="#/nueva/' + f + '" data-ir class="boton-icono" aria-label="Añadir aquí">' + IC.mas2 + '</a>') +
    '<label class="cambiar-portada"><img data-src="' + esc(meta.carpetas[f].portada) + '" alt=""><span>' + IC.foto + 'Cambiar la imagen de esta tarjeta</span>' +
    '<input class="oculto" type="file" id="cpf" accept="image/*"></label><p class="nota-ayuda" id="estado" style="margin:0 16px"></p>' +
    '<ul class="lista">' + (lista.length ? lista.map(function (n) { return fila(n); }).join('') : '<li class="vacio">Todavía no hay textos aquí.</li>') + '</ul></div>';
  ponerImagenes();
  // La imagen antigua no se borra: se guarda la nueva con otro nombre y la tarjeta pasa a usarla.
  $('#cpf').onchange = function () {
    var a = this.files[0]; if (!a) return;
    var p = 'img/portadas/' + f + '-' + Date.now().toString(36) + (/\.png$/i.test(a.name) ? '.png' : '.jpg');
    var m = JSON.parse(JSON.stringify(meta)); m.carpetas[f].portada = p;
    Promise.all([guardarLocal(p, { blob: a }), guardarLocal('carpetas.json', { texto: JSON.stringify(m, null, 1) + '\n' })]).then(function () {
      rehacer(); carpeta(f); estado('Imagen cambiada. Pasará sola a los demás aparatos.'); sincronizar();
    });
  };
}

function buscar(q) {
  app.innerHTML = '<div class="pagina"><div class="barra"><button class="atras" data-atras="#/" aria-label="Atrás">' + IC.atras + 'Atrás</button>' +
    '<label class="buscador" style="flex:1;height:44px">' + IC.lupa + '<span class="oculto">Buscar</span><input id="q" type="search" autocomplete="off" placeholder="Buscar…"></label></div><div id="res"></div></div>';
  var inp = $('#q'); inp.value = q; inp.focus();
  function hacer() {
    var v = inp.value.trim(), r = $('#res');
    if (!v) { r.innerHTML = '<p class="vacio">Escribe una palabra del título o del texto.</p>'; return; }
    var nq = norm(v);
    var res = notas.filter(function (n) { return norm(n.t).indexOf(nq) >= 0; })
      .concat(notas.filter(function (n) { return norm(n.t).indexOf(nq) < 0 && norm(n.x).indexOf(nq) >= 0; }));
    r.innerHTML = res.length ? '<ul class="lista">' + res.slice(0, 150).map(function (n) { return fila(n, v); }).join('') + '</ul>' :
      '<p class="vacio">No he encontrado nada con «' + esc(v) + '».</p>';
    ponerImagenes(r);
  }
  var tm; inp.addEventListener('input', function () {
    clearTimeout(tm); tm = setTimeout(function () { history.replaceState({ d: prof() }, '', '#/buscar/' + encodeURIComponent(inp.value)); hacer(); }, 200);
  });
  hacer();
}

/* ---------- Aspecto del texto de una ficha ----------
   Cada línea se reconoce sola: títulos cortos en color, latín en cursiva.
   Marcas que puede poner Paco al principio de una línea (con los botones del editor):
     «# »  esta línea es un título
     «~ »  esta línea es latín (cursiva)
     «= »  esta línea es normal (sin adivinar nada)
   Las notas de revisión van al final, tras una línea «────────────», y salen plegadas. */
var RX_LAT = /\b(et|in|nomine|patris|filii|spiritus|sancti|amen|tibi|tuis|tuo|tuum|qui|quae|ad|deus|dei|dominus|domine|domini|nostri|nostrum|christi|christus|iesu|ego|vos|est|sit|cum|per|sanctam|sanctum|gratia|accipe|pax|tecum|ecce|corpus|anima|mundo|hoc|omnipotens|omnipotentis|absolvo|peccatis|peccatorum|minister|debet|ut|atque|eius|suam|super|adest|fieri|potest|signum|crucis|fronte|facit|sufficit|aqua|formula|brevis|professio|fidei|vestis|alba|confirmandus|infirmi|manum|imponit|unctio|chrismate|sacerdos|nobis|nunc|semper|saecula|saeculorum|ora|pro|regina|mater|virgo|plena|benedicta|tua|tuam|sicut|erat|principio|oremus|quaesumus|omnes|deum|caeli|terrae)\b/gi;
var RX_ESP = /\b(el|la|los|las|de|del|que|y|en|por|con|para|una|un|se|su|sus|tu|tus|al|lo|es|señor|dios|nombre|padre|hijo|espíritu|santo|amén|i|els|les|amb|per|nostre|senyor|déu)\b/gi;
function esLatin(l) {
  if (/[ñ¿¡·]|ción\b/i.test(l)) return false;
  var a = (l.match(RX_LAT) || []).length, b = (l.match(RX_ESP) || []).length;
  return a >= 2 && a > b * 1.2;
}
function lineaCorta(l) { var t = (l || '').trim(); return !!t && t.length <= 60 && !/[.,;:…»"'!?]$/.test(t); }
function esTitulo(l, sig, ant) {
  var t = l.trim();
  if (lineaCorta(ant) && lineaCorta(sig)) return false; // en medio de letanías o versos
  if (sig && /^[a-zà-ÿ]/.test(sig.trim())) return false; // sigue la frase en la línea de abajo
  if (!t || t.length > 60 || /^(Amén|Amen|Aleluya)\.?$/i.test(t)) return false;
  if (/^(V\.|R\.|R\/|V\/|—|-|•|\[|\(|N\.,|P:|C\.)/.test(t)) return false;
  if (/[.,;:…»"']$/.test(t)) return false;
  return /^[A-ZÁÉÍÓÚÑÀÈÒ0-9¡¿]/.test(t);
}
function formatear(texto) {
  var partes = String(texto || '').split(/\n─{6,}\n?/), out = [];
  var lineas = partes[0].split('\n');
  lineas.forEach(function (l, i) {
    var t = l.trim(), m = /^([#~=]) ?/.exec(t), tipo;
    if (!t) { out.push('<div class="hueco"></div>'); return; }
    if (m) { t = t.slice(m[0].length); tipo = m[1] === '#' ? 'tit' : m[1] === '~' ? 'lat' : 'nor'; }
    else tipo = esTitulo(t, lineas[i + 1], lineas[i - 1]) ? 'tit' : esLatin(t) ? 'lat' : /^\[.*\]$/.test(t) ? 'falta' : 'nor';
    var h = esc(t).replace(/^(V\/?\.|R\/?\.)/, '<b class="vr">$1</b>');
    if (tipo === 'tit') out.push('<h3 class="sub">' + h + '</h3>');
    else if (tipo === 'lat') out.push('<p class="lat" lang="la">' + h + '</p>');
    else if (tipo === 'falta') out.push('<p class="falta">' + h + '</p>');
    else out.push('<p>' + h + '</p>');
  });
  var html = '<div class="texto2">' + out.join('') + '</div>', notas = partes.slice(1).join('\n').replace(/^\s*NOTAS DE REVISIÓN[^\n]*\n/, '').trim();
  if (notas) html += '<details class="notas"><summary>Notas de revisión</summary><div>' + esc(notas) + '</div></details>';
  return html;
}
/* Pone (o quita, si ya la tiene) una marca a las líneas donde está el cursor o la selección */
function marcarLineas(ta, marca) {
  var v = ta.value, a = ta.selectionStart, b = ta.selectionEnd;
  var ini = v.lastIndexOf('\n', a - 1) + 1, fin = v.indexOf('\n', b > a && v[b - 1] === '\n' ? b - 1 : b); if (fin < 0) fin = v.length;
  var lineas = v.slice(ini, fin).split('\n');
  var todas = lineas.every(function (l) { return !l.trim() || l.indexOf(marca + ' ') === 0; });
  var nuevo = lineas.map(function (l) {
    if (!l.trim()) return l;
    l = l.replace(/^[#~=] /, '');
    return todas ? l : marca + ' ' + l;
  }).join('\n');
  ta.value = v.slice(0, ini) + nuevo + v.slice(fin);
  ta.focus(); ta.setSelectionRange(ini, ini + nuevo.length);
}

function nota(id) {
  var n = porId[id];
  if (!n) { app.innerHTML = '<div class="pagina">' + barra('', '#/') + '<p class="vacio">No encuentro este texto.</p></div>'; return; }
  document.title = n.t + ' · Palabra y Escucha';
  var html = '<div class="pagina">' + barra('', '#/c/' + n.f,
    '<button class="boton-icono" id="menos" aria-label="Letra más pequeña">' + IC.menos + '</button>' +
    '<button class="boton-icono" id="mas" aria-label="Letra más grande">' + IC.mas + '</button>' +
    '<button class="boton-icono" id="noche" aria-label="Modo nocturno">' + (ajustes.noche ? IC.sol : IC.luna) + '</button>' +
    '<a class="boton-icono" href="#/e/' + encodeURIComponent(n.id) + '" data-ir aria-label="Editar el texto">' + IC.lapiz + '</a>');
  if (n.img[0]) html += '<img class="foto-nota" data-src="' + esc(n.img[0]) + '" alt="">';
  html += '<article class="nota"><span class="chip">' + esc(nombreCarpeta(n.f)) + '</span><h1>' + esc(n.t) + '</h1>' + (n.est && n.est !== 'Terminada' ? '<p class="aviso-estado">' + esc(n.est) + '</p>' : '') + formatear(n.x);
  if (n.img.length > 1) html += '<div class="fotos-extra">' + n.img.slice(1).map(function (p) { return '<img data-src="' + esc(p) + '" alt="">'; }).join('') + '</div>';
  if (n.pdf.length) html += '<div class="adjuntos"><h2>Adjuntos</h2>' + n.pdf.map(function (p, i) {
    return '<button class="adjunto" data-pdf="' + i + '">' + IC.pdf + '<span><span>' + (p === 'pdf/' + n.id + '.pdf' ? 'Nota original (PDF)' : esc(p.replace(/^pdf\//, ''))) + '</span><span class="s" id="pdfe' + i + '">Toca para abrir</span></span></button>';
  }).join('') + '</div>';
  html += '<p class="origen">' + (n.pend ? 'Cambio guardado en este aparato; se enviará a los demás cuando haya conexión. ' : '') + (n.o ? 'Origen: ' + esc(n.o) : '') + '</p>' +
    '<div class="firma">' + selloHTML() + '<span>Palabra y Escucha</span></div></article></div>';
  app.innerHTML = html; ponerImagenes();
  $('#menos').onclick = function () { ajustes.letra = Math.max(15, (ajustes.letra || 20) - 2); guardarAjustes(); aplicarAjustes(); };
  $('#mas').onclick = function () { ajustes.letra = Math.min(36, (ajustes.letra || 20) + 2); guardarAjustes(); aplicarAjustes(); };
  $('#noche').onclick = function () { ajustes.noche = !ajustes.noche; guardarAjustes(); aplicarAjustes(); this.innerHTML = ajustes.noche ? IC.sol : IC.luna; };
  app.querySelectorAll('[data-pdf]').forEach(function (b) {
    b.onclick = function () {
      var i = +b.getAttribute('data-pdf'), e = $('#pdfe' + i), w = window.open('', '_blank');
      e.textContent = 'Abriendo…';
      urlDe(n.pdf[i]).then(function (u) {
        if (u) { if (w) w.location = u; else location.href = u; e.textContent = 'Toca para abrir'; }
        else { if (w) w.close(); e.textContent = 'Hace falta conexión la primera vez que se abre.'; }
      });
    };
  });
}

function opcionesCarpeta(sel) {
  return Object.keys(meta.carpetas).map(function (f) {
    return '<option value="' + f + '"' + (f === sel ? ' selected' : '') + '>' + esc(meta.carpetas[f].nombre) + '</option>';
  }).join('');
}
function editar(id, carpetaInicial) {
  var n = id ? porId[id] : null;
  if (id && !n) return nota(id);
  var nuevosPdf = [];
  app.innerHTML = '<div class="pagina">' + barra(n ? 'Corregir texto' : 'Oración nueva', n ? '#/n/' + encodeURIComponent(n.id) : '#/') +
    '<form class="formulario" id="f">' +
    '<label>Título<input type="text" id="t" required value="' + esc(n ? n.t : '') + '"></label>' +
    '<label>Carpeta<select id="cf">' + opcionesCarpeta(n ? n.f : (carpetaInicial || '07')) + '</select></label>' +
    '<label>Estado<select id="es">' + (n && /^Archivada/.test(n.est || '') ? '<option value="" selected>Archivada</option>' : '') +
      ['Terminada', 'Por revisar', 'Borrador'].map(function (e) {
        var act = n ? (n.est || 'Terminada') : 'Terminada';
        return '<option value="' + e + '"' + (act.indexOf(e) === 0 ? ' selected' : '') + '>' + e + '</option>';
      }).join('') + '</select></label>' +
    '<div class="marcas"><span>Marcar las líneas elegidas como:</span><button type="button" class="boton-pequeno" data-marca="#">Título</button><button type="button" class="boton-pequeno" data-marca="~"><i>Latín</i></button><button type="button" class="boton-pequeno" data-marca="=">Normal</button></div>' +
    '<p class="nota-ayuda">Pon el dedo en una línea (o selecciona varias) y toca un botón. Si lo vuelves a tocar, se quita. Sin marca, la app adivina sola qué es título y qué es latín.</p>' +
    '<label>Texto<textarea id="x">' + esc(n ? n.x : '') + '</textarea></label>' +
    '<div id="fotos" class="fotos-editar"></div>' +
    '<div class="botones"><label class="boton-grande" id="ffl">' + IC.foto + '<span id="fft"></span><input class="oculto" type="file" id="ff" accept="image/*"></label>' +
    '<label class="boton-grande">' + IC.pdf + 'Añadir PDF<input class="oculto" type="file" id="fp" accept="application/pdf" multiple></label></div>' +
    '<p class="nota-ayuda" id="adj"></p>' +
    '<button type="submit" class="boton-grande boton-lleno">Guardar</button>' +
    '<p class="nota-ayuda">Se guarda en este aparato al momento y pasa solo al iPad, al móvil y al Mac en cuanto haya conexión.</p></form></div>';
  // Lista de fotos que tendrá el texto: las que ya tiene (ruta) y las nuevas (archivo). La primera es la principal.
  var fotos = (n ? n.img : []).map(function (p) { return { p: p }; });
  function pintarFotos() {
    var c = $('#fotos');
    c.innerHTML = fotos.map(function (f, i) {
      var src = f.p ? ' data-src="' + esc(f.p) + '"' : ' src="' + (f.u || (f.u = URL.createObjectURL(f.b))) + '"';
      return '<div class="foto-editar"><img' + src + ' alt=""><div class="acciones">' +
        (i === 0 ? '<span class="chip">Foto principal</span>' : '<button type="button" class="boton-pequeno" data-prin="' + i + '">Poner como principal</button>') +
        '<button type="button" class="boton-pequeno" data-quitar="' + i + '">Quitar</button></div></div>';
    }).join('');
    ponerImagenes(c);
    c.querySelectorAll('[data-prin]').forEach(function (b) { b.onclick = function () { fotos.unshift(fotos.splice(+b.getAttribute('data-prin'), 1)[0]); pintarFotos(); }; });
    c.querySelectorAll('[data-quitar]').forEach(function (b) { b.onclick = function () { fotos.splice(+b.getAttribute('data-quitar'), 1); pintarFotos(); }; });
    $('#fft').textContent = fotos.length ? 'Cambiar la foto' : 'Poner foto';
  }
  function pintarAdj() { var l = nuevosPdf.map(function (f) { return f.name; }); $('#adj').textContent = l.length ? 'Se añadirán: ' + l.join(', ') : ''; }
  pintarFotos();
  app.querySelectorAll('[data-marca]').forEach(function (b) { b.onmousedown = function (e) { e.preventDefault(); }; b.onclick = function () { marcarLineas($('#x'), b.getAttribute('data-marca')); }; });
  // Al elegir una foto nueva, sustituye a la principal (la antigua no se borra del almacén; solo deja de mostrarse).
  $('#ff').onchange = function () { var f = this.files[0]; if (f) { if (fotos.length) fotos[0] = { b: f }; else fotos.push({ b: f }); pintarFotos(); } this.value = ''; };
  $('#fp').onchange = function () { [].push.apply(nuevosPdf, this.files); pintarAdj(); this.value = ''; };
  $('#f').onsubmit = function (e) {
    e.preventDefault();
    var t = $('#t').value.trim() || 'Sin título', marca = Date.now().toString(36);
    var base = n ? n.id : slugify(t) + '-' + marca;
    var reg = n ? Object.assign({}, n) : { id: base, path: 'textos/' + base + '.txt', img: [], pdf: [], cab: {} };
    var es = $('#es').value; if (es && (reg.est || 'Terminada').indexOf(es) !== 0) reg.est = es;
    reg.t = t; reg.f = $('#cf').value; reg.x = $('#x').value; reg.img = reg.img.slice(); reg.pdf = reg.pdf.slice();
    var trabajos = [];
    reg.img = fotos.map(function (f, i) {
      if (f.p) return f.p;
      var p = 'img/' + base + '-' + marca + '-' + i + (/\.png$/i.test(f.b.name) ? '.png' : '.jpg');
      trabajos.push(guardarLocal(p, { blob: f.b })); return p;
    });
    nuevosPdf.forEach(function (f, i) { var p = 'pdf/' + base + '-' + marca + '-' + i + '.pdf'; reg.pdf.push(p); trabajos.push(guardarLocal(p, { blob: f })); });
    trabajos.push(guardarLocal(reg.path, { texto: escribirNota(reg) }));
    Promise.all(trabajos).then(function () {
      rehacer();
      if (n) atras('#/n/' + encodeURIComponent(base)); else reemplazar('#/n/' + encodeURIComponent(base));
      sincronizar();
    });
  };
}

function pantallaAjustes() {
  var np = Object.keys(pendientes).length;
  var sinc = !ajustes.token ? 'Sin conectar.' : ultimoError ? ultimoError :
    (np ? np + ' cambio(s) esperando conexión para enviarse. ' : 'Todo al día. ') + (ajustes.ultimaSync ? 'Última vez: ' + new Date(ajustes.ultimaSync).toLocaleString('es-ES') + '.' : '');
  app.innerHTML = '<div class="pagina">' + barra('Ajustes', '#/') + '<div class="formulario">' +
    '<button class="boton-grande" id="an">' + (ajustes.noche ? IC.sol + 'Modo de día' : IC.luna + 'Modo nocturno') + '</button>' +
    '<div class="botones"><button class="boton-grande" id="l1">' + IC.menos + 'Letra menor</button><button class="boton-grande" id="l2">' + IC.mas + 'Letra mayor</button></div>' +
    '<p class="nota-ayuda">Tamaño de letra: ' + (ajustes.letra || 20) + '.</p>' +
    '<label class="boton-grande">' + IC.foto + 'Poner la foto del sello<input class="oculto" type="file" id="sl" accept="image/*"></label>' +
    '<label class="boton-grande">' + IC.foto + 'Poner la imagen de entrada<input class="oculto" type="file" id="en" accept="image/*"></label>' +
    '<p class="nota-ayuda">La imagen de entrada es la que sale en grande al abrir la app. Si no pones ninguna, sale el sello.</p>' +
    '<h2 style="margin:10px 0 0;font-family:var(--serif)">Sincronización</h2><p class="aviso" id="estado">' + esc(sinc) + '</p>' +
    '<button class="boton-grande" id="sy">' + IC.nube + 'Sincronizar ahora</button>' +
    '<p class="nota-ayuda">' + notas.length + ' textos. Funciona sin conexión; los cambios se envían solos cuando vuelve internet.</p>' +
    (ajustes.token ? '<button class="boton-grande" id="out">Desconectar este aparato</button>' : '<a class="boton-grande boton-lleno" href="#/" data-ir>Conectar con GitHub</a>') +
    '</div></div>';
  $('#an').onclick = function () { ajustes.noche = !ajustes.noche; guardarAjustes(); aplicarAjustes(); pantallaAjustes(); };
  $('#l1').onclick = function () { ajustes.letra = Math.max(15, (ajustes.letra || 20) - 2); guardarAjustes(); aplicarAjustes(); pantallaAjustes(); };
  $('#l2').onclick = function () { ajustes.letra = Math.min(36, (ajustes.letra || 20) + 2); guardarAjustes(); aplicarAjustes(); pantallaAjustes(); };
  $('#sl').onchange = function () {
    var f = this.files[0]; if (!f) return;
    guardarLocal('img/sello.jpg', { blob: f }).then(function () { estado('Sello guardado. Pasará solo a los demás aparatos.'); sincronizar(); });
  };
  $('#en').onchange = function () {
    var f = this.files[0]; if (!f) return;
    guardarLocal('img/entrada.jpg', { blob: f }).then(function () { estado('Imagen de entrada guardada. Pasará sola a los demás aparatos.'); sincronizar(); });
  };
  $('#sy').onclick = function () { estado('Sincronizando…'); sincronizar().then(function () { pantallaAjustes(); }); };
  var o = $('#out'); if (o) o.onclick = function () {
    if (np && !confirm('Hay cambios sin enviar todavía. Si desconectas, se quedarán solo en este aparato. ¿Desconectar igualmente?')) return;
    delete ajustes.token; guardarAjustes(); pantallaAjustes();
  };
}

/* ---------- Arranque ---------- */
aplicarAjustes();
if (!history.state) history.replaceState({ d: 0 }, '', location.hash || '#/');
abrirDB().then(cargarLocal).then(function () {
  pintar(); sincronizarYRepintar();
}).catch(function (e) {
  app.innerHTML = '<p class="vacio">No se ha podido abrir el devocionario en este navegador.</p>'; console.error(e);
});
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');
})();
