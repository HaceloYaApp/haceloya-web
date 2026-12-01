import { useCallback, useEffect, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { functions } from '../firebase';

// ---------------------------------------------------------------------------
// LAS NOVEDADES DEL DÍA (01/12/2026, pedido suyo).
//
// La primera pantalla del panel: qué pasó hoy, en cualquier sector, lo más
// nuevo arriba. Se toca y lleva al lugar donde se mira o se resuelve; al
// tocarla cambia de color, y se puede volver a marcar como no leída.
//
// "Todos los días a las 2 se borra y empieza de nuevo" no se implementó
// borrando nada: la ventana ES el día operativo, que corta a las 2 de la
// mañana (`inicioDelDiaOperativo`, el mismo corte que ya usan los contadores
// desde el 12/08/2026). Así se reinicia solo y no hay cron ni basura. El
// detalle del porqué está en functions/src/novedadesDelPanel.ts.
//
// LO QUE SE VIO SE GUARDA EN EL SERVIDOR, y no en el navegador: el panel se usa
// desde la web y desde el teléfono, y "ya lo vi" tiene que valer en los dos.
// Guardarlo en localStorage habría sido más fácil y habría dado una lista
// marcada en la compu y limpia en el celular.
// ---------------------------------------------------------------------------

type Novedad = {
  id: string;
  tipo: string;
  titulo: string;
  detalle: string;
  cuandoMillis: number | null;
  destino: { pestana: string; solapa?: string; id?: string };
};

/** El ícono de cada sector. Sin librería: son emojis, como el resto del panel. */
const ICONO: Record<string, string> = {
  denuncia: '⚠️',
  reclamo: '⚖️',
  apelacion: '🙋',
  arrepentimiento: '↩️',
  pago: '💸',
  alta: '📝',
  cuenta: '👤',
  operacion: '📊',
};

const CUANDO = (ms: number | null) => (ms
  ? new Date(ms).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })
  : '—');

export default function NovedadesPanel(
  { onIr }: { onIr: (pestana: string, solapa?: string) => void },
) {
  const [items, setItems] = useState<Novedad[] | null>(null);
  const [vistos, setVistos] = useState<Set<string>>(new Set());
  const [desdeMillis, setDesdeMillis] = useState<number | null>(null);
  const [fallaron, setFallaron] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setError(null);
    try {
      const r: any = await httpsCallable(functions, 'novedadesDelPanel')({});
      setItems(r?.data?.novedades || []);
      setVistos(new Set<string>(r?.data?.vistos || []));
      setDesdeMillis(Number(r?.data?.desdeMillis) || null);
      setFallaron(r?.data?.fallaron || []);
    } catch (e: any) {
      setError(e?.message || 'No se pudieron traer las novedades.');
      setItems([]);
    }
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  // Marcar se dibuja PRIMERO y se guarda después: la lista tiene que responder
  // al toque sin esperar a la red. Si el guardado falla, se vuelve atrás —y se
  // dice, porque una marca que no se guardó reaparece sola en la próxima
  // apertura y eso confunde más que un aviso.
  const marcar = async (id: string, vista: boolean) => {
    const antes = new Set(vistos);
    const ahora = new Set(vistos);
    if (vista) ahora.add(id); else ahora.delete(id);
    setVistos(ahora);
    try {
      await httpsCallable(functions, 'marcarNovedadVista')({ id, vista });
    } catch (e: any) {
      setVistos(antes);
      setError(e?.message || 'No se pudo guardar la marca.');
    }
  };

  const abrir = (n: Novedad) => {
    // Al abrirla queda vista: es el pedido textual ("si se presiona cambie de
    // color para saber que fue visto"). Si ya estaba vista no se vuelve a
    // escribir, para no gastar una llamada por cada vez que se entra.
    if (!vistos.has(n.id)) marcar(n.id, true);
    onIr(n.destino.pestana, n.destino.solapa);
  };

  const sinVer = (items || []).filter((n) => !vistos.has(n.id)).length;

  return (
    <section className="novedades">
      <div className="novedades-encabezado">
        <div>
          <h2 style={{ margin: 0 }}>Novedades del día</h2>
          <p className="agenda-sub" style={{ margin: '4px 0 0' }}>
            {desdeMillis
              ? `Desde las ${new Date(desdeMillis).toLocaleString('es-AR', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}. La lista se reinicia a las 2 de la mañana.`
              : 'La lista se reinicia a las 2 de la mañana.'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {sinVer > 0 && <span className="novedades-pastilla">{sinVer} sin ver</span>}
          <button type="button" className="btn btn-outline" onClick={cargar}>Actualizar</button>
        </div>
      </div>

      {error && <p className="agenda-error">{error}</p>}
      {fallaron.length > 0 && (
        // Un sector que falló se dice, no se calla: una lista corta y una lista
        // incompleta se ven igual, y ahí es donde se pierde algo que había que
        // atender.
        <p className="agenda-error">
          No se pudieron traer: {fallaron.join(', ')}. El resto de la lista está completo.
        </p>
      )}

      {items === null && <p className="agenda-sub">Buscando…</p>}
      {items !== null && items.length === 0 && !error && (
        <p className="agenda-sub">Hoy todavía no pasó nada desde las 2 de la mañana.</p>
      )}

      <ul className="novedades-lista">
        {(items || []).map((n) => {
          const vista = vistos.has(n.id);
          return (
            <li key={n.id} className={`novedad${vista ? ' novedad-vista' : ''}`}>
              <button type="button" className="novedad-abrir" onClick={() => abrir(n)}>
                <span className="novedad-icono" aria-hidden="true">{ICONO[n.tipo] || '•'}</span>
                <span className="novedad-texto">
                  <span className="novedad-titulo">{n.titulo}</span>
                  <span className="novedad-detalle">{n.detalle}</span>
                </span>
                <span className="novedad-hora">{CUANDO(n.cuandoMillis)}</span>
              </button>
              {/* Marcar como no leída va aparte del cuerpo: si fuera el mismo
                  botón, tocar la novedad para abrirla la desmarcaría. */}
              <button
                type="button"
                className="novedad-marca"
                aria-label={vista ? 'Marcar como no leída' : 'Marcar como leída'}
                title={vista ? 'Marcar como no leída' : 'Marcar como leída'}
                onClick={() => marcar(n.id, !vista)}
              >
                {vista ? '↺' : '✓'}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
