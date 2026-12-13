# Landing Preciar

Página de presentación de Preciar, la calculadora online y gratuita de costos, precio y punto de equilibrio para emprendedores. Proyecto del Equipo 27 de Innova Lab.

- Página publicada: https://xandcari.github.io/landing-preciar/
- Términos y condiciones: https://xandcari.github.io/landing-preciar/terminos.html
- La app: https://preciar-kappa.vercel.app/calculadora/producto

## Qué hay en el repo

    index.html         la página (HTML, CSS y JS en un solo archivo)
    terminos.html      términos y condiciones (versión preliminar)
    img/  fotos/       imágenes optimizadas (AVIF y WebP)
    server/            servidor básico para revisar la página (opcional)
    .nojekyll          para que GitHub Pages sirva los archivos tal cual

La página es estática: no hay que instalar nada ni hacer build. Para verla basta con abrir `index.html` en el navegador.

## Revisar la página con el servidor

Hace falta Node 18 o superior. No tiene dependencias.

    npm start

Después abrir http://localhost:3000. El formulario para dejar comentarios está en http://localhost:3000/revision.

| Ruta | Qué hace |
|---|---|
| `GET /api/health` | Estado del servidor |
| `POST /api/feedback` | Guarda un comentario (`mensaje` obligatorio; `nombre`, `seccion`, `dispositivo` opcionales) |
| `GET /api/feedback` | Lista los comentarios. Requiere `Authorization: Bearer <REVISION_TOKEN>` |

Variables de entorno (todas opcionales):

- `PORT`: puerto (por defecto 3000).
- `REVISION_TOKEN`: clave para listar los comentarios. Sin ella, el listado queda deshabilitado.
- `DATA_DIR`: carpeta donde se guardan los comentarios (por defecto `server/data`, que no se sube al repo).
- `ALLOWED_ORIGIN`: origen permitido para llamar a la API desde otro sitio.

Ejemplo para ver los comentarios:

    REVISION_TOKEN=una-clave-larga npm start
    curl -H "Authorization: Bearer una-clave-larga" http://localhost:3000/api/feedback

Pruebas automáticas:

    npm test

Qué cuida el servidor: valida y limpia lo que recibe, limita el tamaño del cuerpo (8 KB) y los envíos por minuto, no deja leer nada fuera de la página (ni el código del servidor ni los datos) y escribe el archivo de comentarios de forma atómica. Es una herramienta de revisión, no un backend de producción: no tiene base de datos ni cuentas.

## Publicar en GitHub Pages

En el repositorio: Settings, Pages, "Deploy from a branch", rama `main` y carpeta `/ (root)`. La dirección queda en https://xandcari.github.io/landing-preciar/. Todos los enlaces de la página son relativos, así que funciona en esa subcarpeta.

## Pendientes del equipo

- Cargar los enlaces de las redes sociales en el pie de página (hoy dicen "Próximamente"). En `index.html`, buscar `class="red"` y cambiar cada `<span>` por un `<a href="...">`.
- Revisar el texto de `terminos.html` antes de la publicación definitiva.
- Cuando haya dominio propio, actualizar `canonical`, `og:url`, `og:image` y `twitter:image` en `index.html` y `terminos.html`.
