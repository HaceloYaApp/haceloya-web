import { httpsCallable as delSdk, type Functions, type HttpsCallableOptions } from 'firebase/functions';
import { puertaDe } from './puertas';

/**
 * Llama a una función del servidor. Se usa igual que la del SDK.
 *
 * TODA LA WEB LLAMA POR ACÁ, no por la del SDK (23/12/2026): casi todas las
 * funciones entran por una puerta común en vez de tener un proceso cada una.
 * El porqué está en puertas.ts. Es la misma que usa la app (src/lib/puerta.ts).
 */
export function httpsCallable<Pedido = any, Respuesta = any>(
  functions: Functions,
  nombre: string,
  opciones?: HttpsCallableOptions,
): (datos?: Pedido) => Promise<{ data: Respuesta }> {
  const puerta = puertaDe(nombre);
  const llamar = delSdk<any, Respuesta>(functions, puerta || nombre, opciones);
  return (datos) => (puerta ? llamar({ funcion: nombre, datos: datos ?? null }) : llamar(datos));
}
