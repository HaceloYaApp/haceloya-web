# El recorrido de la app

`recorrido.mp4` — 2:39, 1080×1920, 24 fps, H.264 + AAC, 26 MB, `faststart`.

Sale del master de la campaña:
`publicidad hacelo/videos/videos completos ya listos./recorrido de la app 2m40 - MASTER ProRes 2,7GB.mov`
(ProRes, 2,7 GB — ese archivo NO entra al repo).

`portada.webp` es el cuadro del segundo 8, a 540 px: lo que se ve antes de
tocar play.

## CUATRO TRAMOS ESTÁN BORRONEADOS Y NO ES UN EFECTO

El recorrido se grabó con una cuenta real, y en cuatro momentos la pantalla
muestra datos personales. Están tapados con un desenfoque fuerte:

| Desde | Hasta | Qué tapa |
|---|---|---|
| 79,1 s | 80,7 s | el nombre, en la ficha «Así te ven los profesionales» |
| 101,1 s | 102,7 s | el perfil: nombre, dirección, mail y teléfono |
| 117,2 s | 120,5 s | el mismo perfil, al volver de editarlo |
| 148,0 s | 151,2 s | «la dirección con la que me registré», al publicar un curso |

El cuarto tapa la pantalla entera y no un renglón: ahí el formulario se
desplaza rápido y la dirección cruza de arriba abajo, así que una caja fija en
un renglón la habría dejado pasar.

**Julián Ferreyra no se tapa**: es una de las cuentas sembradas por
`scripts/demo-en-produccion.mjs`, no una persona.

## Cómo se rehace

Si alguna vez se vuelve a exportar desde el master, el desenfoque hay que
volver a ponerlo — el master no lo tiene.

```
ffmpeg -y -i MASTER.mov -filter_complex "\
[0:v]split=5[b][c1][c2][c3][c4];\
[c1]crop=460:140:30:1130,boxblur=30:3[r1];\
[c2]crop=900:400:90:585,boxblur=30:3[r2];\
[c3]crop=900:400:90:585,boxblur=30:3[r3];\
[c4]crop=1000:1570:40:225,boxblur=30:3[r4];\
[b][r1]overlay=30:1130:enable='between(t,79.1,80.7)'[o1];\
[o1][r2]overlay=90:585:enable='between(t,101.1,102.7)'[o2];\
[o2][r3]overlay=90:585:enable='between(t,117.2,120.5)'[o3];\
[o3][r4]overlay=40:225:enable='between(t,148.0,151.2)'[v]" \
 -map "[v]" -map 0:a:0 \
 -c:v libx264 -preset slow -crf 26 -profile:v high -level 4.0 -pix_fmt yuv420p -g 48 \
 -c:a aac -b:a 128k -ac 2 -movflags +faststart recorrido.mp4
```

## Cómo se comprobó

No a ojo. Se sacó un cuadro cada 1/8 de segundo de los 159 (1.277 cuadros),
se le pasó OCR a cada uno y se buscó el nombre, la calle, el mail y el
teléfono: cero apariciones. En los ocho bordes de los cuatro tramos se repitió
cuadro por cuadro a 24 fps (314 cuadros más), por si el desenfoque arrancaba
tarde o terminaba temprano: cero también.

Si se cambia el video, se vuelve a correr. Un recorte de tiempo que entra
medio segundo tarde se ve igual de bien y publica una dirección.

## POR QUÉ NO ARRANCA SOLO

En la página va con `preload="metadata"`: quien no lo toca no se baja los
26 MB. Y tiene sonido, así que arrancarlo solo sería maltratar a quien abre la
página en el colectivo.
