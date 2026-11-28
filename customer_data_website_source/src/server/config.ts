import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export const config = {
  rootDir,
  port: Number(process.env.PORT ?? 8787),
  openaiApiKey: process.env.OPENAI_API_KEY ?? "",
  textModel: process.env.OPENAI_TEXT_MODEL ?? "gpt-5.5",
  realtimeModel: process.env.OPENAI_REALTIME_MODEL ?? "gpt-realtime-2",
  dataDir: path.join(rootDir, "data"),
  browserProfileDir: path.join(rootDir, "data", "browser-profile"),
  notesDir: path.join(rootDir, "data", "notes"),
  screenshotsDir: path.join(rootDir, "data", "screenshots")
};
