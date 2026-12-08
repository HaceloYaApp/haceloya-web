import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection, deleteDoc, doc, getDoc, onSnapshot, setDoc,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import { mensajeDeError } from '../utils/erroresDeFirebase';
import {
  SPEECH_POR_OMISION, leerSpeech, type Capa, type Speech,
} from '../utils/speechDelRecorrido';
import './VisitasPanel.css';

// EL RECORRIDO A PIE, PUERTA POR PUERTA (07/12/2026).
//
// Las primeras 100 manzanas de la campaña: el cuadro de 10 × 10 centrado en
// Simbrón y Marcos Paz, repartido en tramos de ocho conversaciones cada uno: el tramo se
// cierra cuando junta las que se pidieron, camine dos cuadras o doce, porque
// una salida no termina un tramo y así todas valen lo mismo. Esta pantalla dice
// a dónde ir hoy, en qué orden, y deja anotar qué pasó en cada puerta.
//
// EL MAPA ES UN PLANO DIBUJADO, NO MOSAICOS. Los de OpenStreetMap devuelven
// 418 "Access blocked" cuando el pedido viene de un sitio web —es lo que tiene
// rota a "Dónde pasa algo"— así que acá el plano se dibuja: la rejilla girada
// 38°, que es como corren las calles de Devoto, las calles reales con su
// nombre en la posición medida, y los locales encima. Para caminar un barrio
// que ya se conoce alcanza de sobra, y además anda sin internet.
//
// LOS DATOS LOS SUBE UN SCRIPT. El recorrido se calcula en la computadora a
// partir del maestro de contactos, que el backend no ve nunca
// (scripts/subir-recorrido.mjs → recorrido/datos). Acá sólo se lee.
//
// LAS MARCAS VAN POR CLAVE ESTABLE, no por posición en la lista: el id del
// contacto en el maestro. Si fueran por posición, el día que el cuadro cambie
// de tamaño o entre un rubro nuevo, «visitado» pasaría a señalar otro local y
// eso no se nota mirando.
//
// Es la misma pantalla que la pestaña Visitas del celular.


type Punto = {
  k: string; n: string; r: string; d: string; t: string;
  c: Capa; dia: number; m: string; la: number; lo: number; u: number; v: number;
};
// `u` y `v` son los DOS EJES del plano girado 38°, no "horizontal" y
// "vertical": `u` corre a lo largo de las calles que van en un sentido y `v`
// en el otro. Escrito como 'h' acá, la comparación de abajo nunca daba cierto
// y los nueve nombres de arriba salían sin rotar, encimados unos sobre otros.
type Calle = { eje: 'v' | 'u'; pos: number; nombre: string; n: number };
type Datos = { cuadra: number; lado: number; puntos: Punto[]; calles: Calle[] };
type Estado = 'visitado' | 'interesado' | 'noatendieron' | 'cerrado' | 'noexiste';
type Marca = { estado: Estado; cuando: string };

const COLOR: Record<Capa, string> = {
  c: '#D4A017', o: '#1565C0', p: '#E8590C', d: '#7B3FA0', g: '#9AA0A6',
};
const RADIO: Record<Capa, number> = { c: 10, o: 6, p: 8, d: 7, g: 4 };
// EN QUÉ ORDEN SE PINTAN. El que tiene el número más alto va primero, o sea
// abajo: así un comercio gris nunca tapa un curso, y el local al que hay que
// entrar queda siempre encima del que sólo lleva calcomanía. Sin esto los
// puntos salen en el orden del archivo y dos locales de la misma cuadra —a
// doce metros, que en el plano es la mitad de un punto— se esconden uno al
// otro: el primero de la caminata puede quedar debajo del segundo.
const ORDEN: Record<Capa, number> = { c: 0, o: 1, p: 2, d: 3, g: 4 };
const CAPA: Record<Capa, string> = {
  c: 'curso', o: 'servicio', p: 'proveedor', d: 'demanda', g: 'comercio',
};


// Cuántas paradas se muestran de una. La lista completa de un día llega a 21 y
// no se camina leyendo veintiuna: se camina la que sigue. Es una COLA, no un
// recorte: al marcar una sale y entra la siguiente, porque la ruta se rearma
// con lo que falta. Son 10 y no otro número porque es el tope de paradas que
// Google Maps acepta en una URL, así que lo que se ve es exactamente lo que
// abre el botón del mapa.
const VENTANA = 10;

const ESTADOS: Array<[Estado, string]> = [
  ['visitado', 'Visitado'],
  ['interesado', 'Interesado'],
  ['noatendieron', 'No atendieron'],
  ['cerrado', 'Cerró para siempre'],
  ['noexiste', 'No existe más'],
];
const TIT = Object.fromEntries(ESTADOS) as Record<Estado, string>;

