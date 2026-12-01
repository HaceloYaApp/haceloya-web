import { useCallback, useEffect, useRef, useState } from 'react';
import {
  comoSeLee, fechaIso, ventanaDeLaFecha, ventanaDeLosUltimos, ventanaDelRango,
  type Ventana,
} from '../utils/diaOperativo';
import { httpsCallable } from 'firebase/functions';
import { functions } from '../firebase';
import './LedgerPage.css';
import type { PermisosDeAdmin } from '../utils/permisosDeAdmin';
import DetalleDeOperacion from './DetalleDeOperacion';
import { mensajeDeError } from '../utils/erroresDeFirebase';

// ESTA PÁGINA LLAMABA A UN CALLABLE QUE SE BORRÓ.
//
// Usaba `listLedgerEntries`, que aceptaba cuatro de las once secciones que
// escribe el ledger y para "marketplace" ni siquiera leía el ledger: leía
// `marketplaceSales` y sacaba el precio de otro campo. Se dio de baja el
// 19/08/2026 junto con la vista vieja del panel de la app, que era su otro
// llamador. Hallazgo H-T12-10.
//
// Ahora usa `listarRegistro`, que es el que usa el panel de la app: conoce las
// once secciones, devuelve la comisión y distingue "no cobramos" de "no lo
// sabemos". Con eso, además, esta pantalla puede mostrar las siete secciones
// que antes no podía pedir.
type Bucket =
  | 'todos' | 'servicio' | 'servicio_mujer' | 'actividad' | 'turno'
  | 'curso' | 'oficio' | 'marketplace' | 'oferta_laboral'
  | 'oferta_laboral:postulado' | 'oferta_laboral:preseleccionado' | 'oferta_laboral:aceptado'
  | 'usuario_nuevo' | 'baja_usuario' | 'reclamo';

const TABS: Array<{ key: Bucket; label: string }> = [
  { key: 'todos', label: 'Todos' },
  { key: 'servicio', label: 'Servicios' },
  { key: 'servicio_mujer', label: 'Solo mujeres' },
  { key: 'actividad', label: 'Actividades' },
  { key: 'turno', label: 'Turnos' },
  { key: 'curso', label: 'Cursos' },
  { key: 'oficio', label: 'Oficios' },
  { key: 'marketplace', label: 'Marketplace' },
  { key: 'oferta_laboral', label: 'Oferta laboral' },
  // Las tres etapas de una búsqueda, que estaban sólo en el teléfono: son las
  // que dicen cuánta gente se postula y cuánta llega a ser tomada.
  { key: 'oferta_laboral:postulado', label: 'Postulantes' },
  { key: 'oferta_laboral:preseleccionado', label: 'Preseleccionados' },
  { key: 'oferta_laboral:aceptado', label: 'Aceptados' },
  { key: 'usuario_nuevo', label: 'Nuevos usuarios' },
  { key: 'baja_usuario', label: 'Bajas' },
  { key: 'reclamo', label: 'Reclamos' },
];

// LO QUE DEVUELVE `listarRegistro`, ENTERO.
//
// Antes esta pantalla se quedaba con cuatro campos de los doce que llegan: no
// mostraba la comisión, ni si estaba cobrada, ni quiénes son las dos partes, ni
// ninguno de los totales. Mirar el mismo registro desde la compu y desde el
// teléfono daba dos fotos distintas de la misma plata. Decisión del 19/08/2026.
type LedgerItem = {
  id: string;
  /**
   * LAS TRES CLAVES QUE EL DETALLE NECESITA (24/11/2026).
   *
   * `listarRegistro` las devuelve desde siempre y esta pantalla las tiraba: el
   * mapeo se quedaba con diez campos de los trece. Como `DetalleDeOperacion`
   * recibe esta misma fila, abría `verOperacion` con refPath y uid VACÍOS, así
   * que el callable contestaba `{operacion: null, ofrece: null, busca: null}` y
   * el detalle mostraba dos veces "Este asiento no guarda quién fue esta parte"
   * y nada más. No era un problema de los asientos: era que la pregunta iba sin
   * datos. Se ve en la bitácora de auditoría: cada `ver_datos_de_contacto` de
   * la web quedó anotado con `sobreUid` vacío y "sin operación".
   *
   * Con esto, abrir una fila trae el email, el teléfono y el domicilio de las
   * dos partes, que es para lo que la pantalla existe — y, en "Nuevos
   * usuarios", los datos de quien se registró.
   */
  refPath: string | null;
  ofreceUid: string | null;
  buscaUid: string | null;
  detalle: string;
  precio: number;
  comision: number;
  comisionPagada: boolean;
  /**
   * Los asientos anteriores al 12/08/2026 no guardaban la comisión. Sin esta
   * bandera se veían como "Free", que significa lo contrario: que la operación
   * no generó comisión. Es la diferencia entre "no cobramos" y "no lo sabemos",
   * y en un panel de plata no se pueden confundir.
   */
  comisionConocida: boolean;
  ofreceNombre: string;
  buscaNombre: string;
  resultado: string | null;
  createdAtMillis: number | null;
};

