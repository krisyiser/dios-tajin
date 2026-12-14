# Dios Tajín en realidad aumentada

Experiencia web para colocar el monolito sobre la lona impresa «Apunta aquí» con la cámara del celular. El modo **Objeto** permite girar la pieza, acercarla e iluminar los relieves. El sitio estático, el modelo 3D y el motor de seguimiento están en `public/`.

## Publicar desde GitHub

1. Sube el contenido de esta carpeta a la raíz del repositorio. `netlify.toml` y `public/` deben quedar al mismo nivel.
2. En Netlify elige **Import an existing project**, selecciona GitHub, el repositorio y la rama que vas a publicar.
3. Deja vacíos el directorio base y el comando de compilación. El directorio de publicación es `public` y ya está declarado en `netlify.toml`.
4. Publica y abre la URL HTTPS que indique Netlify.

[Guía de Netlify para importar un repositorio](https://docs.netlify.com/start/quickstarts/deploy-from-repository/)

## Prueba antes de conectar GitHub

Descomprime el ZIP y arrastra la carpeta `public` a [Netlify Drop](https://app.netlify.com/drop). Si la subida manual se detiene al cargar el modelo de 14,7 MB, usa el despliegue desde GitHub. [Ayuda con la carga manual](https://docs.netlify.com/resources/troubleshooting/error-reference/)

Para revisar el proyecto en una computadora con Python, ejecuta `python -m http.server 8000 --directory public` desde esta carpeta y abre [el visor local](http://localhost:8000/?modo=objeto).

## Carga del modelo

La cámara descarga primero la parte superior y las texturas originales. Cada tramo se mantiene bajo el plano del suelo hasta que sus datos están completos. Los bloques de `public/bloques/` se almacenan en caché por contenido. El modo Objeto usa los mismos bytes y se conserva el GLB como respaldo.

Si se actualiza el GLB con la misma estructura, ejecuta `python tools/pack.py` y publica los bloques y los archivos generados juntos. Con Node 20.19 o posterior, ejecuta `node tests/piedra.mjs`, `node tests/seguimiento.mjs` y `node tests/lona.mjs` para comprobar la reconstrucción sin pérdida y la identificación de ambas lonas.

## Prueba con el celular

1. [Descarga la lona de suelo](https://diostajin.netlify.app/marca-de-suelo.pdf). El PDF vectorial está a tamaño real. Pide corte final de 100 × 100 cm, impresión al 100 % y acabado mate. El círculo centrado mide 100 cm de diámetro y toca los cuatro bordes. El patrón central mide 63 cm de lado. También puedes [imprimir la guía y las 20 hojas carta](https://diostajin.netlify.app/marca-de-suelo-carta.pdf) al 100 % y unirlas por el reverso. La primera versión con el cuadrado de 43,4 cm sigue funcionando. Usa una sola lona a la vez.
2. Fija la lona plana con la flecha hacia el fotógrafo. La pieza emerge en el centro del círculo. Marca la posición del fotógrafo y de la persona para repetir el encuadre.
3. Escanea el QR o [abre la cámara](https://diostajin.netlify.app/). Desde el punto de foto encuadra las cuatro esquinas del cuadrado negro. Para la prueba de campo comienza a 2,5 m horizontales del centro y después prueba a 3 m. En el iPhone, toca **Continuar** y permite el acceso al movimiento. Mantén el celular quieto hasta que termine la animación.
4. Cuando aparezca **Marca a la vista**, levanta el celular desde tu lugar para encuadrar. Mientras se lee la misma marca, la aplicación corrige la posición sin volver a calcular la inclinación ni la escala. Con **Sin lectura de la marca**, puedes tomar la foto desde donde estás. El seguimiento de los desplazamientos es menos preciso al perder la referencia. Si te mueves, vuelve a encuadrar el cuadrado para que la pieza vuelva al centro automáticamente. **Volver a fijar** reinicia la calibración. Sin permiso de movimiento hay que mantener visible la marca.
5. Toca **Tomar foto** y **Guardar foto**. En iPhone también puedes mantener pulsada la imagen. En **Objeto** puedes girar y acercar la pieza.

En una pantalla o una impresión reducida, [abre la prueba en mesa en el teléfono](https://diostajin.netlify.app/?mesa=1). Mide el diámetro exterior del círculo en centímetros tal como se ve en el papel o en la pantalla. Introduce esa medida y no cambies el zoom del PDF durante la prueba. La pieza y la distancia al marcador se ajustan a esa escala solo en esa sesión. El enlace normal y el QR de la lona conservan el diámetro de 100 cm.

El modelo con la base mide aproximadamente 1,13 m en la escena calibrada. Cambiar el tamaño de impresión cambia la escala física representada. La distancia y la altura del teléfono determinan cómo se ve la pieza en la foto.

Para comparar Safari y Brave abre [la prueba con tiempos](https://diostajin.netlify.app/?prueba=1). «Motor» registra el inicio del seguimiento, «Marca» la primera lectura exacta, «Cima» la disponibilidad del primer tramo y «Completo» la de toda la pieza. La mira blanca pasa a ámbar al reconocer el código y a verde con una palomita al confirmar la posición. Los tiempos se cuentan desde la activación tras el permiso de cámara.

Los créditos fotográficos están en `public/creditos.html`. Las licencias de Three.js, del detector js-aruco2 y del motor de seguimiento se incluyen en `public/vendor/`.
