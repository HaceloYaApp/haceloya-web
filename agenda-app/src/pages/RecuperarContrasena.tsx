import React, { useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { functions } from '../firebase';
import { mensajeDeError } from '../utils/erroresDeFirebase';

// CUÁNTO SE ESPERA ANTES DE DARLO POR PERDIDO.
//
// Antes de llamar al servidor, Firebase le pide un token al control antirobots
// de Google (App Check). Si el navegador lo bloquea —un bloqueador de
// publicidad alcanza— esa espera no termina NUNCA y no tira ningún error: la
// pantalla quedaba en "Enviando…" para siempre.
const ESPERA_MAXIMA_MS = 20_000;

function sinRespuesta(): Promise<'sin-respuesta'> {
  return new Promise((resolver) => { setTimeout(() => resolver('sin-respuesta'), ESPERA_MAXIMA_MS); });
}

/**
 * RECUPERAR LA CONTRASEÑA, EN SU PROPIA PANTALLA (23/12/2026, pedido suyo).
 *
 * Antes era un enlace que mandaba el mail en el acto, usando lo que hubiera en
 * el campo de ingreso. Fallaba de dos maneras: nadie explicaba que primero
 * había que escribir el mail ahí, y mientras el servidor trabajaba —unos tres
 * segundos— la pantalla no cambiaba, así que parecía que el botón no andaba.
 * El segundo toque caía en el freno de "esperá unos segundos".
 *
 * El mail lo manda el mismo callable que usa la app: con la marca, y con un
 * link a nuestra propia página para elegir la contraseña nueva.
 */
export default function RecuperarContrasena({ emailInicial, onVolver }: {
  emailInicial: string;
  onVolver: () => void;
}) {
  const [email, setEmail] = useState(emailInicial);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  // A quién se le mandó. Vacío = todavía no se mandó nada.
  const [enviadoA, setEnviadoA] = useState('');

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (enviando) return;
    const destino = email.trim();
    setError('');
    setEnviando(true);
    try {
      const pedido = httpsCallable(functions, 'sendCustomPasswordReset')({ email: destino });
      const resultado = await Promise.race([pedido, sinRespuesta()]);
      if (resultado === 'sin-respuesta') {
        // Si el pedido termina fallando más tarde, ya no hay a quién avisarle.
        pedido.catch(() => undefined);
        setError('No tuvimos respuesta. Revisá tu conexión y, si usás un bloqueador de publicidad, desactivalo en esta página y probá de nuevo.');
        return;
      }
      setEnviadoA(destino);
    } catch (err: unknown) {
      setError(mensajeDeError(err, 'No pudimos mandar el mail. Probá de nuevo en unos minutos.'));
    } finally {
      setEnviando(false);
    }
  };

  if (enviadoA) {
    return (
      <div className="login-wrap">
        <div className="login-card" role="status">
          <h1>Revisá tu mail</h1>
          {/* "Si hay una cuenta": el servidor contesta lo mismo exista o no,
              para que nadie pueda averiguar quién está registrado. Decir "te lo
              mandamos" a secas sería mentirle a quien se equivocó de mail. */}
          <p className="login-texto">
            Si hay una cuenta con <strong>{enviadoA}</strong>, te llega un mail con un botón
            para elegir una contraseña nueva.
          </p>
          <p className="login-texto">Puede tardar un par de minutos. Si no lo ves, mirá en spam.</p>
          <button type="button" className="login-principal" onClick={onVolver}>Volver a ingresar</button>
          <button type="button" className="login-link" onClick={() => setEnviadoA('')}>
            No me llegó, probar de nuevo
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={enviar}>
        <h1>Recuperar contraseña</h1>
        <p className="login-sub">
          Escribí el mail de tu cuenta y te mandamos un link para elegir una contraseña nueva.
        </p>

        <label htmlFor="email-recuperar">Email</label>
        <input
          id="email-recuperar"
          type="email"
          autoComplete="email"
          autoFocus
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />

        {error && <p className="login-error" role="alert">{error}</p>}

        <button type="submit" disabled={enviando}>{enviando ? 'Enviando…' : 'Enviarme el link'}</button>
        <button type="button" className="login-link" onClick={onVolver}>Volver a ingresar</button>

        <p className="login-ayuda login-ayuda-aparte">
          Si entrás con Google o con Apple no necesitás contraseña: volvé y usá ese botón.
        </p>
      </form>
    </div>
  );
}
