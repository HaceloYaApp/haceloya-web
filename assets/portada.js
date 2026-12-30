// El JavaScript de la portada.
//
// POR QUÉ ESTÁ EN UN ARCHIVO Y NO EN LÍNEA, QUE ES COMO ESTABA:
//
// El 21/08/2026 se puso una Content-Security-Policy en Cloudflare con
// `script-src 'self'`, sin `'unsafe-inline'`. Eso mató TODO el JavaScript de
// esta página —estaba en un <script> en línea y en 7 atributos `onclick=`— y
// no se vio hasta que alguien la abrió con un navegador de verdad el 22/08.
// Con `curl` la página se veía perfecta.
//
// Lo que estuvo roto un día entero:
//   · el menú del teléfono no abría (a 360px no quedaba NINGUNA navegación)
//   · las pestañas "Busco / Ofrezco un servicio" no cambiaban de panel
//   · y lo peor: el formulario de contacto perdía su `preventDefault`, así que
//     el navegador lo mandaba por GET a la propia URL. Los datos no le
//     llegaban a nadie Y quedaban escritos en la barra de direcciones, en el
//     historial y en los registros de Cloudflare y GitHub Pages.
//
// Con el código acá, `script-src 'self'` lo permite y la política sigue
// estricta. Si algún día hace falta volver a poner algo en línea, el precio es
// habilitar `'unsafe-inline'`, que es justo lo que esta política existe para
// evitar. No lo hagas: agregá el código acá.

