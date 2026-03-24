#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

FIXTURE_DIR="fixtures/valid/revista-basica-v1"
ZIP_FILE="fixtures/valid/revista-basica-v1.zip"
EXPECTED_JSON="fixtures/expected/revista-basica-v1.parse-result.json"
DOCS_FILE="docs/fixtures/revista-basica-v1.md"

REQUIRED_FILES=(
  "$FIXTURE_DIR/contenido.docx"
  "$FIXTURE_DIR/imagenes/logo-entidad.png"
  "$FIXTURE_DIR/imagenes/portada-principal.jpg"
  "$FIXTURE_DIR/imagenes/articulo-hero.jpg"
  "$FIXTURE_DIR/imagenes/articulo-equipo.jpg"
  "$FIXTURE_DIR/imagenes/anuncio-a.jpg"
  "$FIXTURE_DIR/imagenes/anuncio-b.jpg"
  "$ZIP_FILE"
  "$EXPECTED_JSON"
  "$DOCS_FILE"
)

echo "== Check 1/4: archivos esperados =="
for path in "${REQUIRED_FILES[@]}"; do
  if [[ ! -e "$path" ]]; then
    echo "FAIL falta: $path"
    exit 1
  fi
  echo "OK   $path"
done

echo
echo "== Check 2/4: estructura exacta del ZIP =="
TMP_EXPECTED="$(mktemp)"
TMP_ACTUAL="$(mktemp)"
cleanup_tmp() {
  rm -f "$TMP_EXPECTED" "$TMP_ACTUAL"
}
trap cleanup_tmp EXIT

cat >"$TMP_EXPECTED" <<'EOF'
contenido.docx
imagenes/
imagenes/anuncio-a.jpg
imagenes/anuncio-b.jpg
imagenes/articulo-equipo.jpg
imagenes/articulo-hero.jpg
imagenes/logo-entidad.png
imagenes/portada-principal.jpg
EOF

unzip -Z1 "$ZIP_FILE" | LC_ALL=C sort >"$TMP_ACTUAL"

if ! diff -u "$TMP_EXPECTED" "$TMP_ACTUAL" >/dev/null; then
  echo "FAIL el ZIP no tiene la estructura esperada"
  diff -u "$TMP_EXPECTED" "$TMP_ACTUAL" || true
  exit 1
fi

echo "OK   estructura ZIP válida"

echo
echo "== Check 3/4: contrato clave en parse-result =="
if ! jq -e '
  .schemaVersion == "1.0" and
  .source.inputType == "docx_zip" and
  .validation.isValid == true and
  .validation.canRender == true and
  .magazine.meta.sectionCount == 2 and
  .magazine.meta.articleCount == 1 and
  .magazine.meta.adCount == 1 and
  .magazine.meta.imageCount == 6 and
  any(.magazine.sections[]; .type == "articles") and
  any(.magazine.sections[]; .type == "advertising" and any(.items[]; .layout == "ad-double" and (.items | length) == 2)) and
  any(.magazine.sections[];
    .type == "articles" and any(.items[];
      any(.blocks[];
        .type == "image" and (.caption.rawText == "Equipo durante la sesión de definición del MVP.")
      ) and
      any(.blocks[];
        .type == "paragraph" and any(.content.spans[]; .type == "link" and .text == "web oficial" and .href == "https://example.com")
      )
    )
  )
' "$EXPECTED_JSON" >/dev/null; then
  echo "FAIL el parse-result no cumple checks clave"
  exit 1
fi

echo "OK   parse-result coherente"

echo
echo "== Check 4/4: validación global de fixtures =="
if command -v npm >/dev/null 2>&1 && command -v node >/dev/null 2>&1; then
  npm run validate:fixtures
  echo "OK   validate:fixtures completado"
else
  echo "SKIP node/npm no disponibles en este entorno"
  echo "Para completar este paso, instala Node.js y ejecuta: npm run validate:fixtures"
fi


echo
echo "Resultado: revista-basica-v1 lista para validación manual/automatizada."
