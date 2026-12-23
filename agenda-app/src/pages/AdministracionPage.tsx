import { useState } from 'react';
import { signOut } from 'firebase/auth';
import { auth } from '../firebase';
import LedgerPage from './LedgerPage';
import ModeracionPage from './ModeracionPage';
import NovedadesPanel from './NovedadesPanel';
import AdminPage from './AdminPage';
import MarketingPanel from './MarketingPanel';
import SaldoPanel from './SaldoPanel';
import CuponesPanel from './CuponesPanel';
import ExencionesPanel from './ExencionesPanel';
import ModoMujerPanel from './ModoMujerPanel';
import type { PermisosDeAdmin } from '../utils/permisosDeAdmin';
import './LedgerPage.css';
import './AdminPage.css';

// TODA LA ADMINISTRACIÓN EN UNA SOLA PANTALLA.
//
// Eran tres botones separados en el encabezado de la agenda —Resumen,
// Moderación, Administradores— y cada uno abría una página entera que tapaba a
// las otras dos. Para pasar de aprobar un pago a mirar el registro había que
// volver a la agenda y entrar por otra puerta.
//
// Son tres caras de la misma tarea, así que ahora son tres pestañas de la misma
// pantalla y se cambia de una a otra sin salir. El botón de la agenda quedó uno
// solo: "Administración".
//
// El orden no es casual. "Moderación" va primera porque es lo único de acá
// donde hay alguien esperando una respuesta; el resumen y los administradores
// se consultan, no urgen.

type Pestana = 'novedades' | 'moderacion' | 'resumen' | 'saldo' | 'marketing'
  | 'exenciones' | 'modo_mujer' | 'administradores';

// CADA PESTAÑA CUELGA DE SU PERMISO (09/09/2026).
//
// Es la misma línea que traza el backend, y tiene que decir lo mismo que la
// app: mostrar una pestaña que el servidor va a rechazar hace que la persona
// vea un error donde tendría que entender que ese acceso no es suyo.
//
// El Resumen lo abre también `mujer`: adentro va a ver una sola sección —la
// suya—, que es exactamente lo que ese permiso otorga.
const PESTANAS: Array<{ key: Pestana; label: string; bajada: string; puede: (p: PermisosDeAdmin) => boolean }> = [
  // LA PRIMERA, Y A PROPÓSITO (01/12/2026, pedido suyo): "una pantalla
  // principal en la sección administración donde me vaya diciendo las
  // notificaciones del día". Entrar al panel y ver qué pasó hoy, sin recorrer
  // sector por sector para enterarse.
  //
  // `puede: (p) => p.alguno` porque cada sector de la lista ya se filtra por su
  // propio permiso adentro del servidor: quien sólo modera entra y ve sus colas
  // y nada de plata. Pedir un permiso acá dejaría afuera a gente que SÍ tiene
  // novedades que atender.
  {
    key: 'novedades',
    label: 'Novedades',
    bajada: 'Qué pasó hoy en el panel. Se reinicia a las 2 de la mañana.',
    puede: (p) => p.alguno,
  },
  {
    key: 'moderacion',
    label: 'Moderación',
    bajada: 'Pagos por aprobar, reclamos, denuncias y cuentas bloqueadas.',
    puede: (p) => p.moderacion || p.resumen,
  },
  {
    key: 'resumen',
    label: 'Resumen',
    bajada: 'El registro de todas las transacciones, por sección.',
    puede: (p) => p.resumen || p.mujer,
  },
  {
    key: 'saldo',
    label: 'Saldo a favor',
    bajada: 'Darle (o sacarle) saldo a favor a una cuenta, y los cupones de descuento.',
    // Su propio permiso, que NO viene con el Resumen: ver el registro es
    // mirar, esto mueve plata. El backend exige lo mismo (exigirSaldo).
    puede: (p) => p.saldo,
  },
  {
    key: 'marketing',
    label: 'Marketing',
    bajada: 'De dónde viene la gente que escanea los QR impresos.',
    // Va suelto: quien mira qué afiche rinde no necesita ver ni una operación
    // ni un peso. `p.marketing` ya incluye a quien tiene resumen.
    puede: (p) => p.marketing,
  },
  // CUENTAS SIN COMISIÓN Y VERIFICACIÓN A MANO (07/12/2026, pedido suyo).
  //
  // Pide `admin` completo y no `saldo`: decidir quién no paga comisión mueve
  // plata, pero verificar a mano es saltearse la prueba de identidad, y eso no
  // se reparte con el permiso de la facturación. El backend exige lo mismo
  // (exigirAdminCompleto).
  {
    key: 'exenciones',
    label: 'Sin comisión',
    bajada: 'Mails que no pagan comisión, y verificar una cuenta a mano.',
    puede: (p) => p.admin,
  },
  {
    key: 'modo_mujer',
    label: 'Modo mujer',
    bajada: 'Quiénes esperan que les habilites el modo mujer.',
    puede: (p) => p.admin,
  },
  {
    key: 'administradores',
    label: 'Administradores',
    bajada: 'Quiénes tienen acceso, cuánta gente hay y si los procesos corren.',
    puede: (p) => p.admin,
  },
];

