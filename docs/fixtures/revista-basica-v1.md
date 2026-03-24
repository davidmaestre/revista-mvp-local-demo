# Fixture `revista-basica-v1`

## Propósito

`revista-basica-v1` es la fixture de referencia para el happy path mínimo del pipeline DOCX/ZIP de revista.
Sirve para validar un flujo completo y determinista: paquete ZIP -> parseo -> validación -> contrato `ParseResult` -> consumo por renderer.

## Estructura del ZIP

El archivo `fixtures/valid/revista-basica-v1.zip` contiene exactamente:

- `contenido.docx` en la raíz
- una única carpeta de imágenes `imagenes/`

Dentro de `imagenes/`:

- `logo-entidad.png`
- `portada-principal.jpg`
- `articulo-hero.jpg`
- `articulo-equipo.jpg`
- `anuncio-a.jpg`
- `anuncio-b.jpg`

## Assets esperados

Se esperan exactamente 6 assets de imagen, todos resolubles desde `imagenes/`.
El mapeo semántico mínimo cubierto es:

- logo de portada
- imagen de portada
- hero del artículo
- imagen de cuerpo del artículo
- 2 imágenes de publicidad

## Bloques que cubre

La fixture cubre los bloques MVP clave:

- portada con título, subtítulo, logo e imagen
- sección `articles` con un artículo único
- artículo con metadatos (`title`, `subtitle`, `author`, `summary`, `heroImage`)
- cuerpo editorial con `paragraph`, `heading`, `quote`, `image` + `caption`
- hiperenlace inline (`web oficial` -> `https://example.com`) representable en `RichText.spans`
- sección `advertising` con un `ad-double` y dos items con `href`

## Por qué entra en MVP

Esta fixture valida el contrato mínimo que desbloquea trabajo paralelo entre parser y renderer sin depender del layout final.
Permite pruebas manuales y automatizadas sobre un caso pequeño, estable y completo.

## Qué deja fuera

A propósito, no cubre:

- múltiples artículos por sección
- más de una sección editorial de contenido
- tablas, listas o bloques fuera de MVP
- variantes de publicidad distintas de `ad-double`
- reglas avanzadas de maquetación visual