// EL BUZÓN DE LO QUE FALTA SUBIR.
//
// En la calle hay cuadras sin señal, y ahí es donde se marca. El SDK de
// Firestore está con caché EN MEMORIA —`getFirestore()` a secas— así que una
// escritura pendiente no sobrevive a recargar la pestaña: se marcaba, se veía
// marcado, y si el teléfono mataba la pestaña antes de recuperar señal esa
// marca no existió nunca, sin ningún aviso.
//
// Prender la persistencia de Firestore lo arreglaría en una línea, pero aplica
// a TODA la app: el panel también lee denuncias, reclamos y datos de KYC, y
// todo eso quedaría escrito en el disco del navegador y no se borra solo al
// cerrar sesión. En una computadora compartida eso es peor que el problema.
//
// Así que el buzón es sólo para las marcas: un estado y una fecha por local,
// nada sensible. Se guarda primero acá —se ve al instante— y se sube cuando se
// puede. Lo que no subió queda y se reintenta al abrir y cada vez que vuelve
// la conexión.
const BUZON = 'visitas-buzon';

/** Una marca sin confirmar. `estado: null` es un borrado pendiente. */
type Pendiente = { estado: Estado | null; cuando: string };

function leerBuzon(): Record<string, Pendiente> {
  try {
    const d = JSON.parse(localStorage.getItem(BUZON) || '{}');
    return d && typeof d === 'object' ? d as Record<string, Pendiente> : {};
  } catch { return {}; }
}

function guardarBuzon(b: Record<string, Pendiente>) {
  try { localStorage.setItem(BUZON, JSON.stringify(b)); } catch { /* modo privado */ }
}

const VB_W = 620;
const VB_H = 600;

/* ---- el orden de caminata: vecino más cercano y después 2-opt -------------
   Vecino más cercano solo deja cruces; 2-opt los deshace y en un día de
   quince paradas tarda milisegundos.                                        */
const dista = (a: Punto, b: Punto) => Math.hypot(a.u - b.u, a.v - b.v);

function ordenar(ps: Punto[]): Punto[] {
  if (ps.length < 3) return ps.slice();
  const resto = ps.slice();
  let act = resto.reduce((a, b) => (a.u + a.v <= b.u + b.v ? a : b));
  const ruta = [act];
  resto.splice(resto.indexOf(act), 1);
  while (resto.length) {
    let k = 0;
    for (let i = 1; i < resto.length; i++) {
      if (dista(act, resto[i]) < dista(act, resto[k])) k = i;
    }
    act = resto.splice(k, 1)[0];
    ruta.push(act);
  }
  let mejoro = true;
  let vueltas = 0;
  while (mejoro && vueltas++ < 60) {
    mejoro = false;
    for (let i = 0; i < ruta.length - 2; i++) {
      for (let j = i + 2; j < ruta.length - 1; j++) {
        if (dista(ruta[i], ruta[j]) + dista(ruta[i + 1], ruta[j + 1])
          < dista(ruta[i], ruta[i + 1]) + dista(ruta[j], ruta[j + 1]) - 0.01) {
          ruta.splice(i + 1, j - i, ...ruta.slice(i + 1, j + 1).reverse());
          mejoro = true;
        }
      }
    }
  }
  return ruta;
}

const largo = (r: Punto[]) => r.reduce((m, p, i) => (i ? m + dista(r[i - 1], p) : 0), 0);

