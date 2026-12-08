import { useCallback, useEffect, useState } from 'react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { mensajeDeError } from '../utils/erroresDeFirebase';
import {
  CAPAS_EN_ORDEN, SPEECH_POR_OMISION, leerSpeech,
  type Capa, type Speech,
} from '../utils/speechDelRecorrido';
import './VisitasPanel.css';

// QUÉ DECIR EN LA PUERTA, editable (07/12/2026, pedido suyo).
//
// Los discursos vivían sólo en recorrido/SPEECH.md, un archivo de la
// computadora: para cambiar una frase había que abrir el repo, y parado en la
// vereda no se consultaba nunca. Acá se editan desde el teléfono, y lo que se
// guarda es lo que la pestaña Visitas muestra en la ficha de cada local —el
// mismo texto, no una copia que se va separando—.
//
// Se guarda TODO JUNTO en un documento (`recorridoSpeech/actual`) y no uno por
// discurso: son seis textos que se leen y se corrigen de una sentada, y
// partirlo en seis escrituras sólo agregaría formas de que queden a medias.

const COLOR: Record<Capa, string> = {
  c: '#D4A017', o: '#1565C0', p: '#E8590C', d: '#7B3FA0', g: '#9AA0A6',
};

export default function DiscursosPanel() {
  const [speech, setSpeech] = useState<Speech | null>(null);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [sucio, setSucio] = useState(false);
  const [aviso, setAviso] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const s = await getDoc(doc(db, 'recorridoSpeech/actual'));
        if (vivo) setSpeech(leerSpeech(s.data()?.json));
      } catch (e) {
        if (vivo) { setSpeech(SPEECH_POR_OMISION); setError(mensajeDeError(e, 'No pude leer los discursos.')); }
      } finally {
        if (vivo) setCargando(false);
      }
    })();
    return () => { vivo = false; };
  }, []);

  const guardar = useCallback(async () => {
    if (!speech) return;
    setGuardando(true);
    setAviso('');
    setError('');
    try {
      await setDoc(doc(db, 'recorridoSpeech/actual'), {
        json: JSON.stringify(speech),
        cuando: new Date().toISOString(),
        quien: auth.currentUser?.uid ?? '',
      });
      setSucio(false);
      setAviso('Guardado. La pestaña Visitas ya muestra esto.');
    } catch (e) {
      setError(mensajeDeError(e, 'No pude guardar los discursos.'));
    } finally {
      setGuardando(false);
    }
  }, [speech]);

  if (cargando) return <p className="admin-loading">Cargando los discursos…</p>;
  if (!speech) return <p className="admin-error">{error || 'No pude leer los discursos.'}</p>;

  const campo = (
    titulo: string,
    valor: string,
    alto: number,
    cambiar: (v: string) => void,
    ayuda?: string,
    color?: string,
  ) => (
    <div className="admin-card" style={color ? { borderLeft: `5px solid ${color}` } : undefined}>
      <h2>{titulo}</h2>
      {ayuda ? <p className="admin-sub" style={{ marginTop: 0 }}>{ayuda}</p> : null}
      <textarea
        className="vis-texto"
        rows={alto}
        value={valor}
        onChange={(e) => { cambiar(e.target.value); setSucio(true); setAviso(''); }}
      />
    </div>
  );

  const cambiarCapa = (k: Capa, campoDelDiscurso: 'gancho' | 'texto', v: string) =>
    setSpeech({
      ...speech,
      porCapa: { ...speech.porCapa, [k]: { ...speech.porCapa[k], [campoDelDiscurso]: v } },
    });

  return (
    <>
      <p className="admin-sub" style={{ marginBottom: 12 }}>
        Lo que se dice en la puerta. El <b>gancho</b> de cada uno es la frase que
        aparece en la ficha del local cuando lo tocás en el plano de Visitas; el
        texto largo es para leer antes de salir. La estructura no cambia: entrada
        igual para todos, el medio según el local, cierre igual para todos.
      </p>

      <div className="vis-guardar">
        <button type="button" className="vis-boton" onClick={() => void guardar()} disabled={guardando || !sucio}>
          {guardando ? 'Guardando…' : sucio ? 'Guardar los cambios' : 'Sin cambios'}
        </button>
        <button
          type="button"
          className="vis-boton"
          onClick={() => { setSpeech(SPEECH_POR_OMISION); setSucio(true); setAviso(''); }}
        >
          Volver a los originales
        </button>
        {aviso ? <span className="admin-ok">{aviso}</span> : null}
        {sucio ? <span className="admin-warn">Hay cambios sin guardar.</span> : null}
      </div>

      {error ? <p className="admin-error">{error}</p> : null}

      {campo(
        '1 · La entrada (igual siempre)',
        speech.entrada,
        7,
        (v) => setSpeech({ ...speech, entrada: v }),
        'Ocho segundos. Las tres partes hacen falta: que vivís en el barrio, que no '
        + 'venís a vender, y pedir permiso antes de hablar.',
      )}

      <h2 style={{ marginTop: 18 }}>2 · El medio — cinco versiones</h2>
      {CAPAS_EN_ORDEN.map((k) => (
        <div
          key={k}
          className="admin-card"
          style={{ borderLeft: `5px solid ${COLOR[k]}` }}
        >
          <h2>
            {speech.porCapa[k].letra} · {speech.porCapa[k].titulo}
          </h2>
          <p className="admin-sub" style={{ marginTop: 0 }}>
            El gancho: lo que se ve en la ficha del local, en el plano.
          </p>
          <textarea
            className="vis-texto"
            rows={3}
            value={speech.porCapa[k].gancho}
            onChange={(e) => { cambiarCapa(k, 'gancho', e.target.value); setSucio(true); setAviso(''); }}
          />
          <p className="admin-sub" style={{ marginBottom: 4 }}>El discurso entero:</p>
          <textarea
            className="vis-texto"
            rows={9}
            value={speech.porCapa[k].texto}
            onChange={(e) => { cambiarCapa(k, 'texto', e.target.value); setSucio(true); setAviso(''); }}
          />
        </div>
      ))}

      {campo(
        '3 · El cierre (igual siempre)',
        speech.cierre,
        7,
        (v) => setSpeech({ ...speech, cierre: v }),
        'El pedido del final —«si conocés a alguien, pasale el dato»— es el que más '
        + 'rinde y el que siempre se olvida.',
      )}

      {campo(
        'Las objeciones que van a aparecer',
        speech.objeciones,
        16,
        (v) => setSpeech({ ...speech, objeciones: v }),
        'Las respuestas que conviene tener dichas de antes, no improvisadas en la puerta.',
      )}

      <p className="admin-sub" style={{ marginTop: 14 }}>
        La versión larga, con el porqué de cada decisión, vive en
        {' '}<code>recorrido/SPEECH.md</code>. Lo que se edita acá es lo que se usa;
        ese archivo es la explicación.
      </p>
    </>
  );
}
