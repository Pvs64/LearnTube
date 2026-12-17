import type { ApiSuccessResponse, ProcessingJobDto } from "@learntube/shared";
import { Router, type NextFunction, type Request, type Response } from "express";
import { AppError } from "../lib/errors";
import {
  getOwnedProcessingJob,
  retryOwnedProcessingJob,
  type JobQueueDispatcher
} from "../services/processing.service";

export interface ProcessingRouterDeps {
  dispatcher: JobQueueDispatcher;
  getJob?: typeof getOwnedProcessingJob;
  retryJob?: typeof retryOwnedProcessingJob;
}

function readParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function createProcessingRouter(deps: ProcessingRouterDeps): Router {
  const router = Router();
  const getJob = deps.getJob ?? getOwnedProcessingJob;
  const retryJob = deps.retryJob ?? retryOwnedProcessingJob;

  router.get(
    "/:jobId",
    async (
      req: Request,
      res: Response<ApiSuccessResponse<ProcessingJobDto>>,
      next: NextFunction
    ) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const jobId = readParam(req.params.jobId);
        if (!jobId) {
          throw AppError.badRequest("Job ID is required");
        }
        const job = await getJob(req.auth.userId, jobId);
        res.json({ success: true, data: job });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/retry/:jobId",
    async (
      req: Request,
      res: Response<ApiSuccessResponse<ProcessingJobDto>>,
      next: NextFunction
    ) => {
      if (!req.auth) {
        next(AppError.unauthorized());
        return;
      }

      try {
        const jobId = readParam(req.params.jobId);
        if (!jobId) {
          throw AppError.badRequest("Job ID is required");
        }
        const job = await retryJob(req.auth.userId, jobId, deps.dispatcher);
        res.json({ success: true, data: job });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