(function () {
  'use strict';

  function toggleMobileMenu() {
    var nav = document.getElementById('mnav');
    if (!nav) return;
    var abierto = (nav.style.display === 'none' || !nav.style.display);
    nav.style.display = abierto ? 'flex' : 'none';
    // El estado anunciado tiene que seguir al estado real: si sólo se pone en
    // el HTML, queda mintiendo desde el primer toque. Hallazgo H-W1-20.
    document.querySelectorAll('.menu-toggle').forEach(function (b) {
      b.setAttribute('aria-expanded', abierto ? 'true' : 'false');
    });
  }

  // `showTab` se fue el 09/12/2026, con las pestañas de "Cómo funciona".
  //
  // Los dos lados —"Busco un servicio" y "Ofrezco un servicio"— se muestran
  // ahora al mismo tiempo, uno al lado del otro, así que no hay nada que
  // alternar: la página no tiene ni un estado que dependa de JavaScript. Es
  // una mejora de robustez de arriba: antes, si este archivo no cargaba —la
  // CSP ya rompió scripts de esta página dos veces, el 22/08 y el 19/09— el
  // panel de profesionales quedaba invisible, porque sólo se mostraba con la
  // clase `active` que ponía este código.

  // DE DÓNDE VINO EL QUE ENTRÓ A LA PORTADA (15/11/2026).
  //
  // Los mensajes de la campaña directa llevan DOS links: uno acá
  // (`haceloya.com/?ref=wpp-web`) y otro al router de tiendas
  // (`/ir/?ref=wpp-app`). Hasta hoy esta página IGNORABA el `?ref=`, así que
  // del primero de los dos no quedaba ningún rastro.
  //
  // Y los dos badges estaban fijos en `?ref=web-lanzamiento`: alguien que
  // llegaba desde un mail y después bajaba la app se contaba como "vino de la
  // web". El origen se perdía justo en el paso que importa.
  //
  // El endpoint es el mismo que usa `/ir/ir.js`, así que el dominio ya está en
  // el `connect-src` de la CSP. Si alguna vez se cambia de región o de
  // proyecto hay que tocar la política también, o esto deja de contar sin dar
  // ningún error visible.
  var AVISAR = 'https://southamerica-east1-haceloyaapp-88e3d.cloudfunctions.net/registrarVisita';

  function refDeLaUrl() {
    try {
      var r = new URLSearchParams(location.search).get('ref') || '';
      // Mismo recorte y misma limpieza que en `/ir/`: 40 caracteres, y sólo
      // letras, números, guión y guión bajo.
      return r.slice(0, 40).replace(/[^a-zA-Z0-9_-]/g, '');
    } catch (e) { return ''; }
  }

  // Igual que en `/ir/`: tres valores y nada más. El user-agent completo dice
  // versión de sistema, de navegador y a veces modelo, y eso ya identifica.
  function sistema() {
    var ua = navigator.userAgent || '';
    if (/iPad|iPhone|iPod/.test(ua)) return 'ios';
    if (/Android/.test(ua)) return 'android';
    return 'otro';
  }

  // ¿Este navegador es de la casa? La marca la pone el panel de
  // administración; acá sólo se lee. Si localStorage está bloqueado (incógnito)
  // devuelve false y la visita se cuenta, que es el comportamiento de siempre.
  function esDeLaCasa() {
    try { return localStorage.getItem('haceloya:de-la-casa') === '1'; } catch (e) { return false; }
  }

  function medirOrigen() {
    var ref = refDeLaUrl();

    // LA VISITA DIRECTA TAMBIÉN SE CUENTA (07/12/2026, pedido suyo: "cuántas
    // visitas va teniendo la página").
    //
    // Hasta hoy esto arrancaba con `if (!ref) return`, así que el que escribía
    // haceloya.com, llegaba de Google o abría el link de la bio de Instagram
    // NO SE CONTABA EN NINGÚN LADO. La página podía tener doscientas visitas
    // por día y el panel mostrar cero, sin que nada avisara.
    //
    // Va como `web-directo` y no sin ref: el backend manda al cajón "otros"
    // todo lo que no reconoce, y ahí ya cae cualquier `?ref=` mal escrito. Un
    // canal propio es lo que permite distinguir "entró por su cuenta" de "vino
    // con una etiqueta rota".
    var directo = !ref;
    if (directo) ref = 'web-directo';

    // 1. Se cuenta la llegada a la portada.
    //
    // sendBeacon y no fetch por lo mismo que en `/ir/`: sobrevive a que la
    // página se vaya. Acá la persona se queda leyendo, así que es menos
    // crítico, pero el que entra y toca descargar enseguida es justo el caso
    // en que fetch se cancelaría.
    // LAS VISITAS DE LA CASA NO SE CUENTAN (09/12/2026, pedido suyo).
    //
    // La marca la deja el panel de administración, que está en el MISMO origen
    // (haceloya.com/agenda/) y por eso comparte localStorage. Ver
    // agenda-app/src/utils/permisosDeAdmin.ts, que explica por qué va así y no
    // con una sesión acá.
    //
    // Se sale antes de contar pero DESPUÉS de resolver el ref, así que el
    // punto 2 —los badges— sigue funcionando igual: él tiene que poder probar
    // que el botón de descargar lleva a donde debe.
    if (esDeLaCasa()) {
      // Se dice en consola a propósito: si no se avisara, probar un QR propio
      // y ver que el número no se mueve parecería que la medición está rota.
      try { console.info('[haceloya] navegador de la casa: esta visita no se cuenta'); } catch (e) { /* sin consola */ }
    } else {
      try {
        // `de=portada` separa esto de los escaneos que caen en `/ir/`: los dos
        // llaman al mismo endpoint y hasta hoy quedaban mezclados en el mismo
        // total.
        var u = AVISAR + '?ref=' + encodeURIComponent(ref)
              + '&so=' + sistema() + '&de=portada';
        if (navigator.sendBeacon) { navigator.sendBeacon(u); }
        else { fetch(u, { method: 'POST', mode: 'no-cors', keepalive: true }); }
      } catch (e) { /* que falle la estadística no puede romper la página */ }
    }

    // 2. Los badges arrastran el MISMO ref, con `contado=1`.
    //
    // `contado=1` le dice a `/ir/` que no lo vuelva a anotar: esta persona ya
    // quedó registrada en el punto 1, y contarla dos veces convertiría "cuánta
    // gente entró" en un número inflado que nadie podría interpretar.
    //
    // El ref igual viaja a Apple (`ct=`) y a Play (`referrer=`), que es lo que
    // después dice cuántas INSTALACIONES trajo cada canal. Eso no se duplica:
    // lo cuenta la tienda, no nosotros.
    // Si entró por su cuenta, los badges quedan como estaban en el HTML
    // (`?ref=web-lanzamiento`): ésa es la pregunta siguiente —cuántos de los
    // que entran tocan descargar— y mezclarla con "entró directo" perdería las
    // dos.
    if (directo) return;
    // `[data-descarga]`: los botones de cada rol (22/12/2026) van a /ir/ igual
    // que los badges, así que arrastran el mismo ref.
    document.querySelectorAll('.store-badge-link, [data-descarga]').forEach(function (a) {
      a.href = '/ir/?ref=' + encodeURIComponent(ref) + '&contado=1';
    });
  }

  // QUÉ TOCAN ADENTRO DE LA PÁGINA (22/12/2026, pedido suyo: "medir los
  // clicks y a dónde redirige, así rastreamos lo que hace la gente").
  //
  // Cada botón o link medido lleva `data-clic` con el nombre de la pieza, que
  // tiene que estar en CANALES de functions/src/marketing.ts: si no, cae en
  // "otros". Va con `de=clic` para que el servidor NO lo sume a las visitas
  // (esta persona ya se contó al llegar). El "a dónde fue" es `so`: el botón
  // lleva a /ir/, que manda el iPhone a la App Store y el Android a Play.
  //
  // sendBeacon porque el toque casi siempre se va de la página enseguida.
  // `extra` es opcional y hoy lo usa el cierre del video: `{ seg, pct }`.
  // EL CLIC DEL ANUNCIO DE META (30/12/2026). Meta le pega `fbclid` al link
  // del anuncio; con eso arma el `fbc` que le dice "este es el clic de tal
  // anuncio". Se guarda en la sesión porque el que navega dentro del sitio y
  // vuelve a la portada ya no lo trae en la URL. El servidor se lo reenvía a
  // Meta sólo cuando lee o quiere descargar (functions/src/metaConversiones.ts).
  function fbcDeLaVisita() {
    try {
      var id = new URLSearchParams(location.search).get('fbclid') || '';
      id = id.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 500);
      if (id) {
        var fbc = 'fb.1.' + Date.now() + '.' + id;
        try { sessionStorage.setItem('haceloya:fbc', fbc); } catch (e) { /* sin sesión */ }
        return fbc;
      }
      return sessionStorage.getItem('haceloya:fbc') || '';
    } catch (e) { return ''; }
  }
  var FBC = fbcDeLaVisita();

  function avisarClic(pieza, extra) {
    if (!pieza || esDeLaCasa()) return;
    try {
      var u = AVISAR + '?ref=' + encodeURIComponent(pieza) + '&so=' + sistema() + '&de=clic';
      if (extra && extra.seg != null) u += '&seg=' + encodeURIComponent(extra.seg);
      if (extra && extra.pct != null) u += '&pct=' + encodeURIComponent(extra.pct);
      // Con qué anuncio llegó, en TODOS los toques (antes sólo en el tiempo):
      // sirve para saber qué anuncio trajo al que quiso descargar.
      u += '&vino=' + encodeURIComponent((extra && extra.vino) || refDeLaUrl() || 'web-directo');
      if (FBC) u += '&fbc=' + encodeURIComponent(FBC);
      if (navigator.sendBeacon) { navigator.sendBeacon(u); }
      else { fetch(u, { method: 'POST', mode: 'no-cors', keepalive: true }); }
    } catch (e) { /* que falle la estadística no puede frenar el toque */ }
  }
  function enchufarClics() {
    document.querySelectorAll('[data-clic]').forEach(function (a) {
      a.addEventListener('click', function () { avisarClic(a.getAttribute('data-clic')); });
    });
  }

  // EL VIDEO DE CADA ROL, EN UNA VENTANA (22/12/2026).
  //
  // El link es un <a> de verdad (href al .mp4): si este archivo no carga o el
  // navegador no sabe de <dialog>, el toque abre el video solo y no se pierde.
  // Al cerrar se pausa y se le saca el archivo: si no, sigue sonando detrás.
  function enchufarVideos() {
    var modal = document.getElementById('modalVideo');
    if (!modal || typeof modal.showModal !== 'function') return;
    var video = modal.querySelector('video');
    // Qué avisar si lo ve hasta el final: lo pone el link que lo abrió.
    var alTerminar = '';

    // CUÁNTO MIRÓ EL QUE NO LO TERMINÓ (22/12/2026, pedido suyo).
    //
    // Se anota el máximo que alcanzó y no `currentTime` al cerrar, por dos
    // motivos: si alguien vuelve para atrás a ver algo de nuevo, miró hasta
    // donde llegó; y `cerrar()` le saca el archivo al <video>, que pone
    // currentTime en cero antes de que podamos leerlo.
    var alCerrar = '';
    var masLejos = 0;
    var duracion = 0;
    var yaAvisado = false;
    video.addEventListener('timeupdate', function () {
      if (video.currentTime > masLejos) masLejos = video.currentTime;
      if (video.duration && isFinite(video.duration)) duracion = video.duration;
    });

    // UN SOLO aviso de tiempo por video abierto, salga por donde salga: el
    // botón, el clic afuera, Esc, o irse de la página con el video abierto.
    function avisarTiempo() {
      if (yaAvisado || !alCerrar || masLejos < 1) { return; }
      yaAvisado = true;
      avisarClic(alCerrar, {
        seg: Math.round(masLejos),
        pct: duracion ? Math.min(100, Math.round((masLejos / duracion) * 100)) : null,
      });
    }

    video.addEventListener('ended', function () {
      // El máximo se congela acá: `ended` no siempre deja currentTime en el
      // final exacto, y lo que interesa es que lo vio entero.
      if (video.duration && isFinite(video.duration)) {
        masLejos = video.duration; duracion = video.duration;
      }
      avisarClic(alTerminar); alTerminar = '';
    });

    function cerrar() {
      avisarTiempo();
      video.pause(); video.removeAttribute('src'); video.load();
      if (modal.open) modal.close();
    }
    document.querySelectorAll('[data-video]').forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        video.src = a.getAttribute('data-video');
        alTerminar = a.getAttribute('data-fin') || '';
        alCerrar = a.getAttribute('data-tiempo') || '';
        masLejos = 0; duracion = 0; yaAvisado = false;
        modal.showModal();
        var p = video.play(); if (p && p.catch) p.catch(function () { /* sin autoplay: queda el botón */ });
      });
    });
    modal.querySelector('.modal-cerrar').addEventListener('click', cerrar);
    // Tocar afuera del video cierra; Esc lo cierra el navegador y avisa con `close`.
    modal.addEventListener('click', function (e) { if (e.target === modal) cerrar(); });
    modal.addEventListener('close', function () {
      avisarTiempo();
      video.pause(); video.removeAttribute('src'); video.load();
    });
    // Irse de la página con el video abierto también cuenta: es el caso más
    // común del que lo deja por la mitad, y sin esto no se mediría nunca.
    window.addEventListener('pagehide', avisarTiempo);
  }

  // CUÁNTO SE QUEDAN EN LA PÁGINA (29/12/2026, pedido suyo: "por segundos,
  // un promedio y cuántas personas vieron cuántos segundos").
  //
  // Se cuenta sólo el tiempo A LA VISTA: si cambia de pestaña, minimiza o
  // bloquea el teléfono, el reloj se para. Si no, uno que deja la pestaña
  // abierta toda la tarde valdría horas y arruinaría el promedio.
  //
  // UN SOLO aviso por visita, la PRIMERA vez que la página se oculta. En el
  // celular `visibilitychange` es la única señal confiable de que se va
  // (`pagehide` muchas veces no llega, sobre todo en iPhone); el costo es que
  // si vuelve después, lo que mire de nuevo no se suma. Tocar un botón de la
  // tienda también la oculta, así que ese caso queda medido.
  //
  // Lleva `vino` (el ref con el que llegó) para cortarlo por anuncio.
  function medirTiempoEnPagina() {
    var vino = refDeLaUrl() || 'web-directo';
    var acumulado = 0;
    var desde = document.visibilityState === 'visible' ? Date.now() : null;
    var avisado = false;
    function avisar() {
      if (desde != null) { acumulado += Date.now() - desde; desde = null; }
      if (avisado) return;
      avisado = true;
      avisarClic('tiempo-portada', { seg: Math.round(acumulado / 1000), vino: vino });
    }
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') { avisar(); }
      else if (!avisado) { desde = Date.now(); }
    });
    window.addEventListener('pagehide', avisar);
  }

  function enchufar() {
    medirOrigen();
    medirTiempoEnPagina();
    enchufarVideos();
    enchufarClics();

    document.querySelectorAll('.menu-toggle').forEach(function (b) {
      b.addEventListener('click', toggleMobileMenu);
    });

    var form = document.getElementById('contactForm');
    if (!form) return;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var nombre = this.nombre.value.trim();
      var email = this.email.value.trim();
      var mensaje = this.mensaje.value.trim();
      var subject = 'Consulta desde haceloya.com — ' + nombre;
      var body = 'Nombre: ' + nombre + '\nEmail: ' + email + '\n\n' + mensaje;
      var mailtoUrl = 'mailto:haceloyaapp@gmail.com'
        + '?subject=' + encodeURIComponent(subject)
        + '&body=' + encodeURIComponent(body);
      window.location.href = mailtoUrl;
      // El mailto no avisa si falló: no hay evento, no hay error. Lo único que
      // se puede hacer es contar qué tendría que haber pasado.
      var aviso = document.getElementById('contactAviso');
      if (aviso) aviso.hidden = false;
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', enchufar);
  } else {
    enchufar();
  }
})();
