import { useCallback, useEffect, useState } from 'react';
import { httpsCallable } from '../puerta';
import { functions } from '../firebase';
import { mensajeDeError } from '../utils/erroresDeFirebase';
import { textoDeColaCortada } from '../utils/colaCortada';
import { textoDeListaVacia } from '../utils/listaQueFalla';

// QUIÉN MIRÓ LOS DATOS DE QUIÉN.
//
// Los accesos se anotaban desde el 17/08 —quién abrió los datos de contacto de
// alguien, quién bloqueó a quién, quién borró qué reseña— pero la colección
// está cerrada a todo el mundo salvo el servidor y no había ningún callable que
// la leyera. Se escribía y no la miraba nadie.
//
// Un registro que nadie puede leer no es un control, es un archivo. Y la
// política de privacidad declara que "cada uno de esos accesos queda
// registrado": eso sólo es cierto cuando alguien lo puede consultar. H-T6-15.

type Asiento = {
  id: string;
  accion: string;
  moderador: string;
  sobreUid: string;
  detalle: string;
  createdAtMillis: number | null;
};

// La misma traducción que usa la app, en `src/utils/auditoriaLegible.ts`. Hay
// un test que compara las dos listas: si acá falta una acción, el panel de la
// web mostraría la clave cruda donde la app muestra una frase.
const ACCION_LEGIBLE: Record<string, string> = {
  ver_datos_de_contacto: 'Miró datos de contacto',
  bloquear: 'Bloqueó la cuenta',
  desbloquear: 'Desbloqueó la cuenta',
  ajustar_duracion: 'Cambió la duración de un bloqueo',
  borrar_strike: 'Borró un strike',
  // Desde el 09/09/2026 una reseña se tapa, no se borra: es reversible,
  // auditable y explicable. La acción vieja sigue acá porque el registro
  // guarda lo que pasó, no lo que hoy se puede hacer.
  borrar_resena: 'Borró una opinión',
  ocultar_resena: 'Tapó una opinión',
  mostrar_resena: 'Volvió a mostrar una opinión',
  dar_acceso: 'Dio acceso al panel',
  sacar_acceso: 'Sacó el acceso al panel',
  exencion_puesta: 'Puso una exención de comisión',
  exencion_sacada: 'Sacó una exención de comisión',
  verificado_a_mano: 'Verificó una cuenta a mano',
  modo_mujer_contacto: 'Miró el contacto para confirmar el modo mujer',
  modo_mujer_aprobar: 'Aprobó el modo mujer',
  modo_mujer_rechazar: 'Rechazó el modo mujer',
  bloqueo_de_cuenta_anterior: 'Volvió alguien que estaba bloqueado: el bloqueo sigue',
};

const nombreDe = (uid: string, nombres: Record<string, string>) => {
  const limpio = (uid || '').trim();
  if (!limpio) return 'alguien';
  return nombres[limpio] || limpio;
};

function describir(a: Asiento, nombres: Record<string, string>): string {
  const quien = nombreDe(a.moderador, nombres);
  // `sobreUid` puede traer VARIOS uid separados por coma: ver una operación
  // devuelve los datos de las dos partes de una sola vez, así que ese acceso es
  // sobre dos personas. Escribirlas a las dos es la diferencia entre un
  // registro y un registro engañoso.
  const sobre = String(a.sobreUid || '').split(',').map((u) => u.trim()).filter(Boolean)
    .map((u) => nombreDe(u, nombres));
  const cuando = a.createdAtMillis ? new Date(a.createdAtMillis).toLocaleString('es-AR') : 'sin fecha';
  if (sobre.length === 0) return `${quien} — ${cuando}`;
  return `${quien} → ${sobre.join(' y ')} — ${cuando}`;
}

export default function AuditoriaPanel() {
  const [items, setItems] = useState<Asiento[] | null>(null);
  // Ver utils/colaCortada.ts. Acá importa distinto que en una cola: esto es
  // el registro que la política de privacidad promete, y mostrar los últimos
  // 60 como si fueran todos es decir que nadie más miró esa cuenta.
  const [cortada, setCortada] = useState('');
  const [nombres, setNombres] = useState<Record<string, string>>({});
  const [filtro, setFiltro] = useState('');
  const [error, setError] = useState('');

  const cargar = useCallback(async (sobreUid?: string) => {
    setItems(null);
    setError('');
    try {
      const r: any = await httpsCallable(functions, 'listarAuditoria')(sobreUid ? { sobreUid } : {});
      setItems(r?.data?.items || []);
      setNombres(r?.data?.nombres || {});
      setCortada(textoDeColaCortada(r?.data?.hayMas, r?.data?.porPagina, 'accesos'));
    } catch (e) {
      setError(mensajeDeError(e, 'No pudimos leer el registro de accesos.'));
      setItems([]);
    }
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  return (
    <section className="admin-card">
      <p className="admin-sub">
        Cada vez que alguien del equipo abre los datos de contacto de una persona, o toma una
        decisión de moderación sobre ella, queda anotado acá: quién, sobre quién y cuándo. Es lo que
        la política de privacidad promete, y sirve para las dos partes — para quien fue moderado y
        para quien tiene que defender una decisión correcta.
      </p>

      <label className="admin-label" htmlFor="auditoria-filtro">Id de una cuenta (opcional)</label>
      <input
        id="auditoria-filtro"
        className="admin-input"
        value={filtro}
        onChange={(e) => setFiltro(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') cargar(filtro.trim() || undefined); }}
        placeholder="Pegá un id para ver sólo lo que le hicieron a esa cuenta"
      />
      <div className="admin-acciones">
        <button type="button" className="btn" onClick={() => cargar(filtro.trim() || undefined)}>Ver</button>
        {!!filtro && (
          <button type="button" className="btn btn-outline" onClick={() => { setFiltro(''); cargar(); }}>
            Ver todo
          </button>
        )}
      </div>

      {!!error && items !== null && items.length > 0 && (
        <p className="admin-error-inline">{error}</p>
      )}
      {!!cortada && <p className="admin-warn">{cortada}</p>}

      {items === null ? (
        <p className="admin-loading">Cargando...</p>
      ) : items.length === 0 ? (
        <p className="admin-sub">
          {/* En un registro de ACCESOS, afirmar "nadie tocó esa cuenta" cuando
              lo que falló fue la lectura es lo contrario del control que
              promete la política de privacidad. Ver utils/listaQueFalla.ts. */}
          {textoDeListaVacia(
            !!error,
            filtro.trim() ?
              'Nadie tocó esa cuenta.' :
              'Todavía no hay nada anotado. Es lo esperable si nadie abrió el panel.',
            'el registro',
          )}
        </p>
      ) : (
        <ul className="admin-lista">
          {items.map((a) => (
            <li key={a.id}>
              <strong>{ACCION_LEGIBLE[a.accion] || a.accion}</strong>
              <span>{describir(a, nombres)}</span>
              {!!a.detalle && <span className="admin-sub">{a.detalle}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