export default function VisitasPanel() {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [marcasServidor, setMarcasServidor] = useState<Record<string, Marca>>({});
  const [buzon, setBuzon] = useState<Record<string, Pendiente>>(leerBuzon);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [sinDatos, setSinDatos] = useState(false);
  // `verTodo` se fue el 07/12: EL CUADRANTE ENTERO ES LA UNIDAD. Yo lo tenía
  // al revés —partía las 100 manzanas en tramos y había que elegir uno— cuando
  // el cuadrante de 10 × 10 ES el trabajo. Una salida no lo termina: son 306
  // conversaciones. Por eso lo que se muestra es una COLA de diez, que se
  // rellena sola a medida que se marca.
  // El comercio gris arranca APAGADO: son 644 locales donde no hay nada que
  // ofrecer, sólo dejar una calcomanía, y tapaban el plano entero.
  const [verGrises, setVerGrises] = useState(false);
  const [verCola, setVerCola] = useState(false);
  const [solapa, setSolapa] = useState<'pendientes' | Estado>('pendientes');
  const [elegido, setElegido] = useState<string | null>(null);
  // El discurso abierto, con el local que lo abrió: el título dice a quién se
  // lo vas a decir, que es la diferencia entre leer un texto y ensayarlo.
  const [verDiscurso, setVerDiscurso] = useState<Punto | null>(null);
  // Los discursos editados en la pestaña «Discursos». Si todavía no se guardó
  // ninguno —o si no se pudieron leer— quedan los del código: en la calle, un
  // gancho vacío es peor que uno viejo.
  const [speech, setSpeech] = useState<Speech>(SPEECH_POR_OMISION);
  // LA VENTANA DEL PLANO. Es el viewBox del SVG, no una transformación CSS:
  // así el zoom no pixela nada —las calles y los puntos se vuelven a dibujar
  // al tamaño nuevo— y los nombres de calle siguen legibles a cualquier
  // acercamiento, que es justo para lo que se acerca.
  const [vista, setVista] = useState({ x: 0, y: 0, w: VB_W, h: VB_H });
  const [grande, setGrande] = useState(false);
  const cajaRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  // El arrastre: desde dónde se empezó y cuánto se movió. Lo segundo es lo que
  // distingue "arrastré el plano" de "toqué un local": sin eso, soltar el dedo
  // encima de un punto después de mover el mapa abriría su ficha.
  const arrastre = useRef<
    { x: number; y: number; vx: number; vy: number; movido: number; capturado: boolean }
    | null>(null);
  const ultimoMovido = useRef(0);
  // Para que vaciar el buzón no dependa de que los puntos ya estén cargados.
  const puntosRef = useRef<Punto[]>([]);

  // La foto del recorrido: se lee una vez, no cambia hasta que se vuelva a subir.
  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const snap = await getDoc(doc(db, 'recorrido/datos'));
        if (!vivo) return;
        if (!snap.exists()) { setSinDatos(true); return; }
        const crudo = snap.data()?.json;
        if (typeof crudo !== 'string') { setSinDatos(true); return; }
        const d = JSON.parse(crudo) as Datos;
        setDatos(d);
      } catch (e) {
        if (vivo) setError(mensajeDeError(e, 'No pude leer el recorrido.'));
      } finally {
        if (vivo) setCargando(false);
      }
    })();
    return () => { vivo = false; };
  }, []);

  useEffect(() => {
    let vivo = true;
    getDoc(doc(db, 'recorridoSpeech/actual'))
      .then((d) => { if (vivo) setSpeech(leerSpeech(d.data()?.json)); })
      .catch(() => { /* se queda con los del código */ });
    return () => { vivo = false; };
  }, []);

  // Escape cierra el discurso. En pantalla completa Escape además sale de
  // ella, así que el orden importa: si el discurso está abierto se cierra sólo
  // el discurso y la pantalla completa queda como estaba.
  useEffect(() => {
    if (!verDiscurso) return undefined;
    const f = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); setVerDiscurso(null); }
    };
    window.addEventListener('keydown', f, true);
    return () => window.removeEventListener('keydown', f, true);
  }, [verDiscurso]);

  // Salir de pantalla completa con Escape no dispara ningún click nuestro, así
  // que el botón se quedaría diciendo "Volver" para siempre.
  useEffect(() => {
    const f = () => setGrande(document.fullscreenElement === cajaRef.current);
    document.addEventListener('fullscreenchange', f);
    return () => document.removeEventListener('fullscreenchange', f);
  }, []);

  // Las marcas, en vivo: lo que se marca en la calle desde el teléfono aparece
  // acá sin recargar, y al revés.
  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'recorridoVisitas'),
      (snap) => {
        const m: Record<string, Marca> = {};
        snap.forEach((f) => {
          const v = f.data() as Marca;
          if (v?.estado) m[f.id] = { estado: v.estado, cuando: v.cuando };
        });
        setMarcasServidor(m);
      },
      (e) => setError(mensajeDeError(e, 'No pude leer las visitas marcadas.')),
    );
    return unsub;
  }, []);

  // `?? []` crearía un array nuevo en cada render y con él se rearmaría la
  // ruta entera: memorizado, se rearma sólo cuando cambia el recorrido.
  // LO QUE VE LA PANTALLA es el servidor con el buzón pisándolo: lo que
  // marcaste hace un segundo manda sobre lo que el servidor todavía no sabe.
  const marcas = useMemo(() => {
    const m: Record<string, Marca> = { ...marcasServidor };
    for (const [k, pend] of Object.entries(buzon)) {
      if (pend.estado) m[k] = { estado: pend.estado, cuando: pend.cuando };
      else delete m[k];
    }
    return m;
  }, [marcasServidor, buzon]);

  const puntos = useMemo(() => datos?.puntos ?? [], [datos]);
  puntosRef.current = puntos;

  const visitable = useCallback(
    (p: Punto) => p.c !== 'g' || verGrises,
    [verGrises],
  );

  const base = useMemo(
    () => puntos.filter(visitable),
    [puntos, visitable],
  );

  // La ruta se arma SÓLO con lo que falta: un local ya marcado no se vuelve a
  // caminar, y dejarlo adentro alargaba el recorrido por gusto.
  const ruta = useMemo(
    () => ordenar(base.filter((p) => !marcas[p.k])),
    [base, marcas],
  );
  const proximo = ruta[0] ?? null;

  /**
   * Sube una marca del buzón. Si sale bien la saca; si no, la deja.
   *
   * Sólo la saca si lo que hay en el buzón sigue siendo LO MISMO que se subió:
   * entre que arrancó la subida y volvió, la persona pudo marcar otra cosa en
   * ese mismo local, y borrar ciegamente perdería lo último.
   */
  const subir = useCallback(async (clave: string, pend: Pendiente, p?: Punto) => {
    try {
      const ref = doc(db, 'recorridoVisitas', clave);
      if (!pend.estado) await deleteDoc(ref);
      else {
        await setDoc(ref, {
          estado: pend.estado,
          cuando: pend.cuando,
          ...(p ? { nombre: p.n.slice(0, 120), dia: p.dia } : {}),
          quien: auth.currentUser?.uid ?? '',
        });
      }
      setBuzon((b) => {
        if (b[clave]?.cuando !== pend.cuando) return b;
        const n = { ...b };
        delete n[clave];
        guardarBuzon(n);
        return n;
      });
      return true;
    } catch {
      // Sin señal no es un error que mostrar: queda en el buzón y se reintenta.
      return false;
    }
  }, []);

  /**
   * Marca, y lo hace YA.
   *
   * No se espera la confirmación del servidor para pintar ni para volver a
   * habilitar el botón: sin señal esa promesa no se resuelve ni falla, se
   * queda esperando, y los cinco botones de ese local quedaban apagados hasta
   * que volviera la conexión.
   */
  const marcar = useCallback((p: Punto, estado: Estado) => {
    const quita = marcas[p.k]?.estado === estado;
    const pend: Pendiente = { estado: quita ? null : estado, cuando: new Date().toISOString() };
    setBuzon((b) => {
      const n = { ...b, [p.k]: pend };
      guardarBuzon(n);
      return n;
    });
    void subir(p.k, pend, p);
  }, [marcas, subir]);

  // VACIAR EL BUZÓN: al abrir, y cada vez que vuelve la conexión. Lo segundo
  // es el caso de la calle —se marca en una cuadra sin señal y se sigue
  // caminando— y sin esto habría que recargar la página para que suba.
  const vaciarBuzon = useCallback(() => {
    const b = leerBuzon();
    for (const [clave, pend] of Object.entries(b)) {
      void subir(clave, pend, puntosRef.current.find((p) => p.k === clave));
    }
  }, [subir]);

  useEffect(() => {
    vaciarBuzon();
    window.addEventListener('online', vaciarBuzon);
    return () => window.removeEventListener('online', vaciarBuzon);
  }, [vaciarBuzon]);


  const abrirMaps = () => {
    const ps = ruta.slice(0, VENTANA);
    if (!ps.length) return;
    window.open(
      `https://www.google.com/maps/dir/${ps.map((p) => `${p.la},${p.lo}`).join('/')}/data=!4m2!4b1!4e2`,
      '_blank',
      'noopener',
    );
  };

  // Acercar o alejar alrededor de un punto de la pantalla (el cursor, o el
  // centro si no hay). `factor` < 1 acerca.
  const acercar = useCallback((factor: number, cx?: number, cy?: number) => {
    setVista((v) => {
      // El tope de acercamiento es 1/12 del cuadro: más que eso es mirar una
      // manzana y media y perder toda referencia de dónde se está.
      const w = Math.min(VB_W, Math.max(VB_W / 12, v.w * factor));
      const h = w * (VB_H / VB_W);
      const px = cx === undefined ? 0.5 : cx;
      const py = cy === undefined ? 0.5 : cy;
      return {
        w,
        h,
        x: v.x + (v.w - w) * px,
        y: v.y + (v.h - h) * py,
      };
    });
  }, []);

  const resetVista = useCallback(() => setVista({ x: 0, y: 0, w: VB_W, h: VB_H }), []);

  // LA RUEDA VA A MANO Y NO CON `onWheel` DE REACT.
  //
  // React registra `wheel` como PASIVO, y en un listener pasivo
  // `preventDefault()` no hace nada. Resultado: la rueda hacía zoom Y además
  // scrolleaba la página. Para arriba no se notaba —la página ya estaba arriba
  // de todo— pero para abajo el plano se alejaba mientras la página se iba.
  //
  // Registrado a mano con `{ passive: false }` sí se puede frenar.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return undefined;
    const rueda = (e: WheelEvent) => {
      e.preventDefault();
      const r = svg.getBoundingClientRect();
      acercar(e.deltaY > 0 ? 1.18 : 1 / 1.18,
        (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
    };
    svg.addEventListener('wheel', rueda, { passive: false });
    return () => svg.removeEventListener('wheel', rueda);
    // `datos` está acá porque el <svg> no existe hasta que el recorrido
    // cargó: sin eso el efecto corría una vez contra un ref vacío y la rueda
    // quedaba sin dueño para siempre.
  }, [acercar, datos]);

  // PANTALLA COMPLETA DE VERDAD, no un div grande: en el teléfono es la
  // diferencia entre ver el plano y verlo con la barra del navegador encima.
  const pantallaCompleta = useCallback(() => {
    const caja = cajaRef.current;
    if (!caja) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void caja.requestFullscreen?.().catch(() => { /* el navegador puede negarlo */ });
  }, []);

  if (cargando) return <p className="admin-loading">Cargando el recorrido…</p>;

  if (sinDatos) {
    return (
      <p className="admin-warn">
        Todavía no se subió ningún recorrido. Se calcula en la computadora
        (<code>recorrido.py</code> y <code>panel.py</code>) y se sube con{' '}
        <code>node scripts/subir-recorrido.mjs</code>.
      </p>
    );
  }
  if (!datos) return <p className="admin-error">{error || 'No pude leer el recorrido.'}</p>;

  /* ---- el plano ---------------------------------------------------------- */
  const mitad = (datos.lado * datos.cuadra) / 2;
  const izq = 40; const der = 112; const arr = 46; const aba = 34;
  const k = Math.min((VB_W - izq - der) / (mitad * 2), (VB_H - arr - aba) / (mitad * 2));
  const X = (u: number) => izq + (u + mitad) * k;
  const Y = (v: number) => VB_H - aba - (v + mitad) * k;

  const enLaCola = ruta.slice(0, VENTANA);
  const enElPlano = puntos
    .filter(visitable)
    .sort((a, b) => ORDEN[b.c] - ORDEN[a.c]);
  const sel = elegido ? puntos.find((p) => p.k === elegido) ?? null : null;

  const conEstado = (e: Estado) => puntos.filter((p) => marcas[p.k]?.estado === e);
  const hechos = base.filter((p) => marcas[p.k]).length;
  const km = (largo(ruta) / 1000).toFixed(2);
  const enLista = verCola ? ruta : ruta.slice(0, VENTANA);
  const sobran = ruta.length - VENTANA;

  const botonesDeEstado = (p: Punto) => (
    <div className="vis-acciones">
      <button
        type="button"
        className="vis-boton vis-boton-speech"
        onClick={() => setVerDiscurso(p)}
      >
        Qué decir
      </button>
      {ESTADOS.map(([e, t]) => (
        <button
          key={e}
          type="button"
          className="vis-boton"
          aria-pressed={marcas[p.k]?.estado === e}
          onClick={() => marcar(p, e)}
        >
          {t}
        </button>
      ))}
    </div>
  );

  const ficha = (p: Punto, n: number | null, esProximo: boolean) => (
    <li key={p.k} className={esProximo ? 'vis-proximo' : undefined}>
      <div className="vis-fila">
        <span className="vis-orden" style={{ background: COLOR[p.c] }}>
          {n == null ? '·' : n}
        </span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="vis-nom">{esProximo ? '▶ ' : ''}{p.n}</div>
          <div className="vis-meta">
            <b>Speech {speech.porCapa[p.c].letra}</b> · {p.r}
            {p.d ? ` · ${p.d}` : ''}{p.m ? ` · manzana ${p.m}` : ''}
          </div>
          <div className="vis-meta">
            {p.t ? <><a href={`tel:${p.t}`}>{p.t}</a>{' · '}</> : null}
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${p.la},${p.lo}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              mapa
            </a>
          </div>
          {botonesDeEstado(p)}
        </div>
      </div>
    </li>
  );

  return (
    <>
      <div className="vis-barra">
        <span className="admin-sub">
          <b>{ruta.length}</b> para hablar en este cuadrante, de {base.length}.
          Se muestran las <b>{Math.min(VENTANA, ruta.length)}</b> que siguen: marcás una y entra otra.
        </span>
        <button
          type="button"
          className="vis-boton"
          aria-pressed={verGrises}
          onClick={() => { setVerGrises(!verGrises); setElegido(null); }}
        >
          Mostrar comercio
        </button>
        <button type="button" className="vis-boton" onClick={abrirMaps}>
          Google Maps
        </button>
        {/* QUE SE VEA LO QUE FALTA SUBIR. Sin esto, marcar sin señal se ve
            idéntico a marcar con señal, y la única forma de enterarse de que
            algo no llegó sería que no estuviera — o sea, nunca. */}
        {Object.keys(buzon).length ? (
          <span className="admin-warn">
            {Object.keys(buzon).length} sin subir · se reintenta solo
          </span>
        ) : null}
      </div>

      {error ? <p className="admin-error">{error}</p> : null}

      <div className="vis-cuerpo">
        <section className="admin-card">
          <h2>El cuadrante — Simbrón y Marcos Paz, 10 × 10 manzanas</h2>
          {/* LAS REFERENCIAS, ARRIBA DEL PLANO Y COMO TEXTO CORRIDO. En una
              fila de seis columnas cada una quedaba angosta y partida en dos
              renglones; así fluyen una al lado de la otra y bajan solas
              cuando no entran. Arriba y no abajo porque se leen ANTES de
              mirar el plano: son la clave de los colores. */}
          <p className="vis-leyenda">
            <span><i className="vis-punto" style={{ background: COLOR.c }} />Cursos y academias</span>
            <span><i className="vis-punto" style={{ background: COLOR.o }} />Servicios · Actividades · Turnos</span>
            <span><i className="vis-punto" style={{ background: COLOR.p }} />Proveedores</span>
            <span><i className="vis-punto" style={{ background: COLOR.d }} />Demanda (inmobiliarias, arquitectos)</span>
            <span><i className="vis-punto" style={{ background: COLOR.g }} />Comercio (calcomanía)</span>
            <span><i className="vis-punto" style={{ background: 'transparent', border: '2px solid #1E7E45' }} />El próximo</span>
          </p>
          <div className={`vis-plano${grande ? ' vis-plano-grande' : ''}`} ref={cajaRef}>
            <div className="vis-zoom">
              <button type="button" className="vis-boton" onClick={() => acercar(1 / 1.4)} aria-label="Acercar">+</button>
              <button type="button" className="vis-boton" onClick={() => acercar(1.4)} aria-label="Alejar">−</button>
              <button type="button" className="vis-boton" onClick={resetVista}>Todo</button>
              <button type="button" className="vis-boton" onClick={pantallaCompleta}>
                {grande ? 'Volver' : 'Pantalla completa'}
              </button>
            </div>
            <svg
              ref={svgRef}
              viewBox={`${vista.x} ${vista.y} ${vista.w} ${vista.h}`}
              role="img"
              aria-label="Plano del recorrido"
              style={{ touchAction: 'none', cursor: arrastre.current ? 'grabbing' : 'grab' }}
              onClick={() => { if (ultimoMovido.current < 6) setElegido(null); }}
              onPointerDown={(e) => {
                // SIN CAPTURAR TODAVÍA. Capturar acá le roba el click al punto:
                // con el puntero capturado por el <svg>, el `pointerup` ya no
                // ocurre sobre el círculo, y el navegador dispara el click en
                // el ancestro común —el <svg>— en vez de en el punto. Resultado:
                // tocabas un local y no se abría su ficha.
                //
                // Se captura recién cuando el dedo se movió de verdad (abajo),
                // que es cuando hace falta: para que el arrastre siga andando
                // si el puntero se va del plano.
                arrastre.current = {
                  x: e.clientX, y: e.clientY, vx: vista.x, vy: vista.y,
                  movido: 0, capturado: false,
                };
              }}
              onPointerMove={(e) => {
                const a = arrastre.current;
                if (!a) return;
                const r = e.currentTarget.getBoundingClientRect();
                const dx = e.clientX - a.x;
                const dy = e.clientY - a.y;
                a.movido = Math.max(a.movido, Math.abs(dx) + Math.abs(dy));
                if (!a.capturado && a.movido > 6) {
                  a.capturado = true;
                  try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ya no está */ }
                }
                setVista((v) => ({
                  ...v,
                  x: a.vx - (dx / r.width) * v.w,
                  y: a.vy - (dy / r.height) * v.h,
                }));
              }}
              onPointerUp={(e) => {
                const a = arrastre.current;
                ultimoMovido.current = a?.movido ?? 0;
                if (a?.capturado) {
                  try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ya se soltó */ }
                }
                arrastre.current = null;
              }}
              onPointerCancel={() => { arrastre.current = null; }}
            >
              {datos.calles
                .filter((c) => c.pos >= -mitad - 30 && c.pos <= mitad + 30)
                .map((c, i) => {
                  const a = c.eje === 'v'
                    ? [X(-mitad), Y(c.pos), X(mitad), Y(c.pos)]
                    : [X(c.pos), Y(-mitad), X(c.pos), Y(mitad)];
                  const tx = c.eje === 'v' ? X(mitad) + 5 : X(c.pos);
                  const ty = c.eje === 'v' ? Y(c.pos) + 3 : Y(mitad) - 8;
                  return (
                    <g key={`${c.eje}-${c.pos}-${i}`}>
                      <line className="vis-calle" x1={a[0]} y1={a[1]} x2={a[2]} y2={a[3]} />
                      <text
                        className="vis-nombre-calle"
                        x={tx}
                        y={ty}
                        transform={c.eje === 'v' ? undefined : `rotate(-90 ${tx} ${ty})`}
                      >
                        {c.nombre}
                      </text>
                    </g>
                  );
                })}

              {Array.from({ length: datos.lado + 1 }, (_, i) => -mitad + i * datos.cuadra)
                .map((p) => (
                  <g key={`rej-${p}`}>
                    <line className="vis-rejilla" x1={X(p)} y1={Y(-mitad)} x2={X(p)} y2={Y(mitad)} />
                    <line className="vis-rejilla" x1={X(-mitad)} y1={Y(p)} x2={X(mitad)} y2={Y(p)} />
                  </g>
                ))}

              {/* LA LÍNEA ES LA DE LA COLA, no la de las 306. Dibujar el
                  recorrido entero del cuadrante llena el plano de hilos que
                  se cruzan y no se puede seguir ninguno; lo que se camina
                  ahora son las diez que siguen. */}
              {enLaCola.length > 1 ? (
                <path
                  className="vis-ruta"
                  d={`M ${enLaCola.map((p) => `${X(p.u)} ${Y(p.v)}`).join(' L ')}`}
                />
              ) : null}

              {enElPlano.map((p) => (
                <circle
                  key={p.k}
                  className={`vis-pin${marcas[p.k] ? ' vis-pin-marcado' : ''}`}
                  cx={X(p.u)}
                  cy={Y(p.v)}
                  r={RADIO[p.c]}
                  fill={COLOR[p.c]}
                  onClick={(e) => {
                    // Sin esto el click sube al <svg>, que cierra la ficha:
                    // abrirla y cerrarla en el mismo toque.
                    e.stopPropagation();
                    if (ultimoMovido.current < 6) setElegido(p.k);
                  }}
                />
              ))}

              {/* Los números, DESPUÉS de todos los círculos, y sólo los de la
                  cola: el 1 al 10 es lo que hay que caminar. */}
              {enLaCola.map((p, i) => (RADIO[p.c] >= 6 ? (
                <text key={`n-${p.k}`} className="vis-num"
                  x={X(p.u)} y={Y(p.v) + 3} textAnchor="middle">
                  {i + 1}
                </text>
              ) : null))}

              {proximo ? (
                <circle
                  className="vis-anillo"
                  cx={X(proximo.u)}
                  cy={Y(proximo.v)}
                  r={RADIO[proximo.c] + 5}
                />
              ) : null}
            </svg>

            {sel ? (
              <div
                className="vis-globo"
                style={{
                  // Relativo a LA VENTANA, no al cuadro entero: con el plano
                  // acercado, dividir por el ancho total dejaba la ficha lejos
                  // del punto que se tocó.
                  left: `${Math.min(86, Math.max(14, ((X(sel.u) - vista.x) / vista.w) * 100))}%`,
                  top: `${((Y(sel.v) - vista.y) / vista.h) * 100}%`,
                  transform: 'translate(-50%, calc(-100% - 14px))',
                }}
              >
                <button
                  type="button"
                  className="vis-globo-x"
                  onClick={() => setElegido(null)}
                  aria-label="Cerrar"
                >
                  ✕
                </button>
                <b className="vis-globo-tit">{sel.n}</b>
                <div className="vis-meta">
                  {sel.r} · {CAPA[sel.c]}{sel.m ? ` · manzana ${sel.m}` : ''}
                </div>
                {sel.d ? <div className="vis-meta">{sel.d}</div> : null}
                <p className="vis-gancho">
                  <b>Speech {speech.porCapa[sel.c].letra}</b> — «{speech.porCapa[sel.c].gancho}»
                  {' '}
                  <button
                    type="button"
                    className="vis-boton vis-boton-speech"
                    onClick={() => setVerDiscurso(sel)}
                  >
                    Ver el discurso
                  </button>
                </p>
                {sel.t ? <div><a href={`tel:${sel.t}`}>{sel.t}</a></div> : null}
                {marcas[sel.k] ? (
                  <div className="vis-meta"><b>{TIT[marcas[sel.k].estado]}</b></div>
                ) : null}
                {botonesDeEstado(sel)}
                <div style={{ marginTop: 5 }}>
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${sel.la},${sel.lo}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    ver en Google Maps
                  </a>
                </div>
              </div>
            ) : null}

            {/* EL DISCURSO, EN UN CUADRO SOBRE TODO LO DEMÁS.
                Va adentro del plano a propósito, aunque se abra desde la lista:
                en pantalla completa el navegador sólo dibuja lo que está dentro
                del elemento que la pidió, así que un modal colgado de la raíz
                no se vería justo cuando más falta hace —parado en la puerta con
                el plano a pantalla entera—. Es `position: fixed`, así que tapa
                la ventana igual esté donde esté en el documento. */}
            {verDiscurso ? (
              <div
                className="vis-modal-fondo"
                role="dialog"
                aria-modal="true"
                aria-label={`Qué decir en ${verDiscurso.n}`}
                onClick={() => setVerDiscurso(null)}
              >
                <div className="vis-modal" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className="vis-globo-x"
                    onClick={() => setVerDiscurso(null)}
                    aria-label="Cerrar"
                  >
                    ✕
                  </button>
                  <p className="vis-modal-quien">
                    <span
                      className="vis-punto"
                      style={{ background: COLOR[verDiscurso.c] }}
                    />
                    {verDiscurso.n} · {verDiscurso.r}
                  </p>
                  <h3 className="vis-modal-tit">
                    Speech {speech.porCapa[verDiscurso.c].letra} ·{' '}
                    {speech.porCapa[verDiscurso.c].titulo}
                  </h3>

                  <h4 className="vis-modal-paso">1 · La entrada</h4>
                  <p className="vis-modal-texto">{speech.entrada}</p>

                  <h4 className="vis-modal-paso">2 · Lo que cambia según el local</h4>
                  <p className="vis-modal-texto">{speech.porCapa[verDiscurso.c].texto}</p>

                  <h4 className="vis-modal-paso">3 · El cierre</h4>
                  <p className="vis-modal-texto">{speech.cierre}</p>

                  <details className="vis-modal-obj">
                    <summary>Si te ponen un pero</summary>
                    <p className="vis-modal-texto">{speech.objeciones}</p>
                  </details>

                  <p className="admin-sub" style={{ marginTop: 12 }}>
                    Menos de 40 segundos. Si a los 40 no hay interés, dejás la
                    calcomanía y seguís: volver otro día no cuesta nada.
                  </p>
                </div>
              </div>
            ) : null}
          </div>

          <p className="admin-sub" style={{ marginTop: 8 }}>
            Girado 38°, que es como corren las calles de Devoto: cada celda es una
            manzana. El número adentro del punto es el orden de caminata y el anillo
            verde marca el próximo. Tocá cualquier punto para ver la ficha.
          </p>
        </section>

        <section className="admin-card">
          <div className="vis-solapas">
            <button
              type="button"
              className="vis-boton"
              aria-pressed={solapa === 'pendientes'}
              onClick={() => setSolapa('pendientes')}
            >
              Pendientes ({ruta.length})
            </button>
            {ESTADOS.map(([e, t]) => (
              <button
                key={e}
                type="button"
                className="vis-boton"
                aria-pressed={solapa === e}
                onClick={() => setSolapa(e)}
              >
                {t} ({conEstado(e).length})
              </button>
            ))}
          </div>

          {solapa !== 'pendientes' ? (
            conEstado(solapa).length ? (
              <ul className="vis-lista">
                {conEstado(solapa)
                  .sort((a, b) => String(marcas[b.k]?.cuando || '')
                    .localeCompare(String(marcas[a.k]?.cuando || '')))
                  .map((p) => ficha(p, null, false))}
              </ul>
            ) : (
              <p className="admin-sub">Todavía no marcaste ninguno como «{TIT[solapa]}».</p>
            )
          ) : (
            <>
              <div className="vis-cifras">
                <span className="vis-cifra"><b>{ruta.length}</b><span>pendientes</span></span>
                <span className="vis-cifra"><b>{hechos}</b><span>marcados</span></span>
                <span className="vis-cifra"><b>{km} km</b><span>a pie</span></span>
              </div>
              <div className="vis-barra-progreso">
                <i style={{ width: `${base.length ? (hechos / base.length) * 100 : 0}%` }} />
              </div>
              {ruta.length ? (
                <>
                  <ul className="vis-lista">
                    {enLista.map((p, i) => ficha(p, i + 1, i === 0))}
                  </ul>
                  {sobran > 0 ? (
                    <p className="admin-sub" style={{ marginTop: 9 }}>
                      {verCola ? null : (
                        <>Quedan <b>{sobran}</b> más en este día; entran solas a medida que marcás.{' '}</>
                      )}
                      <button
                        type="button"
                        className="vis-boton"
                        aria-pressed={verCola}
                        onClick={() => setVerCola(!verCola)}
                      >
                        {verCola ? `Mostrar sólo las ${VENTANA} que siguen` : `Ver las ${ruta.length}`}
                      </button>
                    </p>
                  ) : null}
                </>
              ) : (
                <p className="admin-sub">No queda nada pendiente acá. 🎉</p>
              )}
            </>
          )}
        </section>
      </div>
    </>
  );
}
