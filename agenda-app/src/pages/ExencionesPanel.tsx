import { useCallback, useEffect, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { functions } from '../firebase';
import { mensajeDeError } from '../utils/erroresDeFirebase';
import './VisitasPanel.css';

// CUENTAS SIN COMISIÓN, Y VERIFICAR A MANO (07/12/2026, pedido suyo).
//
// Las dos cosas en la misma pantalla porque se usan en el mismo movimiento: se
// acuerda con alguien que no paga comisión y, de paso, se le da el nivel para
// que pueda publicar sin pelear con el flujo de verificación.
//
// SE CARGA POR MAIL Y NO POR CUENTA, a propósito: así se puede dejar escrito
// ANTES de que la persona se registre, que es justo cuando se acuerda. Por eso
// la lista dice si cada mail ya tiene cuenta o todavía no.
//
// Todo pasa por callables con Admin SDK: la tabla es plata y la verificación
// es identidad, las dos cosas que no se tocan desde el cliente.

type Seccion = 'servicio' | 'turno' | 'actividad' | 'ensenanza' | 'marketplace';

const SECCIONES: Array<{ key: Seccion; label: string; cobra: string }> = [
  { key: 'servicio', label: 'Servicios', cobra: '7 % del profesional' },
  { key: 'turno', label: 'Turnos', cobra: '7 %' },
  { key: 'actividad', label: 'Actividades', cobra: '7 %' },
  { key: 'ensenanza', label: 'Cursos y clases', cobra: '7 % del que enseña' },
  { key: 'marketplace', label: 'Marketplace', cobra: '3,5 % del que vende' },
];

type Fila = {
  email: string;
  secciones: Record<Seccion, boolean>;
  nota: string;
  quien: string;
  cuando: string;
  registrado: boolean;
  uid: string;
};

const vacias = (): Record<Seccion, boolean> => ({
  servicio: false, turno: false, actividad: false, ensenanza: false, marketplace: false,
});

export default function ExencionesPanel() {
  const [solapa, setSolapa] = useState<'cargar' | 'lista'>('cargar');
  const [filas, setFilas] = useState<Fila[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  const [email, setEmail] = useState('');
  const [secciones, setSecciones] = useState<Record<Seccion, boolean>>(vacias());
  const [nota, setNota] = useState('');
  const [guardando, setGuardando] = useState(false);

  const [mail, setMail] = useState(false);
  const [celular, setCelular] = useState(false);
  const [documento, setDocumento] = useState(false);
  const [cara, setCara] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [verificando, setVerificando] = useState(false);

  const traer = useCallback(async () => {
    setCargando(true);
    try {
      const r = await httpsCallable(functions, 'verExenciones')({});
      setFilas(((r.data as { filas?: Fila[] })?.filas || []));
    } catch (e) {
      setError(mensajeDeError(e, 'No pude leer las exenciones.'));
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => { void traer(); }, [traer]);

  const guardar = useCallback(async () => {
    // CONFIRMAR, COMO EN TODO LO QUE REGALA PLATA (22/12/2026).
    //
    // Dar saldo, crear un cupón, aprobar un comprobante y dar acceso de
    // administrador preguntan antes. Esto —decidir que una cuenta no paga
    // comisión— no preguntaba nada: se tildaba una casilla y quedaba hecho.
    // Y acá el error no se ve nunca, porque lo que produce es un cobro que NO
    // ocurre: nadie reclama una comisión que no le cobraron.
    const marcadas = SECCIONES.filter((x) => secciones[x.key]);
    if (marcadas.length > 0 && !window.confirm(
      `${email.trim().toLowerCase()} deja de pagar comisión en:\n\n`
      + marcadas.map((x) => `· ${x.label} (hoy paga ${x.cobra})`).join('\n')
      + '\n\nRige para las operaciones que cierren desde ahora. ¿Seguimos?',
    )) return;
    setGuardando(true); setError(''); setAviso('');
    try {
      const r = await httpsCallable(functions, 'guardarExencion')({ email, secciones, nota });
      const d = r.data as { guardada: boolean; registrado?: boolean };
      setAviso(d.guardada
        ? `Listo. ${d.registrado ? 'La cuenta ya existe, rige desde ahora.' : 'Ese mail todavía no tiene cuenta: va a regir cuando se registre.'}`
        : 'No marcaste ninguna sección, así que la saqué de la lista.');
      if (d.guardada) { setSecciones(vacias()); setNota(''); }
      await traer();
    } catch (e) {
      setError(mensajeDeError(e, 'No pude guardar la exención.'));
    } finally {
      setGuardando(false);
    }
  }, [email, secciones, nota, traer]);

  const verificar = useCallback(async () => {
    // VERIFICAR A MANO ES SALTEARSE LA PRUEBA DE IDENTIDAD (22/12/2026).
    //
    // De todo el panel, es la acción con menos vuelta atrás: una vez que una
    // cuenta figura con el documento verificado, publica, vende y da clases
    // como cualquier otra, y nada en la app dice que ese escalón lo puso una
    // persona y no el OCR. Preguntarlo es barato.
    const pasos = [
      mail && 'el mail', celular && 'el celular',
      documento && 'el documento', cara && 'la cara',
    ].filter(Boolean);
    if (pasos.length > 0 && !window.confirm(
      `Vas a dar por verificado a mano, para ${email.trim().toLowerCase()}:\n\n`
      + pasos.map((p) => `· ${p}`).join('\n')
      + '\n\nEs saltearse la prueba de identidad. Queda anotado con tu nombre'
      + ' en el registro de moderación. ¿Seguimos?',
    )) return;
    setVerificando(true); setError(''); setAviso('');
    try {
      const r = await httpsCallable(functions, 'verificarAMano')({
        email, mail, celular, documento, cara, motivo,
      });
      setAviso(`Verificado a mano: ${(r.data as { pasos: string }).pasos}.`);
      setMail(false); setCelular(false); setDocumento(false); setCara(false); setMotivo('');
    } catch (e) {
      setError(mensajeDeError(e, 'No pude verificar a mano.'));
    } finally {
      setVerificando(false);
    }
  }, [email, mail, celular, documento, cara, motivo]);

  const sacar = useCallback(async (m: string) => {
    if (!window.confirm(`${m} vuelve a pagar comisión en todo. Lo ya devengado no cambia. ¿Seguimos?`)) return;
    setError(''); setAviso('');
    try {
      await httpsCallable(functions, 'sacarExencion')({ email: m });
      setAviso(`Saqué a ${m}. Lo que ya se devengó no cambia.`);
      await traer();
    } catch (e) {
      setError(mensajeDeError(e, 'No pude sacarla.'));
    }
  }, [traer]);

  const mailValido = /^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(email.trim().toLowerCase());

  return (
    <>
      <div className="vis-solapas">
        <button
          type="button"
          className="vis-boton"
          aria-pressed={solapa === 'cargar'}
          onClick={() => setSolapa('cargar')}
        >
          Cargar un mail
        </button>
        <button
          type="button"
          className="vis-boton"
          aria-pressed={solapa === 'lista'}
          onClick={() => setSolapa('lista')}
        >
          Mails cargados ({filas.length})
        </button>
      </div>

      {error ? <p className="admin-error">{error}</p> : null}
      {aviso ? <p className="admin-ok">{aviso}</p> : null}

      {solapa === 'cargar' ? (
        <>
          <div className="admin-card">
            <h2>El mail</h2>
            <p className="admin-sub" style={{ marginTop: 0 }}>
              Se carga por mail y no por cuenta, así se puede dejar escrito <b>antes</b>
              {' '}de que la persona se registre — que es cuando se acuerda. Si todavía
              no tiene cuenta, la exención lo espera.
            </p>
            <input
              className="admin-input"
              type="email"
              inputMode="email"
              autoComplete="off"
              placeholder="alguien@ejemplo.com"
              value={email}
              onChange={(e) => { setEmail(e.target.value); setAviso(''); }}
            />
            {email && !mailValido ? (
              <p className="admin-error-inline">Eso no parece un mail.</p>
            ) : null}
          </div>

          <div className="admin-card">
            <h2>Qué no paga</h2>
            {SECCIONES.map((s) => (
              <label key={s.key} className="vis-check">
                <input
                  type="checkbox"
                  checked={secciones[s.key]}
                  onChange={(e) => setSecciones({ ...secciones, [s.key]: e.target.checked })}
                />
                <span>
                  <strong>{s.label}</strong>
                  <span className="admin-sub"> · hoy cobra {s.cobra}</span>
                </span>
              </label>
            ))}
            {/* LO QUE NO ESTÁ Y POR QUÉ. Oferta laboral no cobra comisión hoy
                —workOffers.ts escribe 0 siempre— así que un check ahí quedaría
                prendido sin cambiar un peso, que es peor que no tenerlo. */}
            <p className="admin-sub" style={{ marginTop: 10 }}>
              <b>Oferta laboral no está en la lista porque ya es gratis</b>: hoy no
              cobra comisión para nadie. Si algún día cobra, se suma acá.
            </p>

            <label className="admin-label" style={{ marginTop: 12 }}>
              Por qué (queda guardado)
              <input
                className="admin-input"
                value={nota}
                maxLength={300}
                placeholder="Acuerdo con el instituto, prueba, devolución…"
                onChange={(e) => setNota(e.target.value)}
              />
            </label>

            <div className="admin-acciones">
              <button
                type="button"
                className="vis-boton"
                disabled={!mailValido || guardando}
                onClick={() => void guardar()}
              >
                {guardando ? 'Guardando…' : 'Guardar'}
              </button>
            </div>
            <p className="admin-sub" style={{ marginTop: 10 }}>
              <b>No es retroactiva.</b> Cada operación congela si pagó o no en el
              momento en que se cerró, así que esto vale de acá en adelante. Para
              perdonar algo ya devengado está el ajuste de saldo, que queda con nombre.
            </p>
          </div>

          <div className="admin-card">
            <h2>Verificar a mano</h2>
            <p className="admin-sub" style={{ marginTop: 0 }}>
              Para el mismo mail de arriba. Se marcan los <b>pasos</b>, no el número:
              el nivel sale de ellos. Es sólo hacia arriba — para sacarle la
              verificación a alguien está moderación.
            </p>
            {[
              ['Mail confirmado', mail, setMail, 'Escalón 1. Vive en la cuenta, no en el perfil.'],
              ['Celular confirmado', celular, setCelular, 'Escalón 2.'],
              ['Documento verificado', documento, setDocumento, 'Escalón 3.'],
              ['Cara verificada', cara, setCara, 'Escalón 4.'],
            ].map(([label, valor, set, ayuda]) => (
              <label key={String(label)} className="vis-check">
                <input
                  type="checkbox"
                  checked={valor as boolean}
                  onChange={(e) => (set as (v: boolean) => void)(e.target.checked)}
                />
                <span>
                  <strong>{String(label)}</strong>
                  <span className="admin-sub"> · {String(ayuda)}</span>
                </span>
              </label>
            ))}
            <label className="admin-label" style={{ marginTop: 12 }}>
              Por qué la verificás a mano (obligatorio)
              <input
                className="admin-input"
                value={motivo}
                maxLength={300}
                placeholder="Vi el DNI en persona, mandó la foto por mail…"
                onChange={(e) => setMotivo(e.target.value)}
              />
            </label>
            <div className="admin-acciones">
              <button
                type="button"
                className="vis-boton"
                disabled={!mailValido || !motivo.trim() || verificando
                  || !(mail || celular || documento || cara)}
                onClick={() => void verificar()}
              >
                {verificando ? 'Verificando…' : 'Verificar a mano'}
              </button>
            </div>
            <p className="admin-sub" style={{ marginTop: 10 }}>
              Verificar a mano es saltearse la prueba. Sin el motivo escrito, en tres
              meses nadie va a poder decir por qué esta cuenta está verificada — por
              eso es obligatorio y queda en la auditoría con tu uid.
            </p>
          </div>
        </>
      ) : (
        <div className="admin-card">
          <h2>Los mails cargados</h2>
          {cargando ? <p className="admin-loading">Cargando…</p> : null}
          {!cargando && !filas.length ? (
            <p className="admin-sub">Todavía no hay ninguno.</p>
          ) : null}
          <ul className="admin-lista">
            {filas.map((f) => (
              <li key={f.email}>
                <strong>{f.email}</strong>
                <span className="admin-sub">
                  {SECCIONES.filter((s) => f.secciones[s.key]).map((s) => s.label).join(' · ') || 'ninguna'}
                </span>
                <span className="admin-sub">
                  {f.registrado ? 'Ya tiene cuenta' : 'Todavía sin cuenta: lo espera'}
                  {f.nota ? ` · ${f.nota}` : ''}
                  {f.cuando ? ` · ${new Date(f.cuando).toLocaleDateString('es-AR')}` : ''}
                </span>
                <div className="admin-acciones">
                  <button type="button" className="vis-boton" onClick={() => void sacar(f.email)}>
                    Sacar
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <p className="admin-sub" style={{ marginTop: 10 }}>
            Sacar a alguien no le devuelve lo ya cobrado ni le cobra lo ya perdonado:
            cada operación quedó congelada como se cerró.
          </p>
        </div>
      )}
    </>
  );
}
