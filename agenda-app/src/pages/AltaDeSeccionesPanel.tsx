import { useCallback, useEffect, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { functions } from '../firebase';
import { mensajeDeError } from '../utils/erroresDeFirebase';
import { textoDeListaVacia } from '../utils/listaQueFalla';
import { SECCIONES_DEL_CATALOGO } from '../utils/seccionesDelCatalogo';
import './LedgerPage.css';

// ALTA DE SECCIONES, EN LA WEB (25/09/2026).
//
// El espejo de la pestaña del panel del celular, por la regla del proyecto: lo
// que se hace desde uno tiene que poder hacerse desde el otro.
//
// DOS FUENTES DISTINTAS, Y NO ES UN CAPRICHO:
//
//  · Del lado PROFESIONAL hay solicitudes: alguien pide que se agregue algo y
//    queda esperando. Se resuelven acá.
//  · Del lado MARKET no hay nada que esperar. Desde el 24/08/2026 quien
//    publica crea su categoría en el momento, validada. Lo que se hace acá es
//    mirarlas y tapar la que no corresponda — `taparCategoriaDeMarket` existía
//    desde entonces y ninguna pantalla lo llamaba.
//
// LO QUE ESTA PANTALLA NO PUEDE HACER Y LA DEL CELULAR SÍ: avisar "esto ya
// está en el catálogo". Las 583 entradas viven en el binario de la app, y acá
// no están. Sí están las 48 SECCIONES (copia generada), que es lo que hace
// falta para ubicar un alta.

type Solicitud = {
  id: string; name: string; type: string; ambito: string;
  /** Todas las listas pedidas. El primero es `type`. Puede faltar en las viejas. */
  tipos?: string[];
  seccion: string | null; seccionNueva: string | null;
  notes: string | null; requesterEmail: string | null; createdAt: number;
  /** Quién lo pidió. Hace falta para contestarle (30/11/2026). */
  createdByUid?: string | null;
  /** Si ya se dio por terminada. Ver la pestaña "Listo". */
  listo?: boolean;
  /** Cuántos mensajes tiene el hilo. */
  mensajes?: number;
  /** Si lo último que llegó fue una respuesta de la persona. */
  esperandoRespuesta?: boolean;
};

type CategoriaDeMarket = {
  id: string; clave: string; titulo: string; padre: string;
  creadaPor: string; oculta: boolean; createdAt: number;
};

const TIPOS_PROFESIONAL = [
  { key: 'oficio', label: 'Oficio / servicio' },
  { key: 'actividad', label: 'Actividad' },
  { key: 'turno', label: 'Turno' },
  { key: 'puesto', label: 'Puesto del CV' },
];

/** Igual que claveDesdeNombre en el repo de la app. */
const claveDesde = (nombre: string) => nombre
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);

const CLAVE_OK = (k: string) => /^[a-z0-9_]{2,60}$/.test(k);

