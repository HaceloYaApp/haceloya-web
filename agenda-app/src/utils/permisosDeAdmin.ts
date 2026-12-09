import { httpsCallable } from 'firebase/functions';
import { functions } from '../firebase';

// ---------------------------------------------------------------------------
// QUÉ PUEDE VER ESTA CUENTA (09/09/2026).
//
// Antes acá había una sola pregunta —`puedeVerElRegistro`, ¿ve la plata?— y con
// ella se decidía si mostrar el botón "Administración" ENTERO. Los permisos
// dejaron de ser un sí/no el 08/09/2026: hoy se tildan por separado
// (moderación, mujer a mujer, resumen, o todo), y con la pregunta vieja dar un
// acceso parcial equivalía a no dar nada — la web escondía la puerta y la app
// la abría para después decir "No tenés acceso a esta pantalla".
//
// El backend contesta sobre QUIEN LLAMA, no sobre terceros: no publica quién es
// administrador, que es el motivo por el que esto se pregunta en vez de llevar
// una lista acá (este repositorio es público, hallazgos H-W1-08 / H-W1-09).
//
// Es la misma lectura que hace la app en src/utils/permisosDeAdmin.ts. Si se
// agrega un permiso, va en los tres lados: acá, allá y en
// functions/src/adminGuard.ts, que es el que manda.
// ---------------------------------------------------------------------------

export type PermisosDeAdmin = {
  /** Ve todo y reparte accesos. */
  admin: boolean;
  moderacion: boolean;
  mujer: boolean;
  resumen: boolean;
  /**
   * De dónde viene la gente: los escaneos de los QR impresos.
   *
   * Va suelto y no colgado de `resumen`: es el permiso más chico de todos —no
   * muestra ni una operación, ni un peso, ni el dato de nadie— así que es
   * justamente el que conviene poder dar solo.
   */
  marketing: boolean;
  /**
   * Darle (o sacarle) saldo a favor a una cuenta.
   *
   * NO lo implica `resumen`, y es la diferencia con `marketing`: aquél cuelga
   * del registro porque es un subconjunto de MIRAR cómo va el negocio. Esto
   * mueve plata que la persona puede gastar, así que se tilda aparte.
   */
  saldo: boolean;
  /** Si tiene alguno: entra al panel. */
  alguno: boolean;
};

export const SIN_PERMISOS: PermisosDeAdmin = {
  admin: false, moderacion: false, mujer: false, resumen: false,
  marketing: false, saldo: false, alguno: false,
};

/**
 * Los permisos de la cuenta con sesión iniciada.
 *
 * "NO SE PUDO PREGUNTAR" NO ES "NO SOS ADMIN" (10/09/2026).
 *
 * Antes el `catch` devolvía `SIN_PERMISOS` y listo. O sea que sin red, con App
 * Check rechazando el token o con la function caída, un administrador entraba a
 * su agenda y el botón de Administración NO ESTABA: sin spinner, sin cartel y
 * sin ninguna diferencia visible con "no sos admin".
 *
 * Es el mismo error que el del 08/09 —la web escondiendo la puerta— pero
 * silencioso en vez de por lógica, y por eso peor: aquél se descubrió porque
 * alguien lo reportó; éste parece que anda.
 *
 * La app no tiene el agujero porque distingue `cargando` de "no sos" y porque
 * tiene el ancla `ADMIN_UIDS`, que funciona sin red. Acá no puede haber ancla
 * —el repo es público— así que lo que la reemplaza es decirlo.
 *
 * Nunca tira: quien llama decide qué hacer con `noSePudoPreguntar`.
 */
export async function misPermisosDeAdmin(): Promise<PermisosDeAdmin & { noSePudoPreguntar?: boolean }> {
  try {
    const r = await httpsCallable(functions, 'misPermisosDeAdmin')({});
    const d = (r.data || {}) as Partial<PermisosDeAdmin>;
    const permisos = {
      admin: d.admin === true,
      moderacion: d.moderacion === true,
      mujer: d.mujer === true,
      resumen: d.resumen === true,
      marketing: d.marketing === true,
      saldo: d.saldo === true,
      alguno: d.alguno === true,
    };
    marcarQueEsDeLaCasa(permisos.alguno);
    return permisos;
  } catch {
    // NO SE TOCA LA MARCA ACÁ. Si no se pudo preguntar, no se sabe si tiene
    // acceso o no, y borrarla por las dudas haría que sus propias visitas
    // vuelvan a contarse justo los días que el backend anda mal.
    return { ...SIN_PERMISOS, noSePudoPreguntar: true };
  }
}

/** La marca que dice "este navegador es de la casa". */
const MARCA_DE_LA_CASA = 'haceloya:de-la-casa';

/**
 * DEJA DICHO QUE ESTE NAVEGADOR ES DE LA CASA (09/12/2026, pedido suyo: "si se
 * entra como admin, que no se cuente como visita a la página").
 *
 * El problema: el contador de visitas de la portada no distingue a nadie, así
 * que cada vez que él abría haceloya.com para mirar algo se sumaba una visita.
 * Con pocas visitas por día, mirar la página diez veces mueve el número más que
 * la campaña entera: el panel terminaba midiéndolo a él.
 *
 * POR QUÉ FUNCIONA CON localStorage Y NO HACE FALTA LOGIN EN LA PORTADA. La
 * portada (haceloya.com/) y el panel (haceloya.com/agenda/) son el MISMO
 * origen, así que comparten localStorage. El panel es el único de los dos que
 * sabe quién entró —ahí hay sesión y el servidor le contesta qué permisos
 * tiene— y la portada, que no puede saberlo, se limita a leer la marca.
 *
 * Es por navegador, no por persona: si abre la portada desde el teléfono sin
 * haber entrado nunca al panel ahí, esa visita se cuenta. Es la contra de no
 * pedir sesión en la portada, y se arregla entrando una vez al panel.
 *
 * Se BORRA cuando el servidor dice que no tiene ningún permiso: si alguna vez
 * se le saca el acceso a una cuenta, su navegador vuelve a contar como el de
 * cualquiera.
 */
function marcarQueEsDeLaCasa(esDeLaCasa: boolean): void {
  try {
    if (esDeLaCasa) localStorage.setItem(MARCA_DE_LA_CASA, '1');
    else localStorage.removeItem(MARCA_DE_LA_CASA);
  } catch {
    // Modo incógnito o storage bloqueado: que no se pueda marcar no puede
    // romper el panel. La consecuencia es sólo que esa visita se cuenta.
  }
}
