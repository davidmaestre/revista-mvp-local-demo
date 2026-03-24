"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ParseResult, ValidationIssue } from "@repo/magazine-schema";

type UiStatus = "idle" | "validating" | "invalid" | "valid" | "rendering" | "done";

type AnalyzeResponse = {
  analysisId: string;
  parseResult: ParseResult;
  stats: {
    imageCount: number;
    sectionCount: number;
    articleCount: number;
    adCount: number;
  };
};

type GenerateResponse = {
  analysisId: string;
  previewHtml: string;
  downloadHtml: string;
  filename: string;
};

type ResolvedDropZip = {
  selectedFile: File;
  zipCount: number;
};

type VerdictTone = "success" | "warning" | "error";

const STATUS_LABEL: Record<UiStatus, string> = {
  idle: "Idle",
  validating: "Validating",
  invalid: "Invalid",
  valid: "Valid",
  rendering: "Rendering",
  done: "Done"
};

const VERDICT_UI: Record<VerdictTone, { label: string; textColor: string; bgColor: string }> = {
  success: {
    label: "Sin errores",
    textColor: "#16a34a",
    bgColor: "#16a34a"
  },
  warning: {
    label: "Con alarmas",
    textColor: "#f59e0b",
    bgColor: "#f59e0b"
  },
  error: {
    label: "Error",
    textColor: "#dc2626",
    bgColor: "#dc2626"
  }
};

function issueColor(issue: ValidationIssue["severity"]): string {
  return issue === "error" ? "var(--err)" : "var(--warn)";
}

function validationToneFromParseResult(result: ParseResult | null): VerdictTone {
  if (!result) {
    return "warning";
  }
  if (result.validation.summary.errorCount > 0) {
    return "error";
  }
  if (result.validation.summary.warningCount > 0) {
    return "warning";
  }
  return "success";
}

function toneFromIssueSubset(
  result: ParseResult | null,
  matcher: (issue: ValidationIssue) => boolean
): VerdictTone {
  if (!result) {
    return "warning";
  }
  if (result.validation.errors.some(matcher)) {
    return "error";
  }
  if (result.validation.warnings.some(matcher)) {
    return "warning";
  }
  return "success";
}

function isZipFilename(filename: string): boolean {
  return filename.toLowerCase().endsWith(".zip");
}