export default function AdministracionPage(
  { permisos, onBack }: { permisos: PermisosDeAdmin; onBack: () => void },
) {
  const visibles = PESTANAS.filter((p) => p.puede(permisos));
  // Arranca en null y la resuelve `visibles[0]` hasta que se elige una: fijar
  // 'moderacion' de entrada dejaba a quien no la tiene mirando una pestaña
  // vacía. Es el mismo cuidado que en el panel de la app (H-R10-18).
  const [elegida, setElegida] = useState<Pestana | null>(null);
  // Adónde mandó la última novedad tocada. Viaja a la pestaña hija para que
  // abra la solapa de ESE sector y no la primera de su lista.
  const [solapaDestino, setSolapaDestino] = useState<string | null>(null);

  /** Ir a un sector desde Novedades. */
  const irA = (p: string, solapa?: string) => {
    setSolapaDestino(solapa || null);
    setElegida(p as Pestana);
  };
  const pestana: Pestana | null = elegida && visibles.some((p) => p.key === elegida)
    ? elegida
    : (visibles[0]?.key ?? null);
  const actual = visibles.find((p) => p.key === pestana);

  return (
    <div className="admin-page">
      <header className="agenda-header">
        <div>
          <h1>Administración</h1>
          <p className="agenda-sub">{actual?.bajada || 'Tu cuenta no tiene ningún acceso de administración.'}</p>
        </div>
        <div className="agenda-header-actions">
          <button type="button" className="btn btn-outline" onClick={onBack}>← Volver a la agenda</button>
          <button type="button" className="btn btn-outline logout-btn" onClick={() => signOut(auth)}>Salir</button>
        </div>
      </header>

      <div className="hazard-stripe" style={{ marginBottom: 16 }} />

      {/* Las pestañas de primer nivel se ven distintas de las solapas que hay
          adentro de Moderación y del Resumen. Si fueran los mismos chips, dos
          filas seguidas de lo mismo no dejarían ver cuál manda sobre cuál. */}
      <nav className="admin-tabs" aria-label="Secciones de administración">
        {visibles.map((p) => (
          <button
            key={p.key}
            type="button"
            className={`admin-tab${p.key === pestana ? ' admin-tab-activa' : ''}`}
            aria-current={p.key === pestana ? 'page' : undefined}
            onClick={() => setElegida(p.key)}
          >
            {p.label}
          </button>
        ))}
      </nav>

      {/* Montadas y desmontadas a propósito: cada una trae sus datos al
          aparecer, así volver a una pestaña muestra lo de ahora y no lo que
          había cuando se salió. En moderación eso importa — un pago aprobado
          desde otro lado tiene que desaparecer de la cola. */}
      {pestana === 'novedades' && <NovedadesPanel onIr={irA} />}
      {pestana === 'moderacion' && <ModeracionPage permisos={permisos} solapaInicial={solapaDestino} />}
      {/* `solapaInicial` igual que en Moderación: una novedad de una operación
          tiene que abrir la solapa de SU sección y no la primera. */}
      {pestana === 'resumen' && <LedgerPage permisos={permisos} solapaInicial={solapaDestino} />}
      {/* LAS DOS COSAS BAJO LA MISMA PESTAÑA, igual que en el celular: allá
          "Saldo a favor" y "Cupones" son dos píldoras del MISMO grupo
          (ver src/utils/gruposDelPanel.ts en la app). Abrir una sexta
          pestaña acá desarmaría esa correspondencia, que es justo lo que la
          regla de "la web igual que el panel del cel" pide mantener.
          Las dos piden el permiso `saldo`: las dos regalan plata. */}
      {pestana === 'saldo' && <SaldoPanel />}
      {pestana === 'saldo' && <CuponesPanel />}
      {pestana === 'marketing' && <MarketingPanel />}
      {pestana === 'exenciones' && <ExencionesPanel />}
      {pestana === 'modo_mujer' && <ModoMujerPanel />}
      {pestana === 'administradores' && <AdminPage />}
    </div>
  );
}
