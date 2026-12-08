// LOS DISCURSOS DE LA PUERTA, editables desde el panel.
//
// Vienen de recorrido/SPEECH.md del repo de las piezas, que es donde se
// pensaron y donde está la explicación de por qué cada uno dice lo que dice.
// Acá viven los textos, porque un discurso que sólo existe en un archivo de la
// computadora no sirve parado en la vereda.
//
// LOS DE ACÁ SON EL PISO, NO LA VERDAD. Lo que se edita en la pestaña
// «Discursos» se guarda en `recorridoSpeech/actual` y pisa a éstos. Si ese
// documento no existe todavía, o si su JSON quedó roto, se vuelve a éstos: un
// discurso vacío en la calle es peor que uno viejo.
//
// La clave de cada uno es la misma CAPA con la que está pintado el punto en el
// plano, así que parado en la puerta no hay nada que elegir y no se puede
// equivocar.

export type Capa = 'c' | 'o' | 'p' | 'd' | 'g';

export type Discurso = {
  /** La letra con la que se lo nombra en SPEECH.md: A, B, C, D, E. */
  letra: string;
  /** A quién se le dice. */
  titulo: string;
  /** La frase corta que aparece en la ficha del plano. */
  gancho: string;
  /** El discurso entero, para leer antes de salir o repasar en el momento. */
  texto: string;
};

export type Speech = {
  entrada: string;
  cierre: string;
  objeciones: string;
  porCapa: Record<Capa, Discurso>;
};

export const SPEECH_POR_OMISION: Speech = {
  entrada:
    '«Hola, ¿cómo andás? Soy Nacho, vivo acá en el barrio. No te vengo a vender '
    + 'nada. Hicimos una app que se llama Hacelo Ya y estamos arrancando por Devoto. '
    + '¿Tenés dos minutos?»\n\n'
    + '"Vivo acá en el barrio" te saca de la fila de los que entran a vender, y es '
    + 'verdad, que es lo que hace que funcione. "No te vengo a vender nada" baja la '
    + 'guardia y es cierto: no le estás cobrando nada a nadie en la puerta. "¿Tenés '
    + 'dos minutos?" es pedir permiso antes de hablar — si dice que no, dejás la '
    + 'calcomanía y te vas, y eso te deja volver.',

  cierre:
    '«Te dejo esto con el código. Si lo escaneás te lleva directo. Y si conocés a '
    + 'alguien del barrio que trabaje de algo y le pueda servir, pasale el dato. '
    + 'Gracias por el tiempo.»\n\n'
    + 'El pedido del final —"si conocés a alguien, pasale el dato"— es el que más '
    + 'rinde de todo el discurso y el que siempre se olvida. El ferretero conoce a '
    + 'treinta plomeros. Vos no.',

  objeciones:
    '«¿Otra app más?»\n'
    + '→ «Sí, hay varias. La diferencia es que ésta arranca por un barrio solo, y es '
    + 'éste. Si funciona acá, es porque la gente de acá la usa.»\n\n'
    + '«¿Cuánto me sale?»\n'
    + '→ «Registrarte y publicar, nada. Cuando concretás un trabajo, la app se queda '
    + 'con una comisión. Si no trabajás, no pagás nada.» Y si insiste, el número: 7 %.\n\n'
    + '«Ya tengo todo el trabajo que puedo»\n'
    + '→ «Mejor. Entonces no te sirve para conseguir trabajo, te sirve para elegirlo: '
    + 'te llegan los pedidos y contestás sólo los que te convienen.»\n\n'
    + '«Ya tengo mi gente de confianza» (la de las inmobiliarias)\n'
    + '→ «Obvio, y no te la cambies. Esto es para el día que tu gente no te atiende y '
    + 'tenés que entregar igual. No viene a reemplazar a nadie, viene a que no te '
    + 'quedes a pie.»\n\n'
    + '«No tengo tiempo / estoy atendiendo»\n'
    + '→ «Sin drama, te dejo esto y paso otro día.» Y te vas. En serio.',

  porCapa: {
    p: {
      letra: 'A',
      titulo: 'Ferretería, corralón, pinturería, maderera, sanitarios',
      gancho:
        'Mientras más plomeros trabajen a cinco cuadras tuyas, más vendés vos. '
        + 'Te dejo calcomanías para el mostrador.',
      texto:
        '«La app conecta al que necesita un arreglo con el que lo sabe hacer, acá '
        + 'cerca. El que no tenía trabajo, empieza a tener. Y el que tiene un trabajo '
        + 'compra los materiales en la ferretería de la cuadra, no en otro lado. '
        + 'Mientras más plomeros y electricistas trabajen a cinco cuadras tuyas, más '
        + 'vendés vos. No te pido nada: te dejo unas calcomanías por si querés '
        + 'ponerlas en el mostrador, y si algún cliente te pregunta por alguien que '
        + 'haga el trabajo, les decís que lo busquen ahí.»\n\n'
        + 'No se le pide que se registre: una ferretería no ofrece un servicio en la '
        + 'app. Se le pide lugar en el mostrador y que repita el nombre. Es el pedido '
        + 'más chico posible y el que más rinde.',
    },
    c: {
      letra: 'B',
      titulo: 'Academia, instituto, escuela de oficio',
      gancho:
        'Les publico el curso gratis y los egresados se registran para que les '
        + 'lleguen pedidos de la zona.',
      texto:
        '«Ustedes forman gente que después tiene que salir a conseguir trabajo sola, '
        + 'y ésa es la parte difícil. Les ofrezco dos cosas, las dos gratis para '
        + 'ustedes: publicarles el curso en la app para que aparezcan primeros cuando '
        + 'alguien busca formación acá cerca, y que sus egresados se registren como '
        + 'profesionales para que les lleguen pedidos de la zona. Si les sirve, '
        + 'armamos algo para cada camada.»\n\n'
        + 'LO QUE NO HAY QUE PROMETER: los cupones por hito no existen todavía en la '
        + 'app — están construidos pero sin desplegar, y no hay noción de alumno ni de '
        + 'etapa. Si lo prometés en diciembre y en marzo no está, perdiste al '
        + 'instituto. Se cuenta como lo que es:\n\n'
        + '«Y hay algo que estamos armando para más adelante: premiar al alumno en '
        + 'cada etapa, no sólo cuando se recibe. Todavía no está, pero si les interesa '
        + 'la idea me gustaría diseñarla con ustedes.»\n\n'
        + 'Eso es mejor que prometerlo: lo convierte en una segunda visita.',
    },
    o: {
      letra: 'C',
      titulo: 'Profesional — servicios, actividades, turnos',
      gancho:
        'Publicás lo que sabés hacer y te llegan pedidos de tu zona. Publicar no '
        + 'cuesta nada; la comisión es sólo cuando el trabajo se concreta.',
      texto:
        '«Publicás lo que sabés hacer y te llegan los pedidos de la gente de acá, de '
        + 'tu zona. Vos mandás tu presupuesto, el cliente elige y arreglan. '
        + 'Registrarte y publicar no cuesta nada; la app cobra una comisión sólo '
        + 'cuando el trabajo se concreta.»\n\n'
        + 'El porcentaje se dice si lo preguntan, y no se esquiva nunca: es 7 % sobre '
        + 'el trabajo concretado. Si te lo preguntan y zafás, el que se entera después '
        + 'cuando ya trabajó es el que te denuncia.',
    },
    d: {
      letra: 'D',
      titulo: 'Inmobiliaria, arquitecto, estudio de diseño',
      gancho:
        'Pedís el presupuesto y te llegan varios, de gente de la zona y con '
        + 'estrellas. A vos no te cuesta nada: paga el que cobra el trabajo.',
      texto:
        'Es la única visita donde no venís a que publiquen: venís a que PIDAN. Una '
        + 'inmobiliaria no ofrece un oficio, lo contrata, y lo contrata todos los '
        + 'meses.\n\n'
        + '«Ustedes necesitan un plomero, un pintor o un electricista todo el tiempo: '
        + 'antes de entregar una propiedad, entre un inquilino y otro, para el '
        + 'certificado. Y seguro tenés tres en el teléfono que a veces no te atienden. '
        + 'Ponés el pedido en la app y te llegan presupuestos de gente de la zona, con '
        + 'las estrellas que les dejaron otros. Elegís el que querés y listo. A '
        + 'ustedes no les cuesta nada: la comisión la paga el que cobra el trabajo, no '
        + 'el que lo pide.»\n\n'
        + 'Y el segundo pedido, que es el que más rinde acá: «si tenés tus pintores y '
        + 'tus plomeros de confianza, decíles que se registren. A vos te conviene que '
        + 'estén adentro: los seguís llamando igual, y además les entra trabajo de '
        + 'otros.»\n\n'
        + 'Al ARQUITECTO se le dice distinto: no es el pedido suelto, es tener un '
        + 'banco de gremios al que recurrir cuando uno le falla en medio de la obra. '
        + '«Cuando te falla un gremio en el medio de la obra, ahí no tenés tiempo de '
        + 'salir a buscar. Tenés la lista de la zona y pedís presupuesto el mismo día.»',
    },
    g: {
      letra: 'E',
      titulo: 'Comercio que no es ninguna de las anteriores',
      gancho: '¿Te molesta si te dejo una calcomanía chiquita? Por si algún cliente pregunta.',
      texto:
        'No hay discurso. Es una pregunta:\n\n'
        + '«¿Te molesta si te dejo una calcomanía chiquita? Es una app del barrio para '
        + 'conseguir plomeros, electricistas, profesores. Por si algún cliente '
        + 'pregunta.»\n\n'
        + 'La calcomanía SE PIDE, NO SE PEGA. Pegarla sin permiso es ensuciar un local '
        + 'ajeno, y al dueño que te agarra lo perdés para siempre — y es justo el que '
        + 'te servía.',
    },
  },
};

