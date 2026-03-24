# Protocolo Reutilizable de Exportación PDF (MagazineZip)

Este protocolo define cómo generar PDFs con caracteres Unicode correctos (acentos, símbolos, etc.) y un resultado visual estable.

## Objetivo

- Evitar caracteres corruptos por encoding en PDF.
- Reutilizar el mismo flujo para:
  - documentación (como la guía de plantilla),
  - exportación futura de la revista a PDF.

## Estrategia oficial

1. Partir de una fuente HTML bien maquetada.
2. Renderizar ese HTML en un motor de navegador real (Chrome headless).
3. Exportar a PDF con `--print-to-pdf`.

Este enfoque conserva tipografía, Unicode y estilos CSS con mucha más fiabilidad que generar PDF manual en bajo nivel.

## Scripts del repo

### 1) Conversión genérica HTML -> PDF

```bash
node scripts/html-to-pdf.mjs <input.html> <output.pdf>
```

- Busca Chrome en:
  - `CHROME_PATH`
  - `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`
  - `/Applications/Chromium.app/Contents/MacOS/Chromium`

### 2) Build de plantilla descargable

```bash
node scripts/build-template-package.mjs
```

Hace:

- regenera `Guia_Uso_Plantilla.pdf` desde `Guia_Uso_Plantilla.source.html`;
- recompone `Plantilla_MagazineZip.zip` con contenido limpio (sin fuentes intermedias no deseadas).

## Convenciones recomendadas

- Mantener siempre una fuente editable HTML (`*.source.html`) cuando el artefacto final sea PDF.
- No editar el PDF a mano: regenerarlo desde la fuente.
- Para revista PDF futura:
  1. renderizar HTML final de revista,
  2. exportar con `html-to-pdf.mjs`,
  3. versionar el HTML fuente y el script de build.

## Checklist de calidad PDF

- Acentos y símbolos visibles correctamente.
- Saltos de página y márgenes correctos.
- Contraste y legibilidad en impresión.
- Archivo final reproducible ejecutando script (sin pasos manuales).
