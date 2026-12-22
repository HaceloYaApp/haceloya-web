import { useCallback, useEffect, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { functions } from '../firebase';
import { mensajeDeError } from '../utils/erroresDeFirebase';
import { textoDeListaVacia } from '../utils/listaQueFalla';
import { textoDeColaCortada } from '../utils/colaCortada';
import AltaDeSeccionesPanel from './AltaDeSeccionesPanel';
import MarcasYModelosPanel from './MarcasYModelosPanel';
import ReclamosPanel from './ReclamosPanel';
import AuditoriaPanel from './AuditoriaPanel';
import ApelacionesPanel from './ApelacionesPanel';
import ArrepentimientosPanel from './ArrepentimientosPanel';
// Las solapas usan los mismos chips que el registro contable. Hay que pedir su
// hoja de estilos acá: `LedgerPage` se carga en diferido, así que su CSS viaja
// en otro pedazo y sólo llegaba si alguien había entrado antes al registro.
import './LedgerPage.css';
import './AdminPage.css';
import NotasInternas from '../components/NotasInternas';
import type { PermisosDeAdmin } from '../utils/permisosDeAdmin';

// PAGOS, DENUNCIAS Y BLOQUEADOS, LAS TRES QUE FALTABAN.
//
// Con esto la web termina de mostrar lo mismo que el panel de la app. Los
// callables son los mismos y todos verifican del lado del servidor que quien
// llama sea administrador.
//
// UNA ADVERTENCIA QUE VALE LA PENA TENER PRESENTE: aprobar un comprobante desde
// acá acredita plata de verdad y desbloquea una cuenta. La seguridad es la
// misma que en el teléfono, pero una sesión de navegador abierta en una compu
// compartida es más fácil de dejar olvidada que un teléfono en el bolsillo.

type Solapa = 'pagos' | 'reclamos' | 'denuncias' | 'apelaciones' | 'arrepentimientos' | 'bloqueados' | 'auditoria' | 'alta_secciones' | 'marcas';

// EL GLOBO SE LEE CON OTRA CLAVE, Y POR ESO NO APARECÍA (22/12/2026).
//
// `contadoresDelDia` devuelve los pendientes con las claves del backend, que
// no son las de estas solapas: los reclamos abiertos vienen como
// `reclamos_abiertos` y acá la solapa se llama `reclamos`. El globo se leía
// con `pendientes[s.key]`, o sea `pendientes['reclamos']`, que nunca existe:
// el chip de Reclamos JAMÁS mostró un número, hubiera uno esperando o cien.
//
// En el celular no pasaba porque allá la pestaña se llama igual que la clave
// del backend, y además hay una traducción explícita para las que no
// (`src/utils/gruposDelPanel.ts`, TRADUCCION_WEB_A_APP).
//
// Se arregla nombrando el contador aparte de la solapa en vez de dar por
// sentado que coinciden. `contador` sólo se escribe donde difieren.
type DefSolapa = {
  key: Solapa;
  label: string;
  puede: (p: PermisosDeAdmin) => boolean;
  /** La clave con la que `contadoresDelDia` manda el pendiente de esta solapa. */
  contador?: string;
};

// CADA SOLAPA CUELGA DE SU PERMISO (09/09/2026), igual que en la app.
//
// "Pagos por aprobar" es la excepción: aprobar un comprobante acredita plata,
// así que es del permiso de la plata (`resumen`), no del de moderación. Las
// otras cinco son trabajo de moderación y no muestran un peso.
const SOLAPAS: DefSolapa[] = [
  { key: 'pagos', label: 'Pagos por aprobar', puede: (p) => p.resumen },
  // Los reclamos entre dos partes de una operación. Son otra cosa que las
  // denuncias: acá hay plata o una entrega de por medio y alguien tiene que
  // fallar a favor de uno de los dos.
  { key: 'reclamos', label: 'Reclamos', puede: (p) => p.moderacion, contador: 'reclamos_abiertos' },
  { key: 'denuncias', label: 'Denuncias', puede: (p) => p.moderacion },
  // Estrellas automáticas que alguien discute. Va al lado de Denuncias porque
  // es la misma tarea —decidir sobre una sanción—, igual que en la app.
  { key: 'apelaciones', label: 'Apelaciones', puede: (p) => p.moderacion },
  // El botón de arrepentimiento (art. 34) tiene dos relojes: 24 horas para
  // acusar recibo y diez días para devolver. Hasta el 09/09/2026 el mail de la
  // solicitud decía "Resolvelo desde el panel" y el panel no existía.
  { key: 'arrepentimientos', label: 'Arrepentimientos', puede: (p) => p.moderacion },
  { key: 'bloqueados', label: 'Bloqueados', puede: (p) => p.moderacion },
  // Quién miró los datos de quién. Se anotaba desde el 17/08 y no la podía
  // leer nadie: un registro que nadie consulta no es un control.
  { key: 'auditoria', label: 'Quién miró qué', puede: (p) => p.moderacion },
  // Las sugerencias del catálogo y las categorías que creó la gente en el
  // market. Es decidir qué entra a la app, no mirar plata.
  { key: 'alta_secciones', label: 'Alta de secciones', puede: (p) => p.moderacion },
  // Las marcas y modelos que carga la gente al publicar. Se ven acá para
  // corregir los mal escritos y borrar los repetidos.
  { key: 'marcas', label: 'Marca y modelo', puede: (p) => p.moderacion },
];

const fecha = (ms: number | null) => (ms ? new Date(ms).toLocaleString('es-AR') : '—');
const plata = (n: number) => `$${Number(n || 0).toLocaleString('es-AR', { maximumFractionDigits: 2 })}`;

export default function ModeracionPage(
  { permisos, solapaInicial }: { permisos: PermisosDeAdmin; solapaInicial?: string | null },
) {
  // LO QUE ESTÁ ESPERANDO (09/09/2026), igual que en el panel del teléfono.
  //
  // Sin esto hay que entrar solapa por solapa para saber si hay algo sin
  // atender, y del otro lado hay alguien esperando una respuesta: una cuenta
  // bloqueada por un comprobante sin mirar, un reclamo sin fallo.
  const [pendientes, setPendientes] = useState<Record<string, number | null>>({});
  useEffect(() => {
    let vivo = true;
    httpsCallable(functions, 'contadoresDelDia')({})
      .then((r) => { if (vivo) setPendientes(((r.data as any)?.pendientes || {})); })
      .catch(() => { /* sin números las solapas siguen sirviendo */ });
    return () => { vivo = false; };
  }, []);

  const visibles = SOLAPAS.filter((s) => s.puede(permisos));
  // Igual que en Administración: la solapa activa la decide `visibles[0]` hasta
  // que se elige una. Fijar 'pagos' de entrada dejaba a quien sólo modera
  // mirando una lista que no puede leer.
  const [elegida, setElegida] = useState<Solapa | null>(null);
  // `solapaInicial` llega desde Novedades (01/12/2026): tocar una novedad tiene
  // que dejar la solapa de ESE sector abierta, no la primera de la lista.
  //
  // Va en el estado y no sólo como valor calculado porque después se puede
  // cambiar de solapa a mano, y entonces manda lo elegido. El efecto corre
  // cuando cambia el destino: volver a Novedades y tocar otra cosa tiene que
  // mover la solapa de nuevo.
  useEffect(() => {
    if (solapaInicial && visibles.some((s) => s.key === solapaInicial)) {
      setElegida(solapaInicial as Solapa);
    }
    // `visibles` se recalcula en cada render, así que se mira su forma y no el
    // array: con `visibles` en las dependencias esto correría siempre y
    // pisaría la solapa que la persona acaba de elegir a mano.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [solapaInicial]);
  const solapa: Solapa | null = elegida && visibles.some((s) => s.key === elegida)
    ? elegida
    : (visibles[0]?.key ?? null);

  return (
    // Sin encabezado propio: esto es una pestaña de Administración. Estas
    // solapas son de segundo nivel, adentro de Moderación.
    <>
      <div className="ledger-filtros">
        {visibles.map((s) => (
          <button
            key={s.key}
            type="button"
            className={`ledger-chip${s.key === solapa ? ' ledger-chip-activo' : ''}`}
            onClick={() => setElegida(s.key)}
          >
            {s.label}
            {/* Sólo cuando hay algo: un cero con globo se lee como "hay uno"
                de reojo, que es lo que un globo no puede hacer. */}
            {!!pendientes[s.contador || s.key] && (
              <span className="admin-globo">
                {(pendientes[s.contador || s.key] as number) > 99 ? '99+' : pendientes[s.contador || s.key]}
              </span>
            )}
          </button>
        ))}
      </div>

      {solapa === 'alta_secciones' && <AltaDeSeccionesPanel />}
      {solapa === 'marcas' && <MarcasYModelosPanel />}
      {solapa === 'pagos' && <PagosPorAprobar />}
      {solapa === 'reclamos' && <ReclamosPanel />}
      {solapa === 'denuncias' && <Denuncias />}
      {solapa === 'apelaciones' && <ApelacionesPanel />}
      {solapa === 'arrepentimientos' && <ArrepentimientosPanel />}
      {solapa === 'bloqueados' && <Bloqueados />}
      {solapa === 'auditoria' && <AuditoriaPanel />}
    </>
  );
}

type PagoPendiente = {
  id: string; uid: string; proName: string; amount: number;
  receiptUrl: string | null; createdAt: number | null;
};

function PagosPorAprobar() {
  const [items, setItems] = useState<PagoPendiente[] | null>(null);
  const [error, setError] = useState('');
  const [revisando, setRevisando] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setError('');
    try {
      const r: any = await httpsCallable(functions, 'listPendingTransferPayments')({});
      setItems(r?.data?.items || []);
    } catch (e) {
      setError(mensajeDeError(e, 'No pudimos cargar los pagos.'));
      setItems([]);
    }
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  const revisar = async (paymentId: string, aprobar: boolean) => {
    if (revisando) return;
    if (!window.confirm(
      aprobar
        ? 'Aprobar acredita el pago y desbloquea la cuenta. ¿Seguro?'
        : '¿Marcar este comprobante como rechazado?',
    )) return;
    setRevisando(paymentId);
    setError('');
    try {
      await httpsCallable(functions, 'reviewTransferPayment')({ paymentId, approve: aprobar });
      setItems((prev) => (prev || []).filter((it) => it.id !== paymentId));
    } catch (e) {
      // EL MENSAJE DEL SERVIDOR, NO UN "error" GENÉRICO.
      //
      // `reviewTransferPayment` tiene una reja hecha exactamente para el doble
      // cobro: si al aprobar la deuda ya está saldada, corta y explica que
      // aprobar ese comprobante lo cobraría dos veces y qué hacer con él. Un
      // "no se pudo, intentá de nuevo" diría justo lo contrario de lo que hay
      // que hacer. Mismo criterio que la app (hallazgo H-R8-11).
      setError(mensajeDeError(e, 'No se pudo procesar el pago.'));
    } finally {
      setRevisando(null);
    }
  };

  if (items === null) return <p className="admin-loading">Cargando...</p>;

  return (
    <section className="admin-card">
      <h2>Pagos por aprobar ({items.length})</h2>
      {!!error && <p className="admin-error-inline">{error}</p>}
      {items.length === 0 ? (
        <p className="admin-sub">
          {/* Un comprobante que existe y no aparece acá deja una cuenta
              bloqueada esperando del otro lado. Ver utils/listaQueFalla.ts. */}
          {textoDeListaVacia(!!error, 'No hay comprobantes esperando revisión.', 'la cola de pagos')}
        </p>
      ) : (
        items.map((p) => (
          <div key={p.id} className="admin-caso">
            <div className="admin-numero-fila">
              <strong>{p.proName || p.uid}</strong>
              <strong>{plata(p.amount)}</strong>
            </div>
            <span className="admin-sub">{fecha(p.createdAt)}</span>
            {p.receiptUrl ? (
              <a className="admin-link" href={p.receiptUrl} target="_blank" rel="noreferrer">
                Ver el comprobante
              </a>
            ) : (
              <span className="admin-sub">Sin comprobante adjunto.</span>
            )}
            <div className="admin-acciones">
              <button type="button" className="btn" disabled={revisando === p.id} onClick={() => revisar(p.id, true)}>
                {revisando === p.id ? 'Procesando...' : 'Aprobar'}
              </button>
              <button type="button" className="btn btn-outline" disabled={revisando === p.id} onClick={() => revisar(p.id, false)}>
                Rechazar
              </button>
            </div>
          </div>
        ))
      )}
      <button type="button" className="btn btn-outline" onClick={cargar}>Actualizar</button>
    </section>
  );
}

type DenunciaItem = {
  id: string; targetType: string; targetId: string; targetOwnerUid: string;
  reporterUid: string; motivo: string; detalle: string; estado: string;
  createdAt: number | null; resueltaPor: string | null; nota: string | null;
  /** Varias personas distintas denunciaron esta cuenta. Ver DENUNCIAS_PARA_PRIORIZAR. */
  prioritaria?: boolean;
};

const ESTADOS = [
  { key: 'abierta', label: 'Abiertas' },
  { key: 'resuelta', label: 'Resueltas' },
  { key: 'descartada', label: 'Descartadas' },
];

// Los mismos textos que la app: si el panel de la compu llamara distinto a las
// mismas cosas, cruzar un caso entre los dos sería adivinar.
const MOTIVO_LEGIBLE: Record<string, string> = {
  spam: 'Spam o publicidad',
  contenido_inapropiado: 'Contenido inapropiado',
  estafa: 'Parece una estafa',
  acoso: 'Acoso o maltrato',
  datos_falsos: 'Datos falsos',
  otro: 'Otro motivo',
};

const TIPO_LEGIBLE: Record<string, string> = {
  user: 'Perfil',
  post: 'Pedido',
  proposal: 'Presupuesto',
  marketplaceListing: 'Publicación del marketplace',
  teachingListing: 'Curso u oficio',
  marketplaceQuestion: 'Pregunta pública',
  message: 'Mensaje',
  review: 'Reseña',
};

type CuentaEncontrada = {
  uid: string; nombre?: string; role?: string; kycStatus?: string; accountStatus?: string;
};

function Denuncias() {
  const [estado, setEstado] = useState('abierta');
  const [items, setItems] = useState<DenunciaItem[] | null>(null);
  const [error, setError] = useState('');
  // Ver utils/colaCortada.ts: el globo de la solapa cuenta sin tope y esta
  // lista trae una página, así que podían decir dos números distintos.
  const [cortada, setCortada] = useState('');
  const [trabajando, setTrabajando] = useState<string | null>(null);
  // EL BUSCADOR DE CUENTAS, QUE ACÁ NO ESTABA (09/09/2026). La app lo tiene
  // arriba de esta misma cola, y por un motivo: la mitad de las veces se llega
  // a moderar sabiendo a quién hay que mirar, no leyendo la lista.
  const [busqueda, setBusqueda] = useState('');
  const [cuentas, setCuentas] = useState<CuentaEncontrada[] | null>(null);
  const [buscando, setBuscando] = useState(false);

  const cargar = useCallback(async (cual: string) => {
    setItems(null);
    setError('');
    try {
      const r: any = await httpsCallable(functions, 'listarDenuncias')({ estado: cual });
      setItems(r?.data?.items || []);
      setCortada(textoDeColaCortada(r?.data?.hayMas, r?.data?.porPagina, 'denuncias'));
    } catch (e) {
      setError(mensajeDeError(e, 'No pudimos cargar las denuncias.'));
      setItems([]);
    }
  }, []);

  useEffect(() => { cargar(estado); }, [estado, cargar]);

  const resolver = async (id: string, nuevoEstado: 'resuelta' | 'descartada') => {
    if (trabajando) return;
    if (!window.confirm(
      nuevoEstado === 'resuelta'
        ? '¿Marcar esta denuncia como resuelta?'
        : '¿Descartar esta denuncia?',
    )) return;
    setTrabajando(id);
    setError('');
    try {
      await httpsCallable(functions, 'resolverDenuncia')({ id, estado: nuevoEstado });
      await cargar(estado);
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo.'));
    } finally {
      setTrabajando(null);
    }
  };

  const buscar = async () => {
    const q = busqueda.trim();
    if (q.length < 3) {
      setError('Escribí al menos 3 letras, o pegá el id de la cuenta.');
      return;
    }
    setBuscando(true);
    setCuentas(null);
    setError('');
    try {
      const r: any = await httpsCallable(functions, 'buscarCuentas')({ q });
      setCuentas((r?.data?.items || []) as CuentaEncontrada[]);
    } catch (e) {
      setError(mensajeDeError(e, 'No pudimos buscar.'));
      setCuentas([]);
    } finally {
      setBuscando(false);
    }
  };

  return (
    <section className="admin-card">
      <h2>Buscar una cuenta</h2>
      <p className="admin-sub">
        Busca por el principio del nombre de pila. Para encontrar por apellido o mail, pegá el id de
        la cuenta.
      </p>
      <div className="admin-acciones">
        <input
          className="admin-input"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') buscar(); }}
          placeholder="Nombre de pila, o pegá el id de la cuenta"
          aria-label="Buscar una cuenta por nombre o id"
        />
        <button type="button" className="btn" disabled={buscando} onClick={buscar}>
          {buscando ? 'Buscando...' : 'Buscar'}
        </button>
      </div>
      {cuentas !== null && (
        cuentas.length === 0 ? (
          <p className="admin-sub">
            {textoDeListaVacia(!!error, 'No encontramos ninguna cuenta con eso.', 'las cuentas')}
          </p>
        ) : (
          <ul className="admin-lista">
            {cuentas.map((c) => (
              <li key={c.uid}>
                <strong>{c.nombre || '(sin nombre)'}</strong>
                <span className="admin-sub">
                  {c.role || 'Particular'} · KYC: {c.kycStatus || 'unverified'}
                  {c.accountStatus ? ` · ${c.accountStatus}` : ''}
                </span>
                <span className="admin-sub">{c.uid}</span>
                {/* Lo que el equipo anotó sobre esta cuenta, acá mismo: el
                    panel del celular lo tiene y la web tiene que tener lo
                    mismo (hallazgo 26 del 23/09/2026). */}
                <NotasInternas uid={c.uid} />
              </li>
            ))}
          </ul>
        )
      )}

      <h2 style={{ marginTop: 18 }}>Denuncias</h2>
      <div className="ledger-filtros">
        {ESTADOS.map((e) => (
          <button
            key={e.key}
            type="button"
            className={`ledger-chip${e.key === estado ? ' ledger-chip-activo' : ''}`}
            onClick={() => setEstado(e.key)}
          >
            {e.label}
          </button>
        ))}
      </div>

      {!!error && <p className="admin-error-inline">{error}</p>}
      {!!cortada && <p className="admin-warn">{cortada}</p>}
      {items === null ? (
        <p className="admin-loading">Cargando...</p>
      ) : items.length === 0 ? (
        <p className="admin-sub">
          {textoDeListaVacia(!!error, 'No hay denuncias en este estado.', 'las denuncias')}
        </p>
      ) : (
        items.map((d) => (
          <div key={d.id} className="admin-caso">
            {/* LA SEÑAL QUE DICE POR DÓNDE EMPEZAR (10/09/2026).
                El backend marca `prioritaria` cuando varias personas DISTINTAS
                denunciaron la misma cuenta. La app lo destaca desde siempre; la
                web ni siquiera lo tenía en el tipo, así que esa señal se perdía
                entera y las denuncias se leían todas iguales. */}
            {d.prioritaria && (
              <strong className="admin-warn">
                Varias personas distintas denunciaron esta cuenta — mirá esto primero
              </strong>
            )}
            <strong>{MOTIVO_LEGIBLE[d.motivo] || d.motivo}</strong>
            <span className="admin-sub">
              {TIPO_LEGIBLE[d.targetType] || d.targetType} · {fecha(d.createdAt)}
            </span>
            {/* A QUIÉN DENUNCIARON. El campo se declaraba y no se dibujaba
                nunca: un moderador leía "Parece una estafa · Perfil · 10/09" y
                no podía saber de quién se hablaba. */}
            {!!d.targetOwnerUid && (
              <span className="admin-sub">Cuenta denunciada: {d.targetOwnerUid}</span>
            )}
            {!!d.detalle && <p className="admin-detalle">“{d.detalle}”</p>}
            {!!d.nota && <span className="admin-sub">Nota: {d.nota}</span>}
            {!!d.resueltaPor && <span className="admin-sub">Resuelta por: {d.resueltaPor}</span>}
            {d.estado === 'abierta' && (
              <div className="admin-acciones">
                <button type="button" className="btn" disabled={trabajando === d.id} onClick={() => resolver(d.id, 'resuelta')}>
                  Marcar resuelta
                </button>
                <button type="button" className="btn btn-outline" disabled={trabajando === d.id} onClick={() => resolver(d.id, 'descartada')}>
                  Descartar
                </button>
              </div>
            )}
          </div>
        ))
      )}
    </section>
  );
}

type Caso = {
  uid: string; nombre: string; strikes: number; racha: number;
  motivo: string; duracion: string; hasta: number | null; desde: number | null;
  permanente: boolean; enRevision: boolean;
  descargo: string | null; descargoAt: number | null;
};

const SUB = [
  { key: 'todos', label: 'Todos' },
  { key: 'permanentes', label: 'Permabloqueados' },
  { key: 'revision', label: 'En revisión' },
];

const DURACIONES = [
  { key: '1d', label: '1 día' },
  { key: '7d', label: '7 días' },
  { key: '1m', label: '1 mes' },
  { key: '1a', label: '1 año' },
  { key: 'permanente', label: 'Para siempre' },
];

function Bloqueados() {
  const [sub, setSub] = useState('todos');
  const [items, setItems] = useState<Caso[] | null>(null);
  const [totales, setTotales] = useState<Record<string, number> | null>(null);
  const [error, setError] = useState('');
  const [trabajando, setTrabajando] = useState<string | null>(null);

  const cargar = useCallback(async (cual: string) => {
    setItems(null);
    setError('');
    try {
      const r: any = await httpsCallable(functions, 'listarBloqueados')({ filtro: cual });
      setItems(r?.data?.items || []);
      setTotales(r?.data?.totales || null);
    } catch (e) {
      setError(mensajeDeError(e, 'No pudimos cargar las cuentas bloqueadas.'));
      setItems([]);
    }
  }, []);

  useEffect(() => { cargar(sub); }, [sub, cargar]);

  const moderar = async (uid: string, accion: string, duracion?: string) => {
    if (trabajando) return;
    // LAS DOS QUE NO SE PUEDEN DESHACER SOLAS, SE PREGUNTAN (10/09/2026).
    //
    // Los seis botones —levantar, 1 día, 7 días, 1 mes, 1 año, para siempre—
    // están uno al lado del otro y disparaban directo. Un clic corrido entre
    // "1 año" y "Para siempre" dejaba una cuenta permabloqueada sin preguntar.
    // La app de celular ya confirmaba al levantar; acá no.
    const pregunta = accion === 'desbloquear' ?
      'Levantar el bloqueo: la persona va a poder operar de nuevo. ¿Seguro?' :
      duracion === 'permanente' ?
        'Bloquear PARA SIEMPRE. Es la única duración que no se levanta sola. ¿Seguro?' :
        '';
    if (pregunta && !window.confirm(pregunta)) return;
    setTrabajando(uid);
    setError('');
    try {
      // 'ajustar_duracion' y no 'bloquear': cambiar cuánto dura algo no cambia
      // por qué se hizo. Mandando 'bloquear' con un motivo genérico se pisaba
      // el motivo original, se reseteaba desde cuándo estaba bloqueada y se
      // cerraba en silencio un caso que nadie había revisado. Mismo criterio
      // que la app (hallazgo H-R10-07).
      await httpsCallable(functions, 'moderarCuenta')({
        uid,
        accion: accion === 'bloquear' ? 'ajustar_duracion' : accion,
        duracion,
      });
      await cargar(sub);
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo.'));
    } finally {
      setTrabajando(null);
    }
  };

  return (
    <section className="admin-card">
      <div className="ledger-filtros">
        {SUB.map((s) => (
          <button
            key={s.key}
            type="button"
            className={`ledger-chip${s.key === sub ? ' ledger-chip-activo' : ''}`}
            onClick={() => setSub(s.key)}
          >
            {s.label}{typeof totales?.[s.key] === 'number' ? ` (${totales[s.key]})` : ''}
          </button>
        ))}
      </div>

      {!!error && <p className="admin-error-inline">{error}</p>}
      {items === null ? (
        <p className="admin-loading">Cargando...</p>
      ) : items.length === 0 ? (
        <p className="admin-sub">
          {textoDeListaVacia(!!error, 'No hay cuentas en este filtro.', 'los bloqueados')}
        </p>
      ) : (
        items.map((c) => (
          <div key={c.uid} className="admin-caso">
            <div className="admin-numero-fila">
              <strong>{c.nombre || c.uid}</strong>
              <span className="admin-sub">{c.strikes} sanciones</span>
            </div>
            <span className="admin-sub">
              {c.motivo || 'Sin motivo registrado'} · desde {fecha(c.desde)}
              {c.permanente ? ' · para siempre' : c.hasta ? ` · hasta ${fecha(c.hasta)}` : ''}
            </span>
            {c.enRevision && <span className="admin-error-inline">En revisión</span>}

            {/* El descargo va ABAJO DE TODO y destacado: es lo único que
                escribió quien está del otro lado. Mismo lugar que en la app. */}
            {!!c.descargo && (
              <p className="admin-detalle">
                Su descargo ({fecha(c.descargoAt)}): “{c.descargo}”
              </p>
            )}

            <div className="admin-acciones">
              <button type="button" className="btn" disabled={trabajando === c.uid} onClick={() => moderar(c.uid, 'desbloquear')}>
                Levantar el bloqueo
              </button>
              {/* BORRAR UN STRIKE, QUE EXISTÍA EN TODOS LADOS MENOS ACÁ
                  (10/09/2026). El callable lo acepta desde siempre, la app
                  tiene el botón, y la web hasta lista "Borró un strike" en su
                  propio registro de auditoría — de una acción que no podía
                  hacer. Es el mismo patrón que ya apareció dos veces este mes:
                  el backend ofrece, la app tiene el botón, la web no. */}
              {c.strikes > 0 && (
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={trabajando === c.uid}
                  onClick={() => moderar(c.uid, 'borrarStrike')}
                >
                  Borrar un strike
                </button>
              )}
              {DURACIONES.map((d) => (
                <button
                  key={d.key}
                  type="button"
                  className="btn btn-outline"
                  disabled={trabajando === c.uid}
                  onClick={() => moderar(c.uid, 'bloquear', d.key)}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>
        ))
      )}
    </section>
  );
}