type Totales = {
  cobrado: number; cobradoOps: number;
  adeudado: number; adeudadoOps: number;
  volumen: number; operaciones: number;
  ticketPromedio: number;
  canceladas: number; cerradas: number; tasaCancelacion: number;
};

/** Los mismos tres estados que filtra el panel de la app. */
type Filtro = 'todos' | 'pagados' | 'impagos' | 'free';
// UN DÍA, O UN RANGO DE DÍAS (pedido suyo, 16/09/2026).
//
// Los mismos atajos que la app, en el mismo orden: el panel de la web y el del
// celular tienen que poder hacer lo mismo. Las ventanas van de las 2:00 a las
// 2:00 —el día operativo— y no de medianoche a medianoche: ver diaOperativo.ts.
const ATAJOS: Array<{ key: string; label: string; ventana: () => Ventana }> = [
  { key: 'todo', label: 'Todo', ventana: () => null },
  { key: 'hoy', label: 'Hoy', ventana: () => ventanaDeLosUltimos(1) },
  {
    key: 'ayer',
    label: 'Ayer',
    ventana: () => {
      const hoy = ventanaDeLosUltimos(1);
      return { desde: hoy.desde - 86_400_000, hasta: hoy.desde };
    },
  },
  { key: '7', label: '7 días', ventana: () => ventanaDeLosUltimos(7) },
  { key: '30', label: '30 días', ventana: () => ventanaDeLosUltimos(30) },
];

const FILTROS: Array<{ key: Filtro; label: string }> = [
  { key: 'todos', label: 'Todos' },
  { key: 'pagados', label: 'Cobrados' },
  { key: 'impagos', label: 'Impagos' },
  { key: 'free', label: 'Sin comisión' },
];

const ETIQUETA_RESULTADO: Record<string, string> = {
  finalizado: 'Finalizado', concretado: 'Concretado', cancelado: 'Cancelado',
  postulado: 'Postulado', preseleccionado: 'Preseleccionado', aceptado: 'Aceptado',
  alta: 'Alta', baja: 'Baja', abierto: 'Sin resolver', resuelto: 'Resuelto',
};

const plata = (n: number) => `$${Number(n || 0).toLocaleString('es-AR', { maximumFractionDigits: 2 })}`;

