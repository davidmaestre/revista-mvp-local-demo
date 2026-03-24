# Plantilla cliente + ZIP · v1

Este paquete define cómo debe trabajar el cliente y qué debe esperar Codex en el repo.

## Qué incluye

- `plantilla-cliente-revista-v1.docx`  
  Documento editable que el cliente rellena.
- Una carpeta única de imágenes dentro del ZIP, por ejemplo `imagenes/`.

## Estructura esperada del ZIP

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

## Reglas operativas

- Debe existir exactamente un `.docx`.
- Debe existir exactamente una carpeta contenedora de imágenes.
- Todas las referencias de imagen del DOCX deben existir en esa carpeta.
- Cada bloque de publicidad debe incluir imagen + enlace.
- Los marcadores deben estar balanceados.
- El parser interpreta el DOCX y produce `ParseResult`.
- El renderer nunca consume el DOCX directamente; consume el objeto parseado.

## Marcadores de la plantilla

- Apertura: en verde, por ejemplo `[ARTICULO]`
- Cierre: en rojo, por ejemplo `[ARTICULO/]`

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

## Mapeo al contrato del parser

- `PORTADA` → `magazine.cover`
- `SECCION_ARTICULOS` → `sections[]` con `type: "articles"`
- `ARTICULO` → `Article`
- `PARRAFO | INTERTITULO | CITA | IMAGEN` → `ArticleBlock`
- `SECCION_PUBLICIDAD` → `sections[]` con `type: "advertising"`
- `PUBLICIDAD` → `AdBlock`

