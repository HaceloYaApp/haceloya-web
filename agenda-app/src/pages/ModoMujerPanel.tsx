import { useCallback, useEffect, useState } from 'react';
import { httpsCallable } from '../puerta';
import { functions } from '../firebase';
import { mensajeDeError } from '../utils/erroresDeFirebase';
import { textoDeColaCortada } from '../utils/colaCortada';

// EL MODO MUJER LO APRUEBA UNA PERSONA (23/12/2026).
//
// El sistema lee el DNI pero no sabe si la foto está retocada. No se muestra la
// foto: la app le promete a la gente que nadie del equipo la ve. Se confirma
// hablando. Es la misma pantalla que src/screens/panel/ModoMujer.tsx en la app.

type Pedido = { uid: string; nombre: string; nombreDelDocumento: string; nacimiento: string; pedidoEl: number };
type Contacto = { mail: string; celular: string };

export default function ModoMujerPanel() {
  const [pedidos, setPedidos] = useState<Pedido[] | null>(null);
  const [cortada, setCortada] = useState('');
  const [error, setError] = useState('');
  const [contactos, setContactos] = useState<Record<string, Contacto>>({});
  const [ocupado, setOcupado] = useState('');

  const traer = useCallback(async () => {
    setError('');
    try {
      const r: any = await httpsCallable(functions, 'listarPedidosDeModoMujer')({});
      setPedidos(r?.data?.pedidos || []);
      setCortada(textoDeColaCortada(r?.data?.hayMas, r?.data?.porPagina, 'pedidos'));
    } catch (e) {
      setError(mensajeDeError(e, 'No pudimos leer los pedidos.'));
      setPedidos([]);
    }
  }, []);
  useEffect(() => { void traer(); }, [traer]);

  const hacer = async (p: Pedido, accion: 'contacto' | 'aprobar' | 'rechazar') => {
    if (ocupado) return;
    if (accion === 'aprobar' && !window.confirm(
      `${p.nombre} va a poder entrar en todo lo que es sólo para mujeres.\n\n¿Ya lo confirmaste por videollamada?`,
    )) return;
    if (accion === 'rechazar' && !window.confirm(`No habilitar el modo mujer a ${p.nombre}. Se le avisa. ¿Seguro?`)) return;
    setOcupado(p.uid);
    setError('');
    try {
      const r: any = await httpsCallable(functions, 'resolverPedidoDeModoMujer')({ uid: p.uid, accion });
      if (accion === 'contacto') setContactos((c) => ({ ...c, [p.uid]: r.data }));
      else setPedidos((l) => (l || []).filter((x) => x.uid !== p.uid));
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo.'));
    } finally {
      setOcupado('');
    }
  };

  return (
    <section className="admin-card">
      <h2>Modo mujer por aprobar</h2>
      <p className="admin-sub">
        Su DNI ya pasó la lectura automática, que no distingue una foto retocada. Antes de aprobar,
        hacé una videollamada corta y pedile que muestre el DNI.
      </p>
      {error && <p className="admin-error">{error}</p>}
      {cortada && <p className="admin-sub">{cortada}</p>}
      {pedidos === null ? <p className="admin-loading">Cargando...</p>
        : pedidos.length === 0 ? (error ? null : <p className="admin-sub">No hay nadie esperando.</p>)
          : (
            <ul className="admin-lista">
              {pedidos.map((p) => (
                <li key={p.uid}>
                  <strong>{p.nombre || 'Sin nombre'}</strong>
                  <span className="admin-sub">
                    En el DNI: {p.nombreDelDocumento || 'no se leyó'}{p.nacimiento ? ` · nació el ${p.nacimiento.split('-').reverse().join('/')}` : ''}
                  </span>
                  <span className="admin-sub">
                    Espera desde el {p.pedidoEl ? new Date(p.pedidoEl).toLocaleDateString('es-AR') : '—'}
                  </span>
                  {contactos[p.uid] && (
                    <p className="admin-detalle">
                      {contactos[p.uid].mail || 'Sin mail'} · {contactos[p.uid].celular || 'sin celular confirmado'}
                    </p>
                  )}
                  <div className="admin-acciones">
                    {!contactos[p.uid] && (
                      <button type="button" className="vis-boton" disabled={!!ocupado} onClick={() => void hacer(p, 'contacto')}>
                        Ver cómo contactarla (queda anotado)
                      </button>
                    )}
                    <button type="button" className="vis-boton" disabled={!!ocupado} onClick={() => void hacer(p, 'aprobar')}>Aprobar</button>
                    <button type="button" className="vis-boton" disabled={!!ocupado} onClick={() => void hacer(p, 'rechazar')}>Rechazar</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
    </section>
  );
}
