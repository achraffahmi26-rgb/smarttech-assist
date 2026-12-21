import express, { NextFunction, Request, Response } from "express";
import cors from "cors";
import swaggerUi from "swagger-ui-express";
import { coreRouter } from "./routes/core";
import { ticketsRouter } from "./routes/tickets";
import { knowledgeRouter } from "./routes/knowledge";
import { featuresRouter } from "./routes/features";
import { openApiDocument } from "./openapi";

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", service: "smarttech-assist-backend", time: new Date().toISOString() });
  });
  app.get("/api/openapi.json", (_req, res) => res.json(openApiDocument));
  app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(openApiDocument));

  app.use("/api", coreRouter);
  app.use("/api", ticketsRouter);
  app.use("/api", knowledgeRouter);
  app.use("/api", featuresRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: "Route introuvable." });
  });

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error(err);
    const message = err instanceof Error ? err.message : "Erreur serveur.";
    res.status(500).json({ error: message });
  });

  return app;
}

export const app = createApp();