export default function AltaDeSeccionesPanel() {
  const [ambito, setAmbito] = useState<'profesional' | 'market'>('profesional');
  const [estado, setEstado] = useState<'pending' | 'resuelta' | 'descartada' | 'listo'>('pending');
  const [items, setItems] = useState<Solicitud[] | null>(null);
  const [categorias, setCategorias] = useState<CategoriaDeMarket[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Lo que salió bien. El error ya tenía su lugar; esto no. */
  const [aviso, setAviso] = useState<string | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const [abierta, setAbierta] = useState<string | null>(null);
  // CONTESTARLE A QUIEN PIDIÓ (30/11/2026, pedido suyo).
  //
  // El panel del celular tenía este cuadro desde antes y la web no: se podía
  // agregar al catálogo pero no decirle nada a la persona, ni acá ni por mail.
  // Es la regla de siempre —lo que se hace desde el celular se tiene que poder
  // hacer desde la web— y encima acá es peor, porque es el lugar donde se
  // resuelven las solicitudes con la pantalla grande.
  //
  // El mensaje le llega por notificación, le queda en la app Y le va por mail:
  // eso último lo hace el backend solo (enviarMensajeDeAdmin).
  const [mensajes, setMensajes] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState<string | null>(null);

  // Pasar a listo / sacar de listo. Es una marca aparte del estado del pedido.
  const marcarListo = async (id: string, listo: boolean) => {
    setTrabajando(true);
    setError(null);
    try {
      await httpsCallable(functions, 'marcarAltaComoLista')({ id, listo });
      await cargar();
      setAbierta(null);
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo.'));
    } finally {
      setTrabajando(false);
    }
  };

  // La conversación de una solicitud. Se pide al abrir el cuadro y no con la
  // lista: serían 300 consultas para mostrar tres hilos.
  const [hilos, setHilos] = useState<Record<string, any[]>>({});
  const traerHilo = async (solicitudId: string) => {
    try {
      const r: any = await httpsCallable(functions, 'verConversacionDeAlta')({ solicitudId });
      setHilos((h) => ({ ...h, [solicitudId]: r?.data?.mensajes || [] }));
    } catch {
      setHilos((h) => ({ ...h, [solicitudId]: [] }));
    }
  };

  const contestar = async (
    clave: string,
    uid: string | null | undefined,
    titulo: string,
    /**
     * A qué solicitud pertenece, cuando se contesta una.
     *
     * SIN ESTO EL MENSAJE QUEDA SUELTO: no aparece en el hilo del cuadro, no
     * suma al contador y entonces el botón "Pasar a listo" no se muestra
     * nunca. Pasó el 30/11/2026 — los dos primeros mensajes reales salieron
     * sin atar, con el mail y todo, y la solicitud siguió como si nadie
     * hubiera escrito. Las categorías del market no tienen solicitud y van
     * sin esto a propósito.
     */
    solicitudId?: string,
  ) => {
    const cuerpo = (mensajes[clave] || '').trim();
    if (!cuerpo) return;
    if (!uid) { setError('Esa solicitud no guarda quién la pidió, así que no se le puede contestar.'); return; }
    setEnviando(clave);
    setError(null);
    try {
      const r: any = await httpsCallable(functions, 'enviarMensajeDeAdmin')({
        uid, titulo, cuerpo, ...(solicitudId ? { solicitudId } : {}),
      });
      setMensajes((m) => ({ ...m, [clave]: '' }));
      // El hilo y la lista se refrescan: si no, el mensaje recién mandado no
      // aparece en el cuadro y el botón de listo sigue escondido hasta que
      // alguien recargue la página.
      if (solicitudId) { await traerHilo(solicitudId); await cargar(); }
      // Se dice si salió el mail o no: "le mandé un mensaje" y "le mandé un
      // mensaje que sólo va a ver si abre la app" no son lo mismo.
      setAviso(r?.data?.mailMandado ?
        'Mensaje enviado: le llega por notificación y por mail.' :
        'Mensaje enviado. Le aparece en la app, pero no tiene mail cargado.');
    } catch (e) {
      setError(mensajeDeError(e, 'No pudimos enviar el mensaje.'));
    } finally {
      setEnviando(null);
    }
  };

  // Lo que se está resolviendo, para la solicitud abierta.
  const [tipo, setTipo] = useState('oficio');
  const [titulo, setTitulo] = useState('');
  const [clave, setClave] = useState('');
  const [seccion, setSeccion] = useState('');
  const [seccionNueva, setSeccionNueva] = useState(false);
  const [tituloSeccion, setTituloSeccion] = useState('');
  // EN DOS CATÁLOGOS DE UNA (26/09/2026, pedido suyo). Mismo criterio que el
  // panel del celular: `tipo` es el principal y va siempre; esto son los
  // extras. Kinesiología es un servicio a domicilio Y un turno de consultorio,
  // y darlo de alta dos veces significaba dos claves que podían quedar
  // distintas.
  const [extras, setExtras] = useState<string[]>([]);

  const cargar = useCallback(async () => {
    setItems(null); setCategorias(null); setError(null);
    try {
      if (ambito === 'market') {
        const r: any = await httpsCallable(functions, 'listarCategoriasDeMarket')({});
        setCategorias((r?.data?.items || []) as CategoriaDeMarket[]);
        return;
      }
      const r: any = await httpsCallable(functions, 'listarSolicitudesDeAlta')({ estado, ambito });
      setItems((r?.data?.items || []) as Solicitud[]);
    } catch (e) {
      setItems([]); setCategorias([]);
      setError(mensajeDeError(e, 'No se pudo cargar. Probá de nuevo.'));
    }
  }, [ambito, estado]);

  useEffect(() => { cargar(); }, [cargar]);

  const abrir = (s: Solicitud) => {
    if (abierta === s.id) { setAbierta(null); return; }
    setAbierta(s.id);
    // La conversación se trae CADA VEZ que se abre, no una sola.
    //
    // Con `if (!hilos[s.id])` quedaba cacheada para siempre: un array vacío es
    // truthy en JavaScript, así que un hilo que volvió vacío —porque todavía
    // no había mensajes, o porque llegaron después— no se volvía a pedir
    // nunca y había que recargar la página entera. Pasó el 30/11/2026.
    //
    // Y además hace falta por otra razón: si la persona contesta mientras el
    // panel está abierto, esto es lo único que trae su respuesta.
    traerHilo(s.id);
    setTipo(TIPOS_PROFESIONAL.some((t) => t.key === s.type) ? s.type : 'oficio');
    // Precargado con lo que pidió quien sugirió: la app ahora deja marcar una
    // segunda lista al enviar.
    setExtras(Array.isArray(s.tipos)
      ? s.tipos.filter((t) => t !== s.type && TIPOS_PROFESIONAL.some((x) => x.key === t))
      : []);
    setTitulo(s.name || '');
    setClave(claveDesde(s.name || ''));
    setSeccion(s.seccion || '');
    setSeccionNueva(!!s.seccionNueva);
    setTituloSeccion(s.seccionNueva || '');
  };

  const resolver = async (datos: any) => {
    setTrabajando(true); setError(null);
    try {
      await httpsCallable(functions, 'resolverSolicitudDeAlta')(datos);
      setAbierta(null);
      await cargar();
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo. Probá de nuevo.'));
    } finally {
      setTrabajando(false);
    }
  };

  const agregar = (id: string) => {
    if (!CLAVE_OK(clave)) {
      setError('La clave lleva sólo minúsculas, números y guión bajo, de 2 a 60 caracteres.');
      return;
    }
    if (!titulo.trim()) { setError('Falta el nombre que se va a mostrar.'); return; }
    if (seccionNueva && !tituloSeccion.trim()) { setError('Falta el nombre de la sección nueva.'); return; }
    const claveSeccion = seccionNueva ? claveDesde(tituloSeccion) : seccion;
    const ok = window.confirm(
      `Agregar "${titulo}" al catálogo.\n\nClave: ${clave}\nListas: ${[tipo, ...extras.filter((t) => t !== tipo)].join(' + ')}\n`
      + (seccionNueva ? `Sección NUEVA: ${tituloSeccion}` : `Sección: ${seccion || '(sin sección)'}`)
      + '\n\nLa clave no se va a poder cambiar después.',
    );
    if (!ok) return;
    resolver({
      id, accion: 'agregar', tipo, key: clave, title: titulo.trim(),
      tipos: Array.from(new Set([tipo, ...extras])),
      rubro: claveSeccion || null,
      rubroNuevoTitulo: seccionNueva ? tituloSeccion.trim() : '',
    });
  };

  const tapar = async (id: string, oculta: boolean) => {
    setTrabajando(true); setError(null);
    try {
      await httpsCallable(functions, 'taparCategoriaDeMarket')({ id, oculta });
      await cargar();
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo. Probá de nuevo.'));
    } finally {
      setTrabajando(false);
    }
  };

  return (
    <section className="admin-card">
      <nav className="ledger-filtros" aria-label="Ámbito">
        {(['profesional', 'market'] as const).map((a) => (
          <button
            key={a}
            type="button"
            className={`ledger-chip${ambito === a ? ' ledger-chip-activo' : ''}`}
            aria-pressed={ambito === a}
            onClick={() => { setAmbito(a); setAbierta(null); }}
          >
            {a === 'profesional' ? 'Profesional' : 'Market'}
          </button>
        ))}
      </nav>

      {/* Los estados son de las solicitudes. En market no hay solicitud: la
          categoría ya está creada y lo único que se decide es si se tapa. */}
      {ambito !== 'market' && (
        <nav className="ledger-filtros" aria-label="Estado">
          {/* "Listo" no es un estado más del pedido: es si todavía hay algo
              que hacer con esto. Una agregada puede seguir abierta porque se
              le preguntó algo a la persona. Y si contesta, vuelve sola a
              Nuevas (30/11/2026). */}
          {([['pending', 'Nuevas'], ['resuelta', 'Agregadas'], ['descartada', 'Descartadas'], ['listo', 'Listo']] as const).map(([k, t]) => (
            <button
              key={k}
              type="button"
              className={`ledger-chip${estado === k ? ' ledger-chip-activo' : ''}`}
              aria-pressed={estado === k}
              onClick={() => { setEstado(k); setAbierta(null); }}
            >
              {t}
            </button>
          ))}
        </nav>
      )}

      {error && <p className="admin-error-inline">{error}</p>}
      {aviso && <p className="admin-sub" role="status">{aviso}</p>}

      {ambito === 'market' ? (
        categorias === null ? <p className="admin-loading">Cargando…</p>
          : categorias.length === 0 ? (
            <p className="admin-sub">
              {textoDeListaVacia(!!error, 'Nadie creó ninguna categoría todavía.', 'las categorías')}
            </p>
          )
            : (
              <>
                <p className="admin-sub">
                  Estas las creó la gente al publicar. Ya están en uso: acá se tapan si no
                  corresponden. Taparlas las saca del selector y de los filtros, y las
                  publicaciones que ya estaban siguen andando.
                </p>
                <ul className="admin-lista">
                  {categorias.map((c) => (
                    <li key={c.id}>
                      <strong>{c.titulo}</strong>{' '}
                      <span className="admin-sub">
                        {c.padre ? `subcategoría de ${c.padre}` : 'categoría'} · {c.clave}
                        {c.oculta ? ' · TAPADA' : ''}
                      </span>{' '}
                      <button type="button" className="btn btn-outline" disabled={trabajando}
                        onClick={() => tapar(c.id, !c.oculta)}>
                        {c.oculta ? 'Destapar' : 'Tapar'}
                      </button>
                      {/* Y contestarle a quien la recomendó, igual que en el
                          celular: taparla sin decir por qué deja a esa persona
                          esperando una categoría que nunca va a aparecer. */}
                      <div style={{ marginTop: 6 }}>
                        <textarea
                          rows={2}
                          maxLength={500}
                          value={mensajes[c.id] || ''}
                          onChange={(e) => setMensajes((m) => ({ ...m, [c.id]: e.target.value }))}
                          placeholder="Mensaje para quien la recomendó…"
                          style={{ width: '100%' }}
                        />
                        <button
                          type="button"
                          className="btn btn-outline"
                          disabled={enviando === c.id || !(mensajes[c.id] || '').trim()}
                          onClick={() => contestar(c.id, c.creadaPor, `Sobre "${c.titulo}"`)}
                        >
                          {enviando === c.id ? 'Enviando…' : 'Enviar el mensaje'}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )
      ) : items === null ? <p className="admin-loading">Cargando…</p>
        : items.length === 0 ? (
          <p className="admin-sub">
            {textoDeListaVacia(!!error, 'No hay nada pendiente acá.', 'las solicitudes')}
          </p>
        )
          : (
            <ul className="admin-lista">
              {items.map((s) => (
                <li key={s.id}>
                  <button type="button" className="ledger-chip" onClick={() => abrir(s)}>
                    <strong>{s.name}</strong>{' '}
                    <span className="admin-sub">
                      {s.type}
                      {s.seccion ? ` · sección pedida: ${s.seccion}` : ''}
                      {s.seccionNueva ? ` · propone sección: ${s.seccionNueva}` : ''}
                    </span>
                  </button>
                  {!!s.notes && <p className="admin-sub">“{s.notes}”</p>}

                  {/* El cuadro se abre en CUALQUIER pestaña (30/11/2026):
                      en "Listo" hay que poder leer la conversación y sacarla
                      de listo. Lo que sigue siendo sólo de "Nuevas" es el
                      formulario para agregar al catálogo, más abajo. */}
                  {abierta === s.id && (
                    <div className="admin-card" style={{ marginTop: 10 }}>
                      {estado === 'pending' && (<>
                      <label>
                        En qué catálogo va
                        <select value={tipo} onChange={(e) => { setTipo(e.target.value); setSeccion(''); }}>
                          {TIPOS_PROFESIONAL.map((t) => (
                            <option key={t.key} value={t.key}>{t.label}</option>
                          ))}
                        </select>
                      </label>

                      {/* Y SI VA EN DOS. Lo que se marque acá se agrega en la
                          MISMA operación y con la MISMA clave. */}
                      <fieldset style={{ border: 0, padding: 0, margin: '8px 0' }}>
                        <legend style={{ fontSize: 13, opacity: 0.8 }}>Y también en (opcional)</legend>
                        {TIPOS_PROFESIONAL.filter((t) => t.key !== tipo).map((t) => (
                          <label key={t.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginRight: 12 }}>
                            <input
                              type="checkbox"
                              checked={extras.includes(t.key)}
                              onChange={(e) => setExtras((v) => (
                                e.target.checked ? [...v, t.key] : v.filter((x) => x !== t.key)
                              ))}
                            />
                            {t.label}
                          </label>
                        ))}
                      </fieldset>

                      <label>
                        Nombre que se muestra
                        <input
                          type="text"
                          value={titulo}
                          onChange={(e) => {
                            setTitulo(e.target.value);
                            if (!CLAVE_OK(clave)) setClave(claveDesde(e.target.value));
                          }}
                        />
                      </label>

                      <label>
                        Clave (no se puede cambiar después)
                        <input type="text" value={clave} onChange={(e) => setClave(e.target.value)} />
                      </label>

                      <label>
                        <input
                          type="checkbox"
                          checked={seccionNueva}
                          onChange={(e) => setSeccionNueva(e.target.checked)}
                        />{' '}
                        La sección no existe, la creo ahora
                      </label>

                      {seccionNueva ? (
                        <label>
                          Nombre de la sección nueva
                          <input
                            type="text"
                            value={tituloSeccion}
                            onChange={(e) => setTituloSeccion(e.target.value)}
                          />
                        </label>
                      ) : (
                        <label>
                          En qué sección
                          <select value={seccion} onChange={(e) => setSeccion(e.target.value)}>
                            <option value="">(sin sección)</option>
                            {(SECCIONES_DEL_CATALOGO[tipo] || []).map((nombre) => (
                              <option key={nombre} value={claveDesde(nombre)}>{nombre}</option>
                            ))}
                          </select>
                        </label>
                      )}

                      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                        <button type="button" className="btn" disabled={trabajando}
                          onClick={() => agregar(s.id)}>
                          Agregar al catálogo
                        </button>
                        <button type="button" className="btn btn-outline" disabled={trabajando}
                          onClick={() => resolver({ id: s.id, accion: 'descartar' })}>
                          Descartar
                        </button>
                      </div>
                      </>)}

                      {/* CONTESTARLE, lo mismo que hace el panel del celular.
                          Va DEBAJO de los dos botones a propósito: lo primero
                          es resolver el alta, y el mensaje es lo que se hace
                          después —o en vez, cuando se descarta y hay que
                          explicar por qué. */}
                      <div style={{ marginTop: 12, borderTop: '1px solid var(--borde, #d8d8d8)', paddingTop: 10 }}>
                        {/* LA CONVERSACIÓN, EN EL MISMO CUADRO (30/11/2026).
                            Sin esto, contestar era escribir a ciegas: no se
                            veía lo que ya se le había dicho ni lo que
                            respondió. */}
                        {(hilos[s.id] || []).length > 0 && (
                          <div style={{ marginBottom: 10 }}>
                            {(hilos[s.id] || []).map((m: any) => (
                              <div
                                key={m.id}
                                className="admin-caso"
                                style={{
                                  marginBottom: 6,
                                  marginLeft: m.deEquipo ? 0 : 28,
                                  marginRight: m.deEquipo ? 28 : 0,
                                }}
                              >
                                <strong>
                                  {m.deEquipo ? 'Vos' : 'Quien lo pidió'}
                                  {m.deEquipo && m.mailMandadoA ? ' · por mail' : ''}
                                </strong>
                                <span className="admin-sub" style={{ display: 'block' }}>{m.cuerpo}</span>
                              </div>
                            ))}
                          </div>
                        )}
                        <label>
                          Contestarle a quien lo pidió
                          <textarea
                            rows={3}
                            maxLength={500}
                            value={mensajes[s.id] || ''}
                            onChange={(e) => setMensajes((m) => ({ ...m, [s.id]: e.target.value }))}
                            placeholder="Lo que le quieras decir…"
                          />
                        </label>
                        <p className="admin-sub">
                          Le llega como notificación, le queda en la app y le va por mail.
                        </p>
                        <button
                          type="button"
                          className="btn btn-outline"
                          disabled={enviando === s.id || !(mensajes[s.id] || '').trim()}
                          onClick={() => contestar(s.id, s.createdByUid, 'Sobre lo que pediste', s.id)}
                        >
                          {enviando === s.id ? 'Enviando…' : 'Enviar el mensaje'}
                        </button>

                        {/* PASAR A LISTO. Aparece cuando hay algo hecho: un
                            mensaje mandado o el alta ya resuelta. Si la
                            persona contesta, se destilda sola. */}
                        {((s.mensajes || 0) > 0 || (hilos[s.id] || []).length > 0 || estado !== 'pending') && (
                          <button
                            type="button"
                            className="btn btn-outline"
                            style={{ marginLeft: 8 }}
                            disabled={trabajando}
                            onClick={() => marcarListo(s.id, !s.listo)}
                          >
                            {s.listo ? 'Sacar de listo' : 'Pasar a listo'}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
    </section>
  );
}
