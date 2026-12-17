import type { ApiSuccessResponse } from "@learntube/shared";
import { Router, type Response } from "express";
import { getDatabaseConnectionState } from "../db/connection";

export function createHealthRouter(): Router {
  const router = Router();

  router.get(
    "/",
    (
      _req,
      res: Response<ApiSuccessResponse<{ status: string; database: string; timestamp: string }>>
    ) => {
      res.json({
        success: true,
        data: {
          status: "ok",
          database: getDatabaseConnectionState(),
          timestamp: new Date().toISOString()
        }
      });
    }
  );

  return router;
}
