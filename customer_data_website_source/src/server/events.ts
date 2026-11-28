import type { Response } from "express";

export type ActivityEvent = {
  id: string;
  level: "info" | "success" | "warning" | "error";
  message: string;
  detail?: unknown;
  createdAt: string;
};

const clients = new Set<Response>();

export function publish(message: string, level: ActivityEvent["level"] = "info", detail?: unknown) {
  const event: ActivityEvent = {
    id: crypto.randomUUID(),
    level,
    message,
    detail,
    createdAt: new Date().toISOString()
  };

  for (const client of clients) {
    client.write(`data: ${JSON.stringify(event)}\n\n`);
  }
  return event;
}

export function addClient(res: Response) {
  clients.add(res);
  const event: ActivityEvent = {
    id: crypto.randomUUID(),
    level: "success",
    message: "Activity stream connected.",
    createdAt: new Date().toISOString()
  };
  res.write(`data: ${JSON.stringify(event)}\n\n`);
  res.on("close", () => clients.delete(res));
}
