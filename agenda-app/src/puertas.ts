// ---------------------------------------------------------------------------
// POR QUÉ PUERTA ENTRA CADA LLAMADA (23/12/2026).
//
// ESTE ARCHIVO ESTÁ TRES VECES, IDÉNTICO: functions/src/puertas.ts (servidor),
// src/lib/puertas.ts (app) y agenda-app/src/puertas.ts (web). El que manda es
// el del servidor; tests/unit/puertas.test.ts se pone rojo si se separan.
//
// Google le da a la región 20 procesadores en total, y cada función prendida
// ocupa uno. Con 146 funciones sueltas, 20 personas haciendo cosas distintas
// alcanzaban para que la siguiente llamada rebotara con 503. Entrando todas por
// la misma puerta, comparten los mismos procesos: ocupan 1 o 2 lugares en vez
// de uno cada una, y casi siempre encuentran algo ya prendido en vez de esperar
// los 4 o 5 segundos del arranque.
//
// Una función nueva entra por la puerta de la app sin que haya que hacer nada.
// Sólo se anota acá si es del panel o si necesita algo que la puerta no da.
// ---------------------------------------------------------------------------

export type Puerta = 'puertaDeLaApp' | 'puertaDelPanel';

/**
 * Las que siguen teniendo proceso propio, y no es por costumbre:
 *  - subir archivos carga hasta 8 MB en memoria por llamada. Varias juntas
 *    tirarían el proceso, y con él todo lo que estuviera atendiendo.
 *  - la baja y las exportaciones pueden tardar minutos.
 */
export const CON_FUNCION_PROPIA: readonly string[] = [
  'uploadAvatar', 'uploadCertificateMedia', 'uploadKycMedia', 'uploadPostMedia', 'uploadProposalMedia',
  'deleteAccount', 'exportarEscaneos', 'generarExportacionAhora',
];

/**
 * Las del panel de administración. Van aparte porque recorren colecciones
 * enteras: si una se queda sin memoria, que se caiga el panel y no la app.
 */
export const DEL_PANEL: readonly string[] = [
  'acordarPlazoDeReclamo', 'ajustarSaldoDeAdmin', 'anularCupon', 'bloquearChatDelReclamo',
  'borrarMarcaDeMarket', 'borrarResena', 'buscarCuentaParaSaldo', 'buscarCuentas', 'buscarZona',
  'calificarComoAdmin', 'configDeExportacion', 'contadoresDelDia', 'crearCupon', 'cuantaGenteHay',
  'direccionAproximada', 'editarMarcaDeMarket', 'enviarMensajeDeAdmin', 'escribirEnArrepentimiento',
  'gestionarArrepentimiento', 'grantAdminRole', 'guardarDestinatariosDeExportacion',
  'guardarExencion', 'hablarEnElReclamo', 'listarAdministradores', 'listarApelaciones',
  'listarArrepentimientos', 'listarAuditoria', 'listarBloqueados', 'listarCategoriasDeMarket',
  'listarCupones', 'listarDenuncias', 'listarPedidosDeModoMujer', 'listarReclamos', 'listarRegistro', 'listarSolicitudesDeAlta',
  'listPendingTransferPayments', 'marcarAltaComoLista', 'marcarNovedadVista', 'moderarCuenta',
  'novedadesDelPanel', 'ocultarResena', 'reabrirReclamo', 'reclamoDeConversacion',
  'resolverApelacion', 'resolverDenuncia', 'resolverPedidoDeModoMujer', 'resolverReclamo', 'resolverSolicitudDeAlta',
  'reviewTransferPayment', 'sacarExencion', 'saludDeLosProcesos', 'taparCategoriaDeMarket',
  'usosDeCupon', 'verBloques', 'verConversacionDeAlta', 'verDifusion', 'verExenciones',
  'verificarAMano', 'verMapaDeDensidad', 'verMarketing', 'verOperacion', 'verQueFalta',
  'verTextosCampana',
];

/** Por dónde entra, o null si se la llama directo. */
export function puertaDe(nombre: string): Puerta | null {
  if (CON_FUNCION_PROPIA.includes(nombre)) return null;
  return DEL_PANEL.includes(nombre) ? 'puertaDelPanel' : 'puertaDeLaApp';
}