export default function LedgerPage(
  { permisos, solapaInicial }: { permisos: PermisosDeAdmin; solapaInicial?: string | null },
) {
  // SÓLO LAS SECCIONES QUE PUEDE PEDIR (09/09/2026).
  //
  // Quien tiene el permiso de mujer a mujer y no el del registro entero ve una
  // sola sección, que es la suya: es la misma línea que traza el backend
  // (exigirAdminDeSeccion). Con las quince a la vista, catorce le devolvían
  // "Tu acceso no incluye el resto del registro" — un error donde tendría que
  // haber una pantalla que no ofrece lo que no es suyo.
  const soloMujer = permisos.mujer && !permisos.resumen;
  const tabs = soloMujer ? TABS.filter((t) => t.key === 'servicio_mujer') : TABS;
  const [bucket, setBucket] = useState<Bucket>(soloMujer ? 'servicio_mujer' : 'servicio');
  // LA SOLAPA QUE PIDIÓ LA NOVEDAD (auditoría del 01/12/2026).
  //
  // Novedades manda la sección de la operación tocada (`ledger.bucket`), y acá
  // no se estaba recibiendo: la novedad abría el Resumen en 'servicio' y la
  // operación quedaba en otra solapa, o sea que tocarla no llevaba "a donde
  // es". En el panel del teléfono ya funcionaba —allá cada sección es una
  // pestaña de primer nivel, así que la traducción la hace gruposDelPanel.ts—,
  // y esta es justo la diferencia que la regla de "la web igual que el panel
  // del cel" no deja dejar pasar.
  //
  // Mismo patrón que ModeracionPage: se valida contra las solapas que esta
  // persona puede ver, para no dejarla en una lista que el backend le va a
  // negar, y corre sólo cuando cambia el destino, para no pisar la solapa que
  // acaba de elegir a mano.
  useEffect(() => {
    if (solapaInicial && tabs.some((t) => t.key === solapaInicial)) {
      setBucket(solapaInicial as Bucket);
    }
    // `tabs` se recalcula en cada render: con él en las dependencias esto
    // correría siempre y pisaría la elección de la persona.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [solapaInicial]);
  const [items, setItems] = useState<LedgerItem[]>([]);
  /** La operación abierta, si hay una. Ver DetalleDeOperacion.tsx. */
  const [abierta, setAbierta] = useState<LedgerItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  // Mismo hallazgo que en AgendaPage: sin esto, un error del callable dejaba
  // items en [] y la UI mostraba "No hay registros", indistinguible de que en
  // verdad no hay nada.
  const [loadError, setLoadError] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todos');
  // `null` no es cero: si alguna agregación no se pudo calcular, el backend
  // manda `totalesConfiables: false` y acá se muestra "no se pudo" en vez de
  // pintar un cero, que se leería como "no hubo movimiento".
  const [totales, setTotales] = useState<Totales | null>(null);
  // El filtro va por ref además de por estado: `load` está memoizado y si
  // dependiera del estado se volvería a crear en cada cambio, disparando el
  // efecto dos veces. La ref le da el valor de AHORA sin entrar en las
  // dependencias.
  const filtroRef = useRef<Filtro>('todos');
  useEffect(() => { filtroRef.current = filtro; }, [filtro]);
  // SÓLO LAS CANCELADAS (pedido suyo, 24/11/2026).
  //
  // La pantalla mostraba "66,7% se cancelan · 2 de 3" y no había forma de ver
  // CUÁLES: el número avisaba del problema y escondía el caso. El backend ya
  // sabía filtrar por resultado —es lo que separa las etapas de oferta
  // laboral— así que acá sólo faltaba poder pedirlo. El porcentaje de arriba es
  // además el botón que lo prende, que es donde uno lo busca.
  const [soloCanceladas, setSoloCanceladas] = useState(false);
  const soloCanceladasRef = useRef(false);
  useEffect(() => { soloCanceladasRef.current = soloCanceladas; }, [soloCanceladas]);
  // La ventana de fechas, con el mismo truco de la ref que el filtro.
  const [ventana, setVentana] = useState<Ventana>(null);
  const [atajo, setAtajo] = useState('todo');
  const [desdeIso, setDesdeIso] = useState('');
  const [hastaIso, setHastaIso] = useState('');
  const ventanaRef = useRef<Ventana>(null);
  useEffect(() => { ventanaRef.current = ventana; }, [ventana]);

  const load = useCallback(async (targetBucket: Bucket, cursorMillis?: number) => {
    const call = httpsCallable(functions, 'listarRegistro');
    // LA PESTAÑA COMPUESTA SE PARTE ACÁ (24/11/2026).
    //
    // Las tres pestañas de las etapas de oferta laboral tienen la clave
    // `oferta_laboral:postulado`, que es una sección Y un resultado juntos.
    // Se mandaba tal cual como `seccion`, y `listarRegistro` valida la sección
    // contra una lista cerrada: las tres contestaban "Sección inválida" desde
    // el día que se agregaron. En el teléfono andaban porque allá son dos
    // props separadas (seccion + resultado).
    const [seccionPedida, etapa] = String(targetBucket).split(':');
    // El corte por resultado es uno solo: si la pestaña ya es una etapa, ese
    // resultado manda; si no, el que haya elegido con "Sólo canceladas".
    const resultadoPedido = etapa || (soloCanceladasRef.current ? 'cancelado' : '');
    const resp: any = await call({
      seccion: seccionPedida,
      resultado: resultadoPedido || undefined,
      filtro: filtroRef.current,
      cursorMillis,
      // Recortan también los totales, no sólo la lista.
      desdeMillis: ventanaRef.current?.desde,
      hastaMillis: ventanaRef.current?.hasta,
    });
    // `listarRegistro` devuelve más campos que los que esta pantalla muestra
    // (comisión, quién ofrece, quién busca): se mapea a lo que se usa acá y el
    // resto queda disponible para cuando haga falta.
    const crudos: any[] = resp?.data?.items || [];
    const newItems: LedgerItem[] = crudos.map((v) => ({
      id: String(v.id || ''),
      refPath: v.refPath || null,
      ofreceUid: v.ofreceUid || null,
      buscaUid: v.buscaUid || null,
      detalle: String(v.detalle || ''),
      precio: Number(v.precio || 0),
      comision: Number(v.comision || 0),
      comisionPagada: v.comisionPagada === true,
      comisionConocida: v.comisionConocida !== false,
      ofreceNombre: String(v.ofreceNombre || ''),
      buscaNombre: String(v.buscaNombre || ''),
      resultado: v.resultado || null,
      createdAtMillis: v.createdAtMillis ?? null,
    }));
    // Los totales son de TODA la sección, no de la página: sólo se guardan en
    // la primera carga, para que "Ver más" no los pise con los de otra tanda.
    if (!cursorMillis) {
      setTotales(resp?.data?.totalesConfiables === false ? null : (resp?.data?.totales || null));
    }
    // 40 por página, que es POR_PAGINA en panelRegistro.ts.
    setHasMore(newItems.length >= 40);
    return newItems;
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    load(bucket).then((newItems) => { if (!cancelled) { setItems(newItems); setLoadError(''); } })
      .catch((e) => {
        console.error('[Ledger] error cargando:', e);
        // `mensajeDeError` Y NO UN TEXTO FIJO (10/09/2026).
        // Decía "revisá tu conexión" pasara lo que pasara. A quien tiene sólo
        // el acceso de sección, el backend le contesta "tu acceso no incluye el
        // resto del registro" — y la web lo mandaba a arreglar internet.
        if (!cancelled) { setItems([]); setLoadError(mensajeDeError(e, 'No pudimos cargar el registro.')); }
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [bucket, filtro, ventana, soloCanceladas, load]);

  const loadMore = async () => {
    if (loadingMore || !hasMore || items.length === 0) return;
    setLoadingMore(true);
    try {
      const last = items[items.length - 1];
      const newItems = await load(bucket, last.createdAtMillis || undefined);
      setItems((prev) => [...prev, ...newItems]);
      setLoadError('');
    } catch (e) {
      console.error('[Ledger] error cargando más:', e);
      setLoadError(mensajeDeError(e, 'No pudimos cargar más registros.'));
    } finally {
      setLoadingMore(false);
    }
  };

  // El detalle reemplaza a la lista en vez de abrirse encima: es la misma
  // navegación que en la app, y así el botón de Volver del panel no compite con
  // el de la operación.
  if (abierta) {
    return <DetalleDeOperacion fila={abierta} alVolver={() => setAbierta(null)} />;
  }

  return (
    <>
      {/* Sin encabezado propio: esto es una pestaña de Administración, y el
          título y los botones de Volver y Salir los pone esa pantalla. */}
      {loadError && <div className="agenda-error">{loadError}</div>}

      <div className="ledger-tabs">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            className={`ledger-tab${t.key === bucket ? ' ledger-tab-active' : ''}`}
            onClick={() => setBucket(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* El día o el rango. Los atajos cubren casi todo; las dos cajas de
          fecha quedan para cuando hace falta una fecha puntual. */}
      <div className="ledger-filtros">
        {ATAJOS.map((a) => (
          <button
            key={a.key}
            type="button"
            className={`ledger-chip${a.key === atajo ? ' ledger-chip-activo' : ''}`}
            onClick={() => {
              setAtajo(a.key);
              setDesdeIso('');
              setHastaIso('');
              setVentana(a.ventana());
            }}
          >
            {a.label}
          </button>
        ))}
        <span className="ledger-rango">
          <input
            type="date"
            aria-label="Desde"
            value={desdeIso}
            max={hastaIso || fechaIso()}
            onChange={(e) => {
              const d = e.target.value;
              setDesdeIso(d);
              setAtajo('elegido');
              // Con una sola punta cargada se muestra ESE día. Esperar a que
              // estén las dos dejaría la pantalla sin responder al primer
              // cambio, como si el filtro no funcionara.
              setVentana(d ? (hastaIso ? ventanaDelRango(d, hastaIso) : ventanaDeLaFecha(d)) : null);
            }}
          />
          <span className="ledger-rango-sep">a</span>
          <input
            type="date"
            aria-label="Hasta"
            value={hastaIso}
            min={desdeIso || undefined}
            max={fechaIso()}
            onChange={(e) => {
              const h = e.target.value;
              setHastaIso(h);
              setAtajo('elegido');
              setVentana(
                desdeIso
                  ? (h ? ventanaDelRango(desdeIso, h) : ventanaDeLaFecha(desdeIso))
                  : (h ? ventanaDeLaFecha(h) : null),
              );
            }}
          />
        </span>
        {!!ventana && <span className="ledger-rango-lectura">{comoSeLee(ventana)}</span>}
      </div>

      {/* Los tres estados de la comisión, igual que en el panel de la app. */}
      <div className="ledger-filtros">
        {FILTROS.map((f) => (
          <button
            key={f.key}
            type="button"
            className={`ledger-chip${f.key === filtro ? ' ledger-chip-activo' : ''}`}
            onClick={() => setFiltro(f.key)}
          >
            {f.label}
          </button>
        ))}
        {/* No se ofrece en las pestañas que YA son un corte por resultado (las
            tres etapas de oferta laboral): ahí no hay canceladas que mostrar y
            un chip que no puede hacer nada se lee como que está roto. */}
        {!bucket.includes(':') && (
          <button
            type="button"
            className={`ledger-chip${soloCanceladas ? ' ledger-chip-activo' : ''}`}
            aria-pressed={soloCanceladas}
            onClick={() => setSoloCanceladas((v) => !v)}
          >
            Sólo canceladas
          </button>
        )}
      </div>

      {/* LOS TOTALES DE TODA LA SECCIÓN, NO DE LA PÁGINA.
          Si alguna agregación no se pudo calcular, el backend manda
          `totalesConfiables: false` y acá se dice que no se pudo. Un cero se
          leería como "no hubo movimiento", que es otra cosa. */}
      {!loading && (
        totales ? (
          <div className="ledger-totales">
            <div className="ledger-total">
              <span className="ledger-total-num">{totales.operaciones.toLocaleString('es-AR')}</span>
              <span className="ledger-total-lbl">{totales.operaciones === 1 ? 'operación' : 'operaciones'}</span>
            </div>
            <div className="ledger-total">
              <span className="ledger-total-num">{plata(totales.volumen)}</span>
              <span className="ledger-total-lbl">
                volumen{totales.ticketPromedio > 0 ? ` · promedio ${plata(totales.ticketPromedio)}` : ''}
              </span>
            </div>
            <div className="ledger-total">
              <span className="ledger-total-num ledger-cobrado">{plata(totales.cobrado)}</span>
              <span className="ledger-total-lbl">cobrado · {totales.cobradoOps} op.</span>
            </div>
            <div className="ledger-total">
              <span className="ledger-total-num ledger-adeudado">{plata(totales.adeudado)}</span>
              <span className="ledger-total-lbl">adeudado · {totales.adeudadoOps} op.</span>
            </div>
            {(totales.canceladas + totales.cerradas) > 0 && (
              /* El número que avisa del problema es también el que lo abre:
                 tocarlo deja la lista con las canceladas solas. */
              <button
                type="button"
                className={`ledger-total ledger-total-boton${soloCanceladas ? ' ledger-total-activo' : ''}`}
                aria-pressed={soloCanceladas}
                title={soloCanceladas ? 'Ver todas de nuevo' : 'Ver sólo las canceladas'}
                onClick={() => setSoloCanceladas((v) => !v)}
                disabled={bucket.includes(':')}
              >
                <span className={`ledger-total-num${totales.tasaCancelacion >= 25 ? ' ledger-adeudado' : ''}`}>
                  {totales.tasaCancelacion}%
                </span>
                <span className="ledger-total-lbl">
                  se cancelan · {totales.canceladas} de {totales.canceladas + totales.cerradas}
                </span>
              </button>
            )}
          </div>
        ) : (
          <p className="ledger-empty">No se pudieron calcular los totales de esta sección.</p>
        )
      )}

      {loading ? (
        <div className="agenda-loading">Cargando...</div>
      ) : items.length === 0 ? (
        <p className="ledger-empty">
          {soloCanceladas ?
            'No hay operaciones canceladas en esta categoría.' :
            'No hay registros en esta categoría todavía.'}
        </p>
      ) : (
        <div className="ledger-list">
          {items.map((it) => (
            /* SE PUEDE ABRIR (10/09/2026). Las filas no eran clickeables y
               `verOperacion` no existía en la web: un moderador veía la fila y
               no tenía cómo llegar al teléfono de quien debe la comisión. Ver
               DetalleDeOperacion.tsx. */
            <div
              key={it.id}
              className="ledger-card"
              role="button"
              tabIndex={0}
              onClick={() => setAbierta(it)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setAbierta(it); }}
              style={{ cursor: 'pointer' }}
            >
              <div className="ledger-card-row">
                <span className="ledger-detalle">{it.detalle}</span>
                {it.precio > 0 && <span className="ledger-precio">{plata(it.precio)}</span>}
              </div>

              {/* Las dos partes. El panel de la app las muestra desde el
                  12/08/2026: sin ellas, una fila del registro no se puede
                  cruzar con nada. */}
              {(it.ofreceNombre || it.buscaNombre) && (
                <div className="ledger-partes">
                  {[
                    it.ofreceNombre && it.ofreceNombre !== 'Sin nombre' ? `Ofrece: ${it.ofreceNombre}` : '',
                    it.buscaNombre && it.buscaNombre !== 'Sin nombre' ? `Busca: ${it.buscaNombre}` : '',
                  ].filter(Boolean).join('  ·  ')}
                </div>
              )}

              <div className="ledger-card-meta">
                <span className="ledger-date">
                  {it.createdAtMillis ? new Date(it.createdAtMillis).toLocaleString('es-AR') : ''}
                  {it.resultado ? ` · ${ETIQUETA_RESULTADO[it.resultado] || it.resultado}` : ''}
                </span>
                {it.comision > 0 ? (
                  <span className={`ledger-pill${it.comisionPagada ? ' ledger-pill-cobrada' : ' ledger-pill-impaga'}`}>
                    {it.comisionPagada ? 'Cobrada' : 'Impaga'} {plata(it.comision)}
                  </span>
                ) : (
                  // "Sin dato" y "Free" no son lo mismo: uno es "no cobramos",
                  // el otro es "no lo sabemos".
                  <span className="ledger-pill">{it.comisionConocida ? 'Free' : 'Sin dato'}</span>
                )}
              </div>
            </div>
          ))}
          {hasMore && (
            <button type="button" className="btn btn-outline" onClick={loadMore} disabled={loadingMore}>
              {loadingMore ? 'Cargando...' : 'Cargar más'}
            </button>
          )}
        </div>
      )}
    </>
  );
}