function dedupeZipFiles(files: File[]): File[] {
  const out: File[] = [];
  const seen = new Set<string>();

  const sorted = [...files].sort((a, b) => {
    const byName = a.name.localeCompare(b.name);
    if (byName !== 0) {
      return byName;
    }
    if (a.size !== b.size) {
      return a.size - b.size;
    }
    return a.lastModified - b.lastModified;
  });

  for (const file of sorted) {
    const key = `${file.name.toLowerCase()}::${file.size}::${file.lastModified}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push(file);
  }

  return out;
}

function readEntryFile(entry: FileSystemEntry): Promise<File | null> {
  return new Promise((resolve) => {
    if (!entry.isFile) {
      resolve(null);
      return;
    }
    const fileEntry = entry as FileSystemFileEntry;
    fileEntry.file(
      (file) => resolve(file),
      () => resolve(null)
    );
  });
}

function readDirectoryEntries(entry: FileSystemEntry): Promise<FileSystemEntry[]> {
  return new Promise((resolve) => {
    if (!entry.isDirectory) {
      resolve([]);
      return;
    }

    const directoryEntry = entry as FileSystemDirectoryEntry;
    const reader = directoryEntry.createReader();
    const allEntries: FileSystemEntry[] = [];

    const next = () => {
      reader.readEntries(
        (entries) => {
          if (!entries.length) {
            resolve(allEntries);
            return;
          }
          allEntries.push(...entries);
          next();
        },
        () => resolve(allEntries)
      );
    };

    next();
  });
}

async function collectZipFiles(entry: FileSystemEntry): Promise<File[]> {
  if (entry.isFile) {
    const file = await readEntryFile(entry);
    if (file && isZipFilename(file.name)) {
      return [file];
    }
    return [];
  }

  if (!entry.isDirectory) {
    return [];
  }

  const children = (await readDirectoryEntries(entry)).sort((a, b) => a.name.localeCompare(b.name));
  const files: File[] = [];

  for (const child of children) {
    const childZipFiles = await collectZipFiles(child);
    files.push(...childZipFiles);
  }

  return files;
}

async function resolveZipFromDrop(dataTransfer: DataTransfer): Promise<ResolvedDropZip | null> {
  const directFiles = Array.from(dataTransfer.files);
  const directZipFiles = directFiles.filter((file) => isZipFilename(file.name));

  const entryItems = Array.from(dataTransfer.items ?? [])
    .map((item) => {
      const maybeEntry = (item as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntry | null }).webkitGetAsEntry?.();
      return maybeEntry ?? null;
    })
    .filter((entry): entry is FileSystemEntry => entry !== null)
    .sort((a, b) => a.name.localeCompare(b.name));

  const zipFiles: File[] = [];
  if (entryItems.length > 0) {
    for (const entry of entryItems) {
      const found = await collectZipFiles(entry);
      zipFiles.push(...found);
    }
  }

  const merged = dedupeZipFiles([...directZipFiles, ...zipFiles]);
  const first = merged[0];
  if (!first) {
    return null;
  }

  return {
    selectedFile: first,
    zipCount: merged.length
  };
}

export function MvpClient() {
  const [status, setStatus] = useState<UiStatus>("idle");
  const [message, setMessage] = useState<string>("Sube un ZIP para iniciar el análisis.");
  const [analysisId, setAnalysisId] = useState<string | null>(null);
  const [parseResult, setParseResult] = useState<ParseResult | null>(null);
  const [stats, setStats] = useState<AnalyzeResponse["stats"]>({
    imageCount: 0,
    sectionCount: 0,
    articleCount: 0,
    adCount: 0
  });
  const [previewHtml, setPreviewHtml] = useState<string>("");
  const [downloadFilename, setDownloadFilename] = useState<string>("revista.html");
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isGenerated, setIsGenerated] = useState(false);
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);
  const isBusy = status === "validating" || status === "rendering";

  const inputRef = useRef<HTMLInputElement>(null);
  const previewFrameRef = useRef<HTMLIFrameElement>(null);
  const generateSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    return () => {
      if (downloadUrl) {
        URL.revokeObjectURL(downloadUrl);
      }
    };
  }, [downloadUrl]);

  useEffect(() => {
    if (!isPreviewModalOpen) {
      return;
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsPreviewModalOpen(false);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isPreviewModalOpen]);

  const issues = useMemo(() => {
    if (!parseResult) {
      return [] as ValidationIssue[];
    }
    return [...parseResult.validation.errors, ...parseResult.validation.warnings];
  }, [parseResult]);

  const hasUploadedAnyZip = Boolean(parseResult || analysisId);

  const validationTone = useMemo(() => validationToneFromParseResult(parseResult), [parseResult]);
  const validationVerdictUi = VERDICT_UI[validationTone];

  const docxTone: VerdictTone = useMemo(() => {
    if (!parseResult) {
      return "warning";
    }
    const issueTone = toneFromIssueSubset(parseResult, (issue) =>
      ["ZIP_MISSING_DOCX", "ZIP_MULTIPLE_DOCX"].includes(issue.code)
    );
    if (issueTone === "error") {
      return "error";
    }
    return parseResult.source.docxEntry ? issueTone : "error";
  }, [parseResult]);

  const imagesFolderTone: VerdictTone = useMemo(() => {
    if (!parseResult) {
      return "warning";
    }
    const issueTone = toneFromIssueSubset(parseResult, (issue) =>
      ["ZIP_MISSING_IMAGES_FOLDER", "ZIP_MULTIPLE_FOLDERS"].includes(issue.code)
    );
    if (issueTone === "error") {
      return "error";
    }
    return parseResult.source.imagesFolderEntry ? issueTone : "error";
  }, [parseResult]);

  const imageCountTone: VerdictTone = useMemo(() => {
    if (!parseResult) {
      return "warning";
    }
    const issueTone = toneFromIssueSubset(parseResult, (issue) =>
      issue.code.startsWith("ASSET_IMAGE_") || issue.code === "ARTICLE_IMAGE_REF_INVALID" || issue.code === "IMAGE_CAPTION_WITHOUT_IMAGE"
    );
    if (issueTone !== "success") {
      return issueTone;
    }
    return stats.imageCount > 0 ? "success" : "warning";
  }, [parseResult, stats.imageCount]);

  const sectionCountTone: VerdictTone = useMemo(() => {
    if (!parseResult) {
      return "warning";
    }
    const issueTone = toneFromIssueSubset(parseResult, (issue) => issue.code === "MAGAZINE_EMPTY" || issue.code === "SECTION_EMPTY");
    if (issueTone !== "success") {
      return issueTone;
    }
    return stats.sectionCount > 0 ? "success" : "warning";
  }, [parseResult, stats.sectionCount]);

  const articleCountTone: VerdictTone = useMemo(() => {
    if (!parseResult) {
      return "warning";
    }
    const issueTone = toneFromIssueSubset(parseResult, (issue) => issue.code.startsWith("ARTICLE_"));
    if (issueTone !== "success") {
      return issueTone;
    }
    return stats.articleCount > 0 ? "success" : "warning";
  }, [parseResult, stats.articleCount]);

  const adCountTone: VerdictTone = useMemo(() => {
    if (!parseResult) {
      return "warning";
    }
    const issueTone = toneFromIssueSubset(parseResult, (issue) => issue.code.startsWith("AD_"));
    if (issueTone !== "success") {
      return issueTone;
    }
    return "success";
  }, [parseResult]);

  const canRenderTone: VerdictTone = parseResult?.validation.canRender ? "success" : "error";

  const analysisTone: VerdictTone = parseResult
    ? validationTone
    : status === "invalid"
      ? "error"
      : status === "valid" || status === "done"
        ? "success"
        : "warning";
  const analysisVerdictUi = VERDICT_UI[analysisTone];

  function scrollToGenerateSectionIfMobile(): void {
    if (typeof window === "undefined") {
      return;
    }
    const isMobile = window.matchMedia("(max-width: 979px)").matches;
    if (!isMobile) {
      return;
    }
    window.requestAnimationFrame(() => {
      generateSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  async function analyzeFile(file: File, notePrefix?: string): Promise<void> {
    const prefix = notePrefix ? `${notePrefix} ` : "";
    setStatus("validating");
    setMessage(`${prefix}Analizando ${file.name}...`);
    setPreviewHtml("");
    setAnalysisId(null);
    setIsGenerated(false);
    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl);
    }
    setDownloadUrl(null);

    try {
      const formData = new FormData();
      formData.set("file", file);

      const response = await fetch("/api/analyze", {
        method: "POST",
        body: formData
      });

      const payload = (await response.json()) as AnalyzeResponse | { error: string };
      if (!response.ok || "error" in payload) {
        throw new Error("error" in payload ? payload.error : "Error desconocido en analyze");
      }

      setAnalysisId(payload.analysisId);
      setParseResult(payload.parseResult);
      setStats(payload.stats);

      if (payload.parseResult.validation.canRender) {
        setStatus("valid");
        setMessage(`${prefix}Análisis completado. Puedes generar la revista.`);
      } else {
        setStatus("invalid");
        setMessage(`${prefix}El análisis detectó errores bloqueantes.`);
      }
      scrollToGenerateSectionIfMobile();
    } catch (error) {
      setStatus("invalid");
      setMessage(error instanceof Error ? error.message : "No se pudo analizar el ZIP.");
    }
  }

  async function handleGenerate(): Promise<void> {
    if (!analysisId) {
      return;
    }

    setStatus("rendering");
    setMessage("Generando preview y salida final...");

    try {
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ analysisId })
      });

      const payload = (await response.json()) as GenerateResponse | { error: string };
      if (!response.ok || "error" in payload) {
        throw new Error("error" in payload ? payload.error : "Error desconocido en generate");
      }

      setPreviewHtml(payload.previewHtml);
      setDownloadFilename(payload.filename);

      if (downloadUrl) {
        URL.revokeObjectURL(downloadUrl);
      }

      const blob = new Blob([payload.downloadHtml], { type: "text/html;charset=utf-8" });
      setDownloadUrl(URL.createObjectURL(blob));

      setStatus("done");
      setMessage("Revista generada correctamente.");
      setIsGenerated(true);
    } catch (error) {
      setStatus(parseResult?.validation.canRender ? "valid" : "invalid");
      setMessage(error instanceof Error ? error.message : "No se pudo generar la revista.");
    }
  }

  async function handleLoadDemo(): Promise<void> {
    setStatus("validating");
    setMessage("Cargando ZIP demo...");
    setPreviewHtml("");
    setAnalysisId(null);
    setIsGenerated(false);
    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl);
    }
    setDownloadUrl(null);

    try {
      const response = await fetch("/api/analyze/demo", {
        method: "POST"
      });

      const payload = (await response.json()) as AnalyzeResponse | { error: string };
      if (!response.ok || "error" in payload) {
        throw new Error("error" in payload ? payload.error : "Error desconocido en analyze demo");
      }

      setAnalysisId(payload.analysisId);
      setParseResult(payload.parseResult);
      setStats(payload.stats);

      if (payload.parseResult.validation.canRender) {
        setStatus("valid");
        setMessage("Demo cargada. Puedes generar la revista.");
      } else {
        setStatus("invalid");
        setMessage("La demo detectó errores bloqueantes.");
      }
    } catch (error) {
      setStatus("invalid");
      setMessage(error instanceof Error ? error.message : "No se pudo cargar la demo.");
    }
  }

  async function handleDropTransfer(dataTransfer: DataTransfer): Promise<void> {
    const resolved = await resolveZipFromDrop(dataTransfer);
    if (!resolved) {
      setStatus("invalid");
      setMessage("No se encontró ningún .zip en lo que has soltado. Sube un ZIP o una carpeta que lo contenga.");
      return;
    }

    const note =
      resolved.zipCount > 1
        ? `Se detectaron ${resolved.zipCount} ZIPs. Se usa "${resolved.selectedFile.name}" por orden alfabético.`
        : undefined;

    await analyzeFile(resolved.selectedFile, note);
  }

  function handlePrintPdf(): void {
    if (!previewHtml) {
      return;
    }

    const iframe = previewFrameRef.current;
    const frameWindow = iframe?.contentWindow ?? null;
    if (frameWindow) {
      frameWindow.focus();
      frameWindow.print();
      return;
    }

    const popup = window.open("", "_blank", "noopener,noreferrer");
    if (!popup) {
      setMessage("No se pudo abrir la ventana de impresión. Revisa si el navegador bloqueó popups.");
      return;
    }

    popup.document.open();
    popup.document.write(previewHtml);
    popup.document.close();
    popup.focus();
    popup.print();
  }

  function handleOpenPreviewModal(): void {
    if (!previewHtml) {
      return;
    }
    setIsPreviewModalOpen(true);
  }

  function handleClosePreviewModal(): void {
    setIsPreviewModalOpen(false);
  }

  return (
    <main
      style={{
        maxWidth: 1100,
        margin: "0 auto",
        padding: "28px 18px 40px",
        minHeight: "100dvh",
        display: "flex",
        flexDirection: "column"
      }}
    >
      <section
        style={{
          background: "var(--surface)",
          borderRadius: 14,
          padding: "56px 24px",
          boxShadow: "0 10px 24px rgba(0,0,0,.08)",
          marginBottom: 16,
          textAlign: "center"
        }}
      >
        <h1 style={{ margin: 0, lineHeight: 1.1 }}>
          <a href="https://www.linkedin.com/in/davidmaestresimo" target="_blank" rel="noopener noreferrer">
            <img
              className="hero-logo"
              src="/brand/logo-magazinezip.svg"
              alt="Generator Magazine"
              style={{ display: "block", height: "auto", margin: "0 auto" }}
            />
          </a>
        </h1>
        <p style={{ margin: "28px auto 0", color: "var(--muted)", maxWidth: 760 }}>
          Web app local para validar estructura, parsear contenido DOCX y generar una salida renderizada en PDF y HTML de
          una revista digital por medio de origen de carpeta tipo .zip
        </p>
        <a
          href="/downloads/Plantilla_MagazineZip.zip"
          download="Plantilla_MagazineZip.zip"
          style={{
            display: "inline-block",
            marginTop: 24,
            border: "1px solid var(--brand)",
            borderRadius: 10,
            background: "rgba(236, 0, 87, 0.1)",
            color: "var(--brand)",
            padding: "10px 14px",
            textDecoration: "none",
            fontWeight: 400
          }}
        >
          Descargar plantilla
        </a>
      </section>

      <div className="upload-analysis-grid">
        <section
          style={{
            borderRadius: 14,
            padding: 20,
            background: "var(--surface)",
            boxShadow: "0 8px 18px rgba(0,0,0,.06)",
            height: "100%",
            display: "flex",
            flexDirection: "column"
          }}
        >
          <h2 style={{ marginTop: 0 }}>Subir contenidos (.zip)</h2>
          <p style={{ color: "var(--muted)", marginTop: 6, marginBottom: 12 }}>
            Arrastra y suelta un `.zip` (o una carpeta que lo contenga) o selecciónalo manualmente.
          </p>
          <input
            ref={inputRef}
            type="file"
            accept=".zip,application/zip"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) {
                void analyzeFile(file);
              }
              event.currentTarget.value = "";
            }}
            style={{ display: "none" }}
          />
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={handleLoadDemo}
              disabled={isBusy}
              style={{
                border: "1px solid var(--brand)",
                borderRadius: 9,
                background: isBusy ? "#e5e7eb" : "rgba(236, 0, 87, 0.1)",
                color: isBusy ? "#9ca3af" : "var(--brand)",
                padding: "10px 14px",
                cursor: isBusy ? "not-allowed" : "pointer",
                fontWeight: 600
              }}
            >
              Cargar demo
            </button>
          </div>
          <div
            className="upload-dropzone"
            onDragOver={(event) => {
              event.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setIsDragging(false);
              void handleDropTransfer(event.dataTransfer);
            }}
            onClick={() => inputRef.current?.click()}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                inputRef.current?.click();
              }
            }}
            role="button"
            tabIndex={0}
            style={{
              marginTop: 12,
              width: "100%",
              flex: 1,
              minHeight: 100,
              borderRadius: 10,
              border: `2px dashed ${isDragging ? "var(--brand)" : "#9ca3af"}`,
              background: isDragging ? "rgba(236, 0, 87, 0.1)" : "transparent",
              color: isDragging ? "var(--brand)" : "var(--muted)",
              transition: "all .16s ease",
              cursor: "pointer"
            }}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 16V4" />
              <path d="m7 9 5-5 5 5" />
              <path d="M20 16v4H4v-4" />
            </svg>
            <span className="upload-dropzone-text" style={{ fontSize: 14, fontWeight: 600 }}>
              Arrastra aquí tu ZIP o haz click
            </span>
          </div>
        </section>

        <div className="upload-analysis-right">
          <section style={{ background: "var(--surface)", borderRadius: 14, padding: 20, boxShadow: "0 8px 18px rgba(0,0,0,.06)" }}>
            <h2 style={{ marginTop: 0 }}>Estado de análisis</h2>
            {hasUploadedAnyZip ? (
              <>
                <div
                  style={{
                    marginTop: 6,
                    display: "inline-block",
                    background: analysisVerdictUi.bgColor,
                    color: "white",
                    borderRadius: 999,
                    padding: "8px 14px",
                    fontWeight: 700
                  }}
                >
                  {STATUS_LABEL[status]} · {message}
                </div>
                {isBusy ? (
                  <div style={{ marginTop: 10 }}>
                    <progress style={{ width: "100%", height: 8 }} />
                  </div>
                ) : null}
              </>
            ) : (
              <p style={{ color: "#6b7280", margin: 0 }}>No hay archivos por analizar.</p>
            )}
          </section>

          <section style={{ background: "var(--surface)", borderRadius: 14, padding: 20, boxShadow: "0 8px 18px rgba(0,0,0,.06)" }}>
            <h2 style={{ marginTop: 0 }}>Resultado de validación</h2>
            {parseResult ? (
              <>
                <p style={{ marginTop: 0, color: validationVerdictUi.textColor, fontWeight: 700 }}>
                  Veredicto: {validationVerdictUi.label}
                </p>
                <ul style={{ marginTop: 0 }}>
                  <li style={{ color: VERDICT_UI[docxTone].textColor }}>DOCX detectado: {parseResult.source.docxEntry ?? "no"}</li>
                  <li style={{ color: VERDICT_UI[imagesFolderTone].textColor }}>
                    Carpeta de imágenes: {parseResult.source.imagesFolderEntry ?? "no"}
                  </li>
                  <li style={{ color: VERDICT_UI[imageCountTone].textColor }}>Nº imágenes: {stats.imageCount}</li>
                  <li style={{ color: VERDICT_UI[sectionCountTone].textColor }}>Nº secciones: {stats.sectionCount}</li>
                  <li style={{ color: VERDICT_UI[articleCountTone].textColor }}>Nº artículos: {stats.articleCount}</li>
                  <li style={{ color: VERDICT_UI[adCountTone].textColor }}>Nº anuncios: {stats.adCount}</li>
                  <li style={{ color: VERDICT_UI[canRenderTone].textColor }}>canRender: {String(parseResult.validation.canRender)}</li>
                </ul>

                {issues.length > 0 ? (
                  <div style={{ display: "grid", gap: 10 }}>
                    {issues.map((entry, index) => (
                      <article key={`${entry.code}-${index}`} style={{ border: `1px solid ${issueColor(entry.severity)}`, borderRadius: 10, padding: 12 }}>
                        <p style={{ margin: 0, fontWeight: 700, color: issueColor(entry.severity) }}>
                          [{entry.severity.toUpperCase()}] {entry.code}
                        </p>
                        <p style={{ margin: "6px 0 0" }}>{entry.message}</p>
                        {entry.path ? <p style={{ margin: "6px 0 0", color: "var(--muted)", fontSize: 13 }}>path: {entry.path}</p> : null}
                      </article>
                    ))}
                  </div>
                ) : (
                  <p style={{ color: "#6b7280", marginBottom: 0 }}>Sin errores ni warnings.</p>
                )}
              </>
            ) : (
              <p style={{ color: "#6b7280", margin: 0 }}>Aún no hay análisis.</p>
            )}
          </section>

          <section
            ref={generateSectionRef}
            id="generar-revista"
            style={{ background: "var(--surface)", borderRadius: 14, padding: 20, boxShadow: "0 8px 18px rgba(0,0,0,.06)" }}
          >
            <button
              type="button"
              onClick={handleGenerate}
              disabled={!parseResult?.validation.canRender || !analysisId || isBusy || isGenerated}
              style={{
                width: "100%",
                border: "none",
                borderRadius: 10,
                background: "var(--brand)",
                opacity: !parseResult?.validation.canRender || isBusy || isGenerated ? 0.2 : 1,
                color: "white",
                padding: "18px 18px",
                cursor: !parseResult?.validation.canRender || isBusy || isGenerated ? "not-allowed" : "pointer",
                fontWeight: 700,
                fontSize: 16
              }}
            >
              {isGenerated ? "Generado" : "Generar revista"}
            </button>
          </section>
        </div>
      </div>

      <section style={{ background: "var(--surface)", borderRadius: 14, padding: 20, boxShadow: "0 8px 18px rgba(0,0,0,.06)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 10, flexWrap: "wrap" }}>
          <h2 style={{ margin: 0 }}>Vista previa</h2>
          {isGenerated && downloadUrl ? (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <a
                href={downloadUrl}
                download={downloadFilename}
                style={{
                  border: "none",
                  borderRadius: 9,
                  background: "#111827",
                  color: "white",
                  padding: "10px 14px",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  whiteSpace: "nowrap",
                  textDecoration: "none",
                  fontWeight: 700,
                  fontSize: 14,
                  lineHeight: "20px"
                }}
              >
                Descargar HTML
              </a>
              <button
                type="button"
                onClick={handlePrintPdf}
                style={{
                  border: "none",
                  borderRadius: 9,
                  background: "var(--brand)",
                  color: "white",
                  padding: "10px 14px",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  whiteSpace: "nowrap",
                  textDecoration: "none",
                  fontWeight: 700,
                  fontSize: 14,
                  lineHeight: "20px",
                  cursor: "pointer"
                }}
              >
                Exportar PDF
              </button>
            </div>
          ) : null}
        </div>
        {previewHtml ? (
          <div style={{ position: "relative" }}>
            <button
              type="button"
              onClick={handleOpenPreviewModal}
              aria-label="Abrir preview en modal"
              title="Abrir preview en modal"
              style={{
                position: "absolute",
                top: 10,
                right: 10,
                width: 34,
                height: 34,
                borderRadius: 8,
                border: "1px solid #d1d5db",
                background: "rgba(255,255,255,0.95)",
                color: "#111827",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                zIndex: 2
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <polyline points="15 3 21 3 21 9" />
                <line x1="14" y1="10" x2="21" y2="3" />
                <polyline points="9 21 3 21 3 15" />
                <line x1="10" y1="14" x2="3" y2="21" />
                <polyline points="21 15 21 21 15 21" />
                <line x1="14" y1="14" x2="21" y2="21" />
                <polyline points="3 9 3 3 9 3" />
                <line x1="3" y1="3" x2="10" y2="10" />
              </svg>
            </button>
            <iframe
              ref={previewFrameRef}
              title="preview revista"
              srcDoc={previewHtml}
              style={{
                width: "100%",
                minHeight: 540,
                border: "1px solid #d1d5db",
                borderRadius: 10,
                background: "#fff"
              }}
            />
          </div>
        ) : (
          <p style={{ color: "var(--muted)", marginBottom: 0 }}>Genera la revista para ver la preview.</p>
        )}
      </section>

      {isPreviewModalOpen && previewHtml ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Preview de revista"
          onClick={handleClosePreviewModal}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 200,
            background: "rgba(15, 23, 42, 0.72)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 12
          }}
        >
          <div
            onClick={(event) => event.stopPropagation()}
            style={{
              position: "relative",
              width: "min(98vw, 1600px)",
              height: "96dvh",
              background: "#ffffff",
              borderRadius: 12,
              overflow: "hidden",
              boxShadow: "0 24px 48px rgba(0,0,0,.35)"
            }}
          >
            <button
              type="button"
              onClick={handleClosePreviewModal}
              aria-label="Cerrar modal"
              title="Cerrar modal"
              style={{
                position: "absolute",
                top: 10,
                right: 10,
                width: 34,
                height: 34,
                borderRadius: 8,
                border: "1px solid #d1d5db",
                background: "rgba(255,255,255,0.95)",
                color: "#111827",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                zIndex: 2
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
            <iframe
              title="preview revista modal"
              srcDoc={previewHtml}
              style={{
                width: "100%",
                height: "100%",
                border: "none",
                background: "#fff"
              }}
            />
          </div>
        </div>
      ) : null}

      <div className="mobile-footer-gap" aria-hidden="true" />

      <footer
        style={{
          marginTop: "auto",
          background: "transparent",
          borderRadius: 14,
          padding: 20,
          display: "grid",
          gap: 14
        }}
      >
        <div>
          <strong>GeneratorMagazine</strong>
          <p style={{ margin: "8px 0 0", color: "var(--muted)" }}>
            Sistema de generación automatizada de revistas digitales a partir de contenido estructurado.
          </p>
        </div>

        <nav style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
          <a href="#producto">Producto</a>
          <a href="#como-funciona">Cómo funciona</a>
          <a href="#demo">Demo</a>
          <a href="#contacto">Contacto</a>
        </nav>

        <div>
          <p style={{ margin: 0 }}>© 2026 GeneratorMagazine. Todos los derechos reservados.</p>
          <p style={{ margin: "6px 0 0", color: "var(--muted)" }}>MVP privado · Demo interna</p>
          <p style={{ margin: "6px 0 0" }}>
            <a
              href="https://www.linkedin.com/in/davidmaestresimo"
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: "var(--muted)", textDecoration: "none" }}
            >
              David Maestre
            </a>
          </p>
        </div>
      </footer>
    </main>
  );
}
