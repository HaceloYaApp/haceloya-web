# Las capturas de esta página

YA ESTÁN, sacadas el 09/12/2026 del emulador con el APK 1.1.4 (172) y una
cuenta de prueba. Son las doce que usa index.html.

| Archivo | Qué muestra |
|---|---|
| 01-tarjeta-inicio | la tarjeta del inicio, con su cruz nueva |
| 02-menu-alta | el menú con los dos accesos al alta |
| 03-alta-arriba | la pantalla del alta desde arriba |
| 04-direcciones | «Direcciones donde atendés» desplegada |
| 05-tres-bloques | las tres decisiones, cerradas |
| 06-tres-listas | el primer bloque abierto |
| 07-secciones | Servicios / Oficios, con el conteo por sección |
| 08-pastillas | dos oficios elegidos, en negro |
| 09-por-rubro | «Por servicio / oficio» con «2 sin cargar» |
| 10-detalle-de-un-rubro | la ficha de Plomería |
| 11-guardar-gris | Guardar deshabilitado, con el requisito |
| 12-guardar-verde | Guardar habilitado |

## Cómo rehacerlas

Hace falta el emulador de Android andando con el AVD `hacelo_test`, el APK
instalado y la sesión iniciada a mano — el formulario del alta no existe sin
cuenta. Después, cada captura sale con `adb exec-out screencap -p` redirigido
a un archivo.

Para convertirlas se usa Pillow, porque en esta máquina no hay `cwebp`: abrir
la imagen, pasarla a RGB, redimensionarla a 680 px de ancho con LANCZOS y
guardarla como WEBP con `quality=80` y `method=6`.

680 px de ancho: en la página se ven a 300, así que el doble cubre las
pantallas de alta densidad y nada más. Las doce juntas pesan 692 KB.

## EL ALT NO ES OPCIONAL

La mitad de lo que explica esta página está en las imágenes. Cada una lleva un
alt que describe lo que se ve, no «captura de pantalla»: sin eso, esa mitad no
existe para quien no ve.

## OJO CON LO QUE ENTRA EN LA FOTO

Son capturas de una cuenta real. Antes de sumar una nueva, revisar que no se
vea: nombre completo, dirección, teléfono, mail, número de DNI ni matrícula de
nadie. La barra de estado con la hora y la batería no importa; el nombre de la
cuenta arriba del menú, sí.
