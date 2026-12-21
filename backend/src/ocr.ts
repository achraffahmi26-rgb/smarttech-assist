/**
 * Local OCR for error screenshots (tesseract.js, English model).
 *
 * Honesty contract: if OCR is disabled, times out, or fails, we return
 * ok=false with a plain message and the caller falls back to the student's
 * manual description. We never pretend to have read an image we could not
 * read. The language model is downloaded once by tesseract.js from its CDN
 * and cached under uploads/ocr-cache (gitignored).
 */
import fs from "fs";
import path from "path";

export interface OcrResult {
  ok: boolean;
  text: string;
  confidence: number; // 0..100, tesseract mean confidence (0 when failed)
  error?: string;
}

const OCR_TIMEOUT_MS = Number(process.env.OCR_TIMEOUT_MS || 30_000);

// One shared worker, created lazily; recognition is serialized through it.
let workerPromise: Promise<unknown> | null = null;

async function getWorker(): Promise<{
  recognize: (image: Buffer) => Promise<{ data: { text: string; confidence: number } }>;
}> {
  if (!workerPromise) {
    workerPromise = (async () => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Tesseract = require("tesseract.js") as {
        createWorker: (lang: string, oem?: unknown, options?: Record<string, unknown>) => Promise<unknown>;
      };
      const cachePath = path.join(process.env.UPLOAD_DIR || path.join(process.cwd(), "uploads"), "ocr-cache");
      fs.mkdirSync(cachePath, { recursive: true });
      return Tesseract.createWorker("eng", undefined, {
        cachePath,
        // Invalid images make the worker emit an error event; the
        // recognize() promise rejection is what we handle.
        errorHandler: () => undefined,
      });
    })().catch((err) => {
      workerPromise = null;
      throw err;
    });
  }
  return workerPromise as Promise<{
    recognize: (image: Buffer) => Promise<{ data: { text: string; confidence: number } }>;
  }>;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_resolve, reject) =>
      setTimeout(() => reject(new Error(`OCR timeout after ${ms}ms`)), ms),
    ),
  ]);
}

/** Extract text from an image buffer. Never throws. */
export async function extractTextFromImage(image: Buffer): Promise<OcrResult> {
  if (process.env.OCR_DISABLED === "1") {
    return { ok: false, text: "", confidence: 0, error: "OCR désactivé sur ce serveur." };
  }
  if (!image || image.length === 0) {
    return { ok: false, text: "", confidence: 0, error: "Image vide." };
  }
  try {
    const worker = await withTimeout(getWorker(), OCR_TIMEOUT_MS);
    const { data } = await withTimeout(worker.recognize(image), OCR_TIMEOUT_MS);
    const text = (data.text || "").trim();
    if (!text) {
      return {
        ok: false,
        text: "",
        confidence: Math.round(data.confidence || 0),
        error: "Aucun texte lisible détecté dans l'image.",
      };
    }
    return { ok: true, text, confidence: Math.round(data.confidence || 0) };
  } catch (err) {
    return {
      ok: false,
      text: "",
      confidence: 0,
      error: err instanceof Error ? err.message : "Échec OCR inconnu.",
    };
  }
}
