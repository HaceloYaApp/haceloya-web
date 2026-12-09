# Las diez capturas de esta página

La página ya está escrita y se puede leer sin ellas: cada hueco dice a la vista
qué tiene que mostrar. Para poner una, guardá el archivo acá con el nombre
exacto de la lista y reemplazá el `<div class="hueco">…</div>` por:

```html
<img src="capturas/01-tarjeta-inicio.webp" alt="...">
```

El `alt` no es opcional: la mitad de lo que explica esta página está en las
imágenes, y sin texto alternativo esa mitad no existe para quien no ve.

| Archivo | Qué tiene que mostrar |
|---|---|
| `01-tarjeta-inicio.webp` | La pantalla principal con la tarjeta «¿Querés ofrecer tus servicios?» entera |
| `02-menu-alta.webp` | El menú lateral abierto, con «Convertite en profesional» |
| `03-alta-arriba.webp` | La pantalla del alta desde arriba: título y bajada |
| `04-direcciones.webp` | «Direcciones donde atendés» desplegada |
| `05-tres-bloques.webp` | «Datos profesionales» con los tres bloques cerrados |
| `06-tres-listas.webp` | El primer bloque abierto, con las tres listas cerradas |
| `07-pastillas.webp` | Una lista abierta, con dos o tres pastillas ya elegidas |
| `08-ensenar.webp` | El bloque de enseñar, abierto |
| `09-detalle-por-rubro.webp` | «Por servicio / oficio» con un rubro desplegado y sus campos |
| `10-guardar.webp` | Los dos botones del final: «Guardar» y «Guardar y verificar» |

## Cómo sacarlas

Desde un teléfono con la app instalada (el APK de prueba sirve), captura de
pantalla común. Después conviene convertirlas a webp para que la página no
pese: con una captura de 1080 px de ancho,

```
cwebp -q 80 -resize 680 0 captura.png -o 01-tarjeta-inicio.webp
```

680 px de ancho alcanza: en la página se muestran a 340 px como máximo, así que
el doble cubre las pantallas de alta densidad y nada más.

## OJO CON LO QUE ENTRA EN LA FOTO

Son capturas de una cuenta real. Antes de subirlas, revisar que no se vea:
nombre completo, dirección, teléfono, mail, número de DNI ni matrícula de
nadie. La barra de estado con la hora y la batería no importa; el nombre de la
cuenta arriba del menú, sí.
