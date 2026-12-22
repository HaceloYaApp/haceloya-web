// ---------------------------------------------------------------------------
// UNA COLA QUE SE CORTA TIENE QUE DECIRLO (22/12/2026).
//
// Todas las colas del panel traen una página y nada más: 30 denuncias, 50
// reclamos, 60 asientos de auditoría, 100 apelaciones, 200 arrepentimientos.
// Eso está bien —nadie resuelve 200 cosas de una sentada— pero hasta hoy la
// pantalla mostraba esa página como si fuera todo.
//
// Y el globo de la solapa NO se corta: cuenta con `count()` de Firestore, sin
// tope. O sea que podía decir "45" al lado de una lista de 30, sin que nada
// explicara las otras 15. En una cola de moderación eso no es un detalle de
// presentación: son quince personas esperando una respuesta que nadie iba a
// ver nunca.
//
// No trae la página siguiente a propósito: estas colas se vacían resolviendo,
// no scrolleando, y lo que hay que decir es que la lista está incompleta. El
// día que haga falta paginar de verdad, el backend ya devuelve `hayMas` y
// `porPagina` desde acá.
// ---------------------------------------------------------------------------

/**
 * El aviso de que la lista está cortada, o cadena vacía si no lo está.
 *
 * @param hayMas lo que contestó el backend.
 * @param porPagina cuántas trae una página.
 * @param que qué se está listando, en plural ("denuncias", "reclamos").
 * @returns el texto a mostrar, o '' si no hay nada que avisar.
 */
export function textoDeColaCortada(
  hayMas: boolean | undefined,
  porPagina: number | undefined,
  que: string,
): string {
  if (!hayMas) return '';
  const n = porPagina && porPagina > 0 ? porPagina : null;
  return n ?
    `Se muestran ${n} ${que} y hay más esperando. Resolvé estas y actualizá para ver las que siguen.` :
    `Hay más ${que} de las que entran acá. Resolvé estas y actualizá para ver las que siguen.`;
}
