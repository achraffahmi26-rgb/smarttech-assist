import express from "express";
import cors from "cors";
import swaggerUi from "swagger-ui-express";
import { coreRouter } from "./routes/core";
import { ticketsRouter } from "./routes/tickets";
import { knowledgeRouter } from "./routes/knowledge";
import { featuresRouter } from "./routes/features";
import { batch2Router } from "./routes/batch2";
import { openApiDocument } from "./openapi";
import {
  authRateLimiter, errorHandler, generalRateLimiter, requestLogger,
} from "./middleware";

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(requestLogger);
  app.use(express.json({ limit: "2mb" }));
  app.use("/api", generalRateLimiter());
  // Credential endpoints get the stricter bucket.
  app.use(
    ["/api/auth/login", "/api/auth/register", "/api/auth/2fa"],
    authRateLimiter(),
  );

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", service: "smarttech-assist-backend", time: new Date().toISOString() });
  });
  app.get("/api/openapi.json", (_req, res) => res.json(openApiDocument));
  app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(openApiDocument));

  app.use("/api", coreRouter);
  // batch2 before tickets/knowledge so /tickets/by-code/:code and
  // /appointments/availability are not captured by :id routes.
  app.use("/api", batch2Router);
  app.use("/api", ticketsRouter);
  app.use("/api", knowledgeRouter);
  app.use("/api", featuresRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: "Route introuvable." });
  });
  app.use(errorHandler);

  return app;
}

export const app = createApp();
