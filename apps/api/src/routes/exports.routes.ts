import {
  exportFormatSchema,
  exportKindSchema,
  isValidYouTubeVideoId,
  outputLanguageSchema,
  type ExportFormat,
  type ExportKind,
  type OutputLanguage
} from "@learntube/shared";
import { Router, type NextFunction, type Request, type Response } from "express";
import { AppError } from "../lib/errors";
import {
  exportOwnedLearningMaterial,
  type ExportResult
} from "../services/export.service";

export interface ExportsRouterDeps {
  exportHandler?: (options: {
    ownerId: string;
    videoId: string;
    kind: ExportKind;
    format: ExportFormat;
    language: OutputLanguage;
  }) => Promise<ExportResult>;
}

function readParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function createExportsRouter(deps: ExportsRouterDeps = {}): Router {
  const router = Router();
  const handleExport = deps.exportHandler ?? exportOwnedLearningMaterial;

  router.get(
    "/:videoId",
    async (req: Request, res: Response, next: NextFunction) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const videoId = readParam(req.params.videoId);
        if (!isValidYouTubeVideoId(videoId)) {
          throw AppError.badRequest("Invalid YouTube video ID");
        }

        const kindParsed = exportKindSchema.safeParse(req.query.kind ?? "notes");
        if (!kindParsed.success) {
          throw AppError.badRequest("Invalid export kind parameter");
        }

        const formatParsed = exportFormatSchema.safeParse(req.query.format ?? "md");
        if (!formatParsed.success) {
          throw AppError.badRequest("Invalid export format parameter");
        }

        const langParsed = outputLanguageSchema.safeParse(req.query.lang ?? "english");
        if (!langParsed.success) {
          throw AppError.badRequest("Invalid language parameter");
        }

        const result = await handleExport({
          ownerId: req.auth.userId,
          videoId,
          kind: kindParsed.data,
          format: formatParsed.data,
          language: langParsed.data
        });

        res.setHeader("Content-Type", result.mimeType);
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="${result.fileName}"`
        );
        res.send(result.buffer);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
