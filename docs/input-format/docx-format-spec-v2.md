# DOCX Format Spec v2 (MVP)

## Objetivo

Definir el formato editorial que el parser transforma a `ParseResult` para el pipeline local `DOCX/ZIP`.

- Content-driven, no UI-driven.
- Determinista: mismo input produce mismo output.
- Parser y renderer desacoplados.

## Alcance MVP

Elementos soportados:

- portada (`cover`)
- secciones (`articles`, `advertising`)
- artículos
- bloques de artículo: `paragraph`, `heading`, `quote`, `image`
- pie de imagen/caption
- hiperenlaces inline
- publicidad: `ad-single`, `ad-double`, `ad-triple`

## Dialectos de marcadores soportados (compat dual)

El parser MVP soporta dos variantes de marcado y las normaliza al mismo contrato:

1. Dialecto seccional explícito
- `[SECCION type="articles" ...] ... [SECCION/]`
- `[SECCION type="advertising" ...] ... [SECCION/]`
- `[ANUNCIO_ITEM]`, `[ANUNCIO_IMAGEN]`, `[ANUNCIO_HREF]`

2. Dialecto legacy por bloque
- `[SECCION_ARTICULOS] ... [SECCION_ARTICULOS/]`
- `[SECCION_PUBLICIDAD] ... [SECCION_PUBLICIDAD/]`
- `[AD_ITEM]`, `[AD_IMAGEN]`, `[AD_LINK]`

## Marcadores principales

- Revista/portada
  - `[REVISTA] ... [REVISTA/]`
  - `[REVISTA_TITULO] ... [REVISTA_TITULO/]`
  - `[REVISTA_ISSUE] ... [REVISTA_ISSUE/]`
  - `[REVISTA_IDIOMA] ... [REVISTA_IDIOMA/]`
  - `[PORTADA] ... [PORTADA/]`
  - `[PORTADA_TITULO] ... [PORTADA_TITULO/]` (o `REVISTA_TITULO`)
  - `[PORTADA_SUBTITULO] ... [PORTADA_SUBTITULO/]`
  - `[PORTADA_LOGO] ... [PORTADA_LOGO/]`
  - `[PORTADA_IMAGEN] ... [PORTADA_IMAGEN/]`

- Artículos
  - `[ARTICULO] ... [ARTICULO/]`
  - `[ARTICULO_TITULO] ... [ARTICULO_TITULO/]`
  - `[ARTICULO_SUBTITULO] ... [ARTICULO_SUBTITULO/]`
  - `[ARTICULO_AUTOR] ... [ARTICULO_AUTOR/]`
  - `[ARTICULO_RESUMEN] ... [ARTICULO_RESUMEN/]`
  - `[ARTICULO_HERO] ... [ARTICULO_HERO/]`

- Bloques
  - `[PARRAFO] ... [PARRAFO/]` (inline o multilínea)
  - `[INTERTITULO] ... [INTERTITULO/]`
  - `[CITA] ... [CITA/]`
  - `[CITA_AUTOR] ... [CITA_AUTOR/]`
  - Imagen inline: `[IMAGEN] foto.jpg [IMAGEN/]`
  - Imagen contenedor: `[IMAGEN] ... [IMAGEN_SRC] ... [IMAGEN_PIE] ... [IMAGEN/]`
  - Caption alternativo: `[PIE_FOTO] ... [PIE_FOTO/]`

- Links inline
  - `[LINK href="https://..."] texto [LINK/]`
  - `[LINK text="texto" href="https://..."]`

- Publicidad
  - `[PUBLICIDAD layout="ad-single|ad-double|ad-triple"] ... [PUBLICIDAD/]`
  - items y campos con alias `AD_*` y `ANUNCIO_*`

## Reglas operativas

- Marcadores de apertura/cierre deben estar balanceados.
- Campos obligatorios vacíos generan `DOCX_FIELD_MISSING_VALUE`.
- Marcadores inesperados generan `DOCX_MARKER_UNEXPECTED`.
- Marcadores sin cierre generan `DOCX_MARKER_UNCLOSED`.

## Separación de responsabilidades

- Parser: interpreta markup DOCX, normaliza contenido y emite validación.
- Renderer: no lee DOCX/ZIP; solo consume `ParseResult` normalizado.

## Fuera de MVP

- tablas
- listas
- embeds
- TOC
- estilos editoriales avanzados
