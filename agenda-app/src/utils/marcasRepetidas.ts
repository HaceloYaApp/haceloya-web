// ---------------------------------------------------------------------------
// LOS DUPLICADOS MAL ESCRITOS DE MARCA Y MODELO.
//
// Las marcas del market las crea quien publica, sin pasar por revisión: pedirle
// que espere una aprobación para poder decir "Makita" es perderle la
// publicación. El control es posterior, y lo que hay que encontrar es el
// duplicado con un error de tipeo —"Makita" y "Maquita" en la misma lista— sin
// leer trescientos nombres a mano.
//
// Gemelo de `src/utils/marcasRepetidas.ts` en el repo de la app, por
// el mismo motivo que `listaQueFalla.ts` y `colaCortada.ts`: la pantalla del
// celular y la de la compu tienen que marcar lo mismo como sospechoso. Si una
// usara otro umbral, lo que desde la compu salta a la vista desde el teléfono
// no existe.
// ---------------------------------------------------------------------------

/** Sin tildes ni mayúsculas: es como se detecta que dos son casi la misma. */
export const normal = (s: string) => s
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/**
 * Distancia de edición, para marcar los sospechosos de estar repetidos.
 *
 * Corta en 9 cuando los largos difieren por más de 2: no hace falta el número
 * exacto, sólo saber si está por debajo del umbral.
 *
 * @param {string} a el primero.
 * @param {string} b el segundo.
 * @return {number} cuántas letras hay que tocar para pasar de uno al otro.
 */
export function distancia(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length; const n = b.length;
  if (Math.abs(m - n) > 2) return 9;
  const fila = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let previo = fila[0];
    fila[0] = i;
    for (let j = 1; j <= n; j++) {
      const guardado = fila[j];
      fila[j] = a[i - 1] === b[j - 1] ?
        previo :
        1 + Math.min(previo, fila[j], fila[j - 1]);
      previo = guardado;
    }
  }
  return fila[n];
}

/** Lo mínimo que hace falta de una marca para decidir si está repetida. */
export type MarcaComparable = {
  id: string;
  categoria: string;
  titulo: string;
  padre: string;
};

/**
 * Los ids de las que se parecen demasiado a otra del mismo rubro y padre.
 *
 * Se compara DENTRO del mismo rubro y del mismo padre porque las marcas son
 * por rubro: "Fila" de Indumentaria y "Lija" de Herramientas se parecen y no
 * tienen nada que ver.
 *
 * @param {ReadonlyArray} items todas las marcas y modelos.
 * @return {Set} los ids sospechosos.
 */
export function marcasSospechosas(items: ReadonlyArray<MarcaComparable>): Set<string> {
  const marcados = new Set<string>();
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i]; const b = items[j];
      if (a.categoria !== b.categoria || a.padre !== b.padre) continue;
      if (distancia(normal(a.titulo), normal(b.titulo)) <= 2) {
        marcados.add(a.id); marcados.add(b.id);
      }
    }
  }
  return marcados;
}