export const CAPAS_EN_ORDEN: Capa[] = ['p', 'c', 'o', 'd', 'g'];

/**
 * Lo guardado, completado con lo que falte.
 *
 * Nunca devuelve algo a medias: si el JSON está roto, si le falta una capa o
 * si alguien dejó un texto vacío, gana el de por omisión. En la calle, un
 * discurso vacío es peor que uno viejo.
 */
export function leerSpeech(crudo: unknown): Speech {
  const base = SPEECH_POR_OMISION;
  let d: Partial<Speech> = {};
  try {
    if (typeof crudo === 'string' && crudo.trim()) d = JSON.parse(crudo) as Partial<Speech>;
  } catch { return base; }
  const texto = (v: unknown, x: string) => (typeof v === 'string' && v.trim() ? v : x);
  const porCapa = {} as Record<Capa, Discurso>;
  for (const k of CAPAS_EN_ORDEN) {
    const g = (d.porCapa as Record<string, Partial<Discurso>> | undefined)?.[k] || {};
    porCapa[k] = {
      letra: texto(g.letra, base.porCapa[k].letra),
      titulo: texto(g.titulo, base.porCapa[k].titulo),
      gancho: texto(g.gancho, base.porCapa[k].gancho),
      texto: texto(g.texto, base.porCapa[k].texto),
    };
  }
  return {
    entrada: texto(d.entrada, base.entrada),
    cierre: texto(d.cierre, base.cierre),
    objeciones: texto(d.objeciones, base.objeciones),
    porCapa,
  };
}
