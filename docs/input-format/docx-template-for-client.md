# DOCX Template For Client (MVP)

## Objetivo

Definir cómo debe usar el cliente la plantilla DOCX para producir un input compatible con el parser `docx_zip`.

Plantilla oficial en repo:

- `assets/templates/plantilla-cliente-revista-v1.docx`

## Paquete de entrega esperado

El cliente debe entregar un ZIP con:

1. exactamente un archivo `.docx` (contenido editorial)
2. exactamente una carpeta de imágenes (nombre libre, sin nombres mágicos)

Ejemplo:

```text
revista-marzo.zip
├── contenido.docx
└── imagenes/
    ├── portada.jpg
    ├── logo-entidad.png
    ├── equipo-portada.jpg
    ├── evento-1.jpg
    ├── anuncio-a.jpg
    └── anuncio-b.jpg
```

## Marcadores de la plantilla

- Apertura: marcador en verde (ejemplo: `[ARTICULO]`)
- Cierre: marcador en rojo (ejemplo: `[ARTICULO/]`)

Marcadores base documentados para MVP:

- `[PORTADA] ... [PORTADA/]`
- `[SECCION_ARTICULOS] ... [SECCION_ARTICULOS/]`
- `[ARTICULO] ... [ARTICULO/]`
- `[PARRAFO] ... [PARRAFO/]`
- `[INTERTITULO] ... [INTERTITULO/]`
- `[CITA] ... [CITA/]`
- `[CITA_AUTOR] ... [CITA_AUTOR/]`
- `[IMAGEN] ... [IMAGEN/]`
- `[IMAGEN_SRC] ... [IMAGEN_SRC/]`
- `[IMAGEN_PIE] ... [IMAGEN_PIE/]`
- `[SECCION_PUBLICIDAD] ... [SECCION_PUBLICIDAD/]`
- `[PUBLICIDAD layout="ad-single|ad-double|ad-triple"] ... [PUBLICIDAD/]`
- `[AD_ITEM] ... [AD_ITEM/]`
- `[AD_IMAGEN] ... [AD_IMAGEN/]`
- `[AD_LINK] ... [AD_LINK/]`

Marcadores adicionales detectados en la plantilla `v1` (metadatos de revista):

- `[REVISTA_TITULO] ... [REVISTA_TITULO/]`
- `[REVISTA_ISSUE] ... [REVISTA_ISSUE/]`
- `[REVISTA_IDIOMA] ... [REVISTA_IDIOMA/]`
- `[SECCION_TITULO] ... [SECCION_TITULO/]`
- `[PORTADA_SUBTITULO] ... [PORTADA_SUBTITULO/]`
- `[PORTADA_IMAGEN] ... [PORTADA_IMAGEN/]`
- `[PORTADA_LOGO] ... [PORTADA_LOGO/]`
- `[ARTICULO_TITULO] ... [ARTICULO_TITULO/]`
- `[ARTICULO_SUBTITULO] ... [ARTICULO_SUBTITULO/]`
- `[ARTICULO_AUTOR] ... [ARTICULO_AUTOR/]`
- `[ARTICULO_RESUMEN] ... [ARTICULO_RESUMEN/]`
- `[ARTICULO_HERO] ... [ARTICULO_HERO/]`

Reglas:

- Los marcadores deben estar balanceados.
- El parser interpreta los marcadores.
- El renderer nunca interpreta DOCX directamente.

## Bloques MVP soportados

- Portada
- Sección de artículos
- Artículo
- Párrafo
- Intertítulo
- Cita
- Imagen con pie
- Sección de publicidad
- Publicidad `ad-single | ad-double | ad-triple`

## Mapeo de alto nivel al contrato

- `PORTADA` -> `magazine.cover`
- `SECCION_ARTICULOS` -> `sections[]` con `type: "articles"`
- `ARTICULO` -> `Article`
- `PARRAFO | INTERTITULO | CITA | IMAGEN` -> `ArticleBlock`
- `SECCION_PUBLICIDAD` -> `sections[]` con `type: "advertising"`
- `PUBLICIDAD` -> `AdBlock`

## Referencias canónicas

- `docs/input-format/zip-package-spec.md`
- `docs/input-format/docx-format-spec-v2.md`
- `docs/schemas/parser-output-schema.md`
