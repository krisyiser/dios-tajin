# Dios Tajín en realidad aumentada

Experiencia web para colocar el monolito sobre la señal impresa «Apunta aquí» con la cámara del celular. El modo **Objeto** permite girar la pieza, acercarla e iluminar los relieves. El sitio estático, el modelo 3D y el motor de seguimiento están en `public/`.

## Publicar desde GitHub

1. Sube el contenido de esta carpeta a la raíz del repositorio. `netlify.toml` y `public/` deben quedar al mismo nivel.
2. En Netlify elige **Import an existing project**, selecciona GitHub, el repositorio y la rama que vas a publicar.
3. Deja vacíos el directorio base y el comando de compilación. El directorio de publicación es `public` y ya está declarado en `netlify.toml`.
4. Publica y abre la URL HTTPS que indique Netlify.

[Guía de Netlify para importar un repositorio](https://docs.netlify.com/start/quickstarts/deploy-from-repository/)

## Prueba antes de conectar GitHub

Descomprime el ZIP y arrastra la carpeta `public` a [Netlify Drop](https://app.netlify.com/drop). Si la subida manual se detiene al cargar el modelo de 14,7 MB, usa el despliegue desde GitHub. [Ayuda con la carga manual](https://docs.netlify.com/resources/troubleshooting/error-reference/)

Para revisar el proyecto en una computadora con Python, ejecuta `python -m http.server 8000 --directory public` desde esta carpeta y abre [el visor local](http://localhost:8000/?modo=objeto).

## Prueba con el celular

1. [Descarga la señal de suelo](https://diostajin.netlify.app/marca-de-suelo.pdf) e imprímela en papel carta, a tamaño real (100 %). Mide la barra de control de 5 cm. El marco completo mide 18 × 24 cm.
2. Fija la señal plana al suelo. La cruz marca el centro de la base y la flecha apunta hacia donde mirará el rostro. Para repetir el encuadre, marca también dónde se colocarán el fotógrafo y la persona.
3. Escanea el QR de la hoja o [abre la cámara](https://diostajin.netlify.app/) y concede el permiso. Encuadra la señal completa y mantén la hoja visible mientras emerge la pieza. Al perderla de vista se oculta. Al recuperarla, continúa en su lugar.
4. Toca **Tomar foto** y **Guardar foto**. En iPhone también puedes mantener pulsada la imagen. En **Objeto** puedes girar y acercar la pieza.

El modelo con la base mide aproximadamente 1,13 m en la escena calibrada. Cambiar el tamaño de impresión cambia la escala física representada. La distancia y la altura del teléfono determinan cómo se ve la pieza en la foto.

Para comparar Safari y Brave abre [la prueba con tiempos](https://diostajin.netlify.app/?prueba=1). «Motor» registra el inicio del seguimiento, «Marca» el primer reconocimiento y «Modelo» la carga de la pieza. Los tiempos se cuentan desde la activación tras el permiso de cámara.

Los créditos fotográficos están en `public/creditos.html`. Las licencias de Three.js y del motor de seguimiento se incluyen en `public/vendor/`.
