# ThumbForge 4K

Aplicación web para crear miniaturas horizontales para vídeos y miniaturas verticales para Shorts de YouTube.

- Genera dos composiciones independientes en resolución 4K.
- Permite elegir textos, colores, tipografías y estilos visuales.
- Funciona localmente en el navegador, sin inteligencia artificial ni bases de datos.
- Exporta las miniaturas en PNG, JPG y WebP.

## Publicar con GitHub Pages

La versión estática preparada para publicar se encuentra en la carpeta `docs`.

1. Abre `Settings` → `Pages` en el repositorio de GitHub.
2. En `Source`, selecciona `Deploy from a branch`.
3. Elige la rama `main` y la carpeta `/docs`.
4. Pulsa `Save`.

Para volver a generar la carpeta `docs` después de modificar la aplicación:

```bash
npm install
npm run build:github
```

## Desarrollo local

Requiere Node.js 22.13 o posterior.

```bash
npm install
npm run dev
```
