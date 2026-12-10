# Dios Tajín en realidad aumentada

Experiencia web para colocar el monolito sobre una superficie con la cámara del celular. El modo **Objeto** permite girar la pieza, acercarla e iluminar los relieves. El sitio estático, el modelo 3D y el motor de seguimiento están en `public/`.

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

Abre la dirección HTTPS en el navegador del teléfono y concede los permisos de cámara y movimiento que solicite. Apunta a un suelo plano e iluminado con textura. Acerca y aleja el teléfono suavemente mientras apuntas al mismo detalle en el suelo y mantén la mira estable cuando aparezca **Superficie localizada**. Comprueba que el monolito emerge y que su base sigue en el mismo punto al rodearlo. Toca **Objeto**, gira la pieza y regresa a **Cámara**.

El QR anterior apunta al alojamiento original. Para que los turistas entren directamente en Netlify, genera el QR con la URL definitiva del proyecto o de su dominio personalizado.

Los créditos fotográficos están en `public/creditos.html`. Las licencias de Three.js y del motor de seguimiento se incluyen en `public/vendor/`.

Para comparar Safari y Brave en el iPhone, abre la página con `?prueba=1`. Los tiempos son acumulados desde la activación del seguimiento tras los permisos. «Motor» indica que arrancó la cámara de seguimiento, «Seguimiento» que el motor obtuvo una posición estable y «Suelo» que confirmó la superficie. «Modelo» registra la carga de la pieza por separado. Recarga la página para cada medición.
