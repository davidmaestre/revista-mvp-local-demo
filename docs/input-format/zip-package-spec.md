# ZIP Package Spec (MVP)

## Estructura esperada

El ZIP de entrada (`docx_zip`) debe contener exactamente:

1. un único archivo `.docx`
2. una única carpeta contenedora de imágenes

Ejemplo:

```text
revista-demo.zip
├── contenido.docx
└── imagenes/
    ├── portada.jpg
    ├── logo.png
    ├── articulo-hero.jpg
    └── anuncio-a.jpg
```

## Reglas de validación de packaging

- paquete vacío -> `ZIP_EMPTY_PACKAGE`
- falta DOCX -> `ZIP_MISSING_DOCX`
- más de un DOCX -> `ZIP_MULTIPLE_DOCX`
- falta carpeta de imágenes -> `ZIP_MISSING_IMAGES_FOLDER`
- más de una carpeta -> `ZIP_MULTIPLE_FOLDERS`

## Criterios de implementación

- sin nombres mágicos para la carpeta de imágenes
- descubrimiento de entradas ordenado y determinista
- `SourcePackage` debe incluir:
  - `discoveredFiles`
  - `docxEntry`
  - `imagesFolderEntry`

## Pipeline

La validación de ZIP ocurre antes del parseo semántico.
Si falla el packaging, `canRender=false` y `magazine` puede ser `null`.
