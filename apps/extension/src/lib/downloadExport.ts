import type { LearnTubeApiClient } from "@learntube/api-client";
import type { ExportFormat, ExportKind, OutputLanguage } from "@learntube/shared";

/**
 * Triggers a browser file download for an exported learning material blob.
 */
export async function triggerMaterialExportDownload(
  apiClient: LearnTubeApiClient,
  options: {
    videoId: string;
    kind: ExportKind;
    format: ExportFormat;
    lang: OutputLanguage;
  }
): Promise<string> {
  const { blob, fileName } = await apiClient.downloadExport(options);
  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
  return fileName;
}
