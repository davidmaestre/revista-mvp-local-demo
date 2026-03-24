import JSZip from "jszip";
import type { DiscoveredFile, SourcePackage, ValidationIssue } from "@repo/magazine-schema";
import { extensionOf, isSupportedImageFilename, normalizeZipPath, sortByNormalizedPath } from "@repo/shared";

export type ValidateZipPackageResult = {
  source: SourcePackage;
  discoveredFiles: DiscoveredFile[];
  docxEntry: string | null;
  imagesFolderEntry: string | null;
  issues: ValidationIssue[];
};

function issue(
  code: ValidationIssue["code"],
  message: string,
  path?: string,
  details?: Record<string, unknown>
): ValidationIssue {
  return {
    code,
    severity: "error",
    message,
    path: path ?? null,
    details: details ?? null
  };
}

function isHiddenTopLevelFolder(folder: string): boolean {
  return folder.startsWith("__MACOSX/") || folder.startsWith(".");
}

function classifyDiscovered(path: string, isDirectory: boolean): DiscoveredFile {
  if (isDirectory) {
    return { path, kind: "folder", exists: true };
  }

  if (extensionOf(path) === ".docx") {
    return { path, kind: "docx", exists: true };
  }

  if (isSupportedImageFilename(path)) {
    return { path, kind: "image", exists: true };
  }

  return { path, kind: "unknown", exists: true };
}

export async function validateZipPackage(zipBuffer: Buffer, originalFilename?: string): Promise<ValidateZipPackageResult> {
  const zip = await JSZip.loadAsync(zipBuffer);
  const zipFiles = Object.values(zip.files);
  const normalizedEntries = zipFiles
    .map((entry) => ({
      path: normalizeZipPath(entry.name),
      dir: entry.dir
    }))
    .filter((entry) => entry.path.length > 0)
    .filter((entry) => !entry.path.startsWith("__MACOSX/"));

  const topFolders = new Set<string>();
  const discoveredMap = new Map<string, DiscoveredFile>();

  for (const entry of normalizedEntries) {
    if (entry.dir) {
      const folderPath = entry.path.endsWith("/") ? entry.path : `${entry.path}/`;
      const top = folderPath.split("/")[0];
      if (top) {
        topFolders.add(`${top}/`);
      }
      discoveredMap.set(folderPath, classifyDiscovered(folderPath, true));
      continue;
    }

    discoveredMap.set(entry.path, classifyDiscovered(entry.path, false));

    const firstSlash = entry.path.indexOf("/");
    if (firstSlash > 0) {
      topFolders.add(`${entry.path.slice(0, firstSlash)}/`);
    }
  }

  for (const folder of topFolders) {
    if (!discoveredMap.has(folder)) {
      discoveredMap.set(folder, classifyDiscovered(folder, true));
    }
  }

  const discoveredFiles = sortByNormalizedPath(Array.from(discoveredMap.values()));
  const issues: ValidationIssue[] = [];

  const nonHiddenFolders = Array.from(topFolders)
    .filter((folder) => !isHiddenTopLevelFolder(folder))
    .sort((a, b) => a.localeCompare(b));

  const docxEntries = discoveredFiles
    .filter((entry) => entry.kind === "docx")
    .map((entry) => entry.path)
    .sort((a, b) => a.localeCompare(b));

  if (normalizedEntries.length === 0) {
    issues.push(issue("ZIP_EMPTY_PACKAGE", "El paquete ZIP está vacío o no contiene entradas utilizables.", "source.discoveredFiles"));
  }

  if (docxEntries.length === 0) {
    issues.push(issue("ZIP_MISSING_DOCX", "El paquete ZIP debe contener un único archivo .docx.", "source.docxEntry"));
  }

  if (docxEntries.length > 1) {
    issues.push(
      issue("ZIP_MULTIPLE_DOCX", "El paquete ZIP contiene más de un archivo .docx.", "source.docxEntry", {
        docxEntries
      })
    );
  }

  if (nonHiddenFolders.length === 0) {
    issues.push(
      issue(
        "ZIP_MISSING_IMAGES_FOLDER",
        "El paquete ZIP debe contener una carpeta única con las imágenes.",
        "source.imagesFolderEntry"
      )
    );
  }

  if (nonHiddenFolders.length > 1) {
    issues.push(
      issue(
        "ZIP_MULTIPLE_FOLDERS",
        "El paquete ZIP contiene más de una carpeta y no puede resolverse una única carpeta de imágenes.",
        "source.discoveredFiles",
        { folders: nonHiddenFolders }
      )
    );
  }

  const docxEntry = docxEntries.length === 1 ? (docxEntries[0] ?? null) : null;
  const imagesFolderEntry = nonHiddenFolders.length === 1 ? (nonHiddenFolders[0] ?? null) : null;

  const source: SourcePackage = {
    inputType: "docx_zip",
    docxEntry,
    imagesFolderEntry,
    discoveredFiles,
    ...(originalFilename !== undefined ? { originalFilename } : {})
  };

  return {
    source,
    discoveredFiles,
    docxEntry,
    imagesFolderEntry,
    issues
  };
}
