import cors from "cors";
import express from "express";
import fs from "node:fs/promises";
import { config } from "./config";
import { runAgent, createRealtimeSession } from "./agent";
import { addClient, publish } from "./events";
import { executeTool } from "./browserTools";
import { consumeApproval, listApprovals } from "./safety";
import type { ToolCall } from "../shared/tools";
import { database } from "./database";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";

await fs.mkdir(config.dataDir, { recursive: true });

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

app.get("/api/health", async (_req, res) => {
  try {
    await database.query("SELECT 1");
    res.json({ ok: true, databaseConnected: true });
  } catch {
    res.status(503).json({ ok: false, databaseConnected: false, error: "MySQL is unavailable. Check your .env settings and database." });
  }
});

app.get("/api/stats", async (_req, res) => {
  try {
    const [rows] = await database.query<RowDataPacket[]>(`
      SELECT COUNT(DISTINCT c.customer_id) AS customers,
             COUNT(r.response_id) AS responses,
             COUNT(DISTINCT CASE WHEN r.consent_given = 1 THEN c.customer_id END) AS consented
      FROM customers AS c
      LEFT JOIN customer_responses AS r ON r.customer_id = c.customer_id
    `);
    res.json({ customers: Number(rows[0]?.customers ?? 0), responses: Number(rows[0]?.responses ?? 0), consented: Number(rows[0]?.consented ?? 0) });
  } catch {
    res.status(503).json({ error: "Could not read customer totals. Run customer_data_collection.sql and check MySQL settings." });
  }
});

app.get("/api/customers", async (req, res) => {
  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  const term = `%${search}%`;
  try {
    const [customers] = await database.execute<RowDataPacket[]>(`
      SELECT c.customer_id, c.full_name, c.email, c.phone, c.city, c.created_at,
             COUNT(r.response_id) AS response_count,
             MAX(r.collected_at) AS last_collected,
             (SELECT r2.response_text FROM customer_responses AS r2
              WHERE r2.customer_id = c.customer_id
              ORDER BY r2.collected_at DESC, r2.response_id DESC LIMIT 1) AS latest_response
      FROM customers AS c
      LEFT JOIN customer_responses AS r ON r.customer_id = c.customer_id
      WHERE (? = '' OR c.full_name LIKE ? OR c.email LIKE ? OR COALESCE(c.city, '') LIKE ?)
      GROUP BY c.customer_id
      ORDER BY MAX(r.collected_at) DESC, c.created_at DESC
      LIMIT 200
    `, [search, term, term, term]);
    res.json({ customers });
  } catch {
    res.status(503).json({ error: "Could not load customer records. Check the customer_data_collection database and tables." });
  }
});

app.post("/api/customers", async (req, res) => {
  const body = req.body as Record<string, unknown>;
  const fullName = typeof body.full_name === "string" ? body.full_name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const city = typeof body.city === "string" ? body.city.trim() : "";
  const responseText = typeof body.response_text === "string" ? body.response_text.trim() : "";
  const collectedBy = typeof body.collected_by === "string" ? body.collected_by.trim() : "";
  const responseType = body.response_type;
  if (!fullName || fullName.length > 120) return res.status(400).json({ error: "Enter a customer name of 1 to 120 characters." });
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Enter a valid email address." });
  if (phone.length > 30 || city.length > 100) return res.status(400).json({ error: "Phone or city is too long." });
  if (!responseText || responseText.length > 4000) return res.status(400).json({ error: "Enter a response up to 4,000 characters." });
  if (!collectedBy || collectedBy.length > 120) return res.status(400).json({ error: "Enter the student's name." });
  if (!["survey", "feedback", "inquiry"].includes(String(responseType))) return res.status(400).json({ error: "Choose survey, feedback, or inquiry." });
  if (body.consent_given !== true) return res.status(400).json({ error: "Confirm you have permission to record this information." });
  const validResponseType = responseType as "survey" | "feedback" | "inquiry";
  let connection;
  try {
    connection = await database.getConnection();
    await connection.beginTransaction();
    const [customerResult] = await connection.execute<ResultSetHeader>(`
      INSERT INTO customers (full_name, email, phone, city) VALUES (?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE customer_id = LAST_INSERT_ID(customer_id),
        full_name = VALUES(full_name), phone = VALUES(phone), city = VALUES(city)
    `, [fullName, email, phone || null, city || null]);
    const [responseResult] = await connection.execute<ResultSetHeader>(`
      INSERT INTO customer_responses (customer_id, response_type, response_text, collected_by, consent_given)
      VALUES (?, ?, ?, ?, TRUE)
    `, [customerResult.insertId, validResponseType, responseText, collectedBy]);
    await connection.commit();
    res.status(201).json({ customerId: customerResult.insertId, responseId: responseResult.insertId, message: "Customer response saved." });
  } catch (cause) {
    if (connection) {
      try { await connection.rollback(); } catch { /* connection may already be closed */ }
    }
    if ((cause as { code?: string })?.code === "ER_NO_SUCH_TABLE" || (cause as { code?: string })?.code === "ER_BAD_DB_ERROR") {
      return res.status(503).json({ error: "Customer database is missing. Run customer_data_collection.sql first." });
    }
    res.status(503).json({ error: "Could not save customer data. Check the MySQL connection and table schema." });
  } finally {
    connection?.release();
  }
});

app.delete("/api/customers/:id", async (req, res) => {
  const customerId = Number(req.params.id);
  if (!Number.isInteger(customerId) || customerId < 1) return res.status(400).json({ error: "Invalid customer ID." });
  try {
    const [result] = await database.execute<ResultSetHeader>("DELETE FROM customers WHERE customer_id = ?", [customerId]);
    if (!result.affectedRows) return res.status(404).json({ error: "Customer not found." });
    res.json({ ok: true });
  } catch {
    res.status(503).json({ error: "Could not delete this customer. Check the MySQL connection." });
  }
});

app.get("/api/events", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  req.socket.setTimeout(0);
  addClient(res);
});

app.post("/api/agent/run", async (req, res) => {
  try {
    const message = typeof req.body?.message === "string" ? req.body.message : "";
    if (!message.trim()) {
      res.status(400).json({ error: "message is required" });
      return;
    }
    const result = await runAgent(message);
    res.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown agent error.";
    publish(message, "error");
    res.status(500).json({ error: message });
  }
});

app.post("/api/tools/execute", async (req, res) => {
  try {
    const call = req.body as ToolCall;
    const result = await executeTool(call);
    res.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown tool error.";
    res.status(500).json({ ok: false, message });
  }
});

app.get("/api/approvals", (_req, res) => {
  res.json({ approvals: listApprovals() });
});

app.post("/api/approvals/:id/approve", async (req, res) => {
  const item = consumeApproval(req.params.id);
  if (!item) {
    res.status(404).json({ error: "Approval not found." });
    return;
  }
  publish(`Approved action: ${item.call.name}`, "warning", item.call);
  const result = await executeTool(item.call, { bypassSafety: true });
  res.json(result);
});

app.post("/api/stop", async (_req, res) => {
  const result = await executeTool({ name: "run.stop", arguments: { reason: "User pressed stop." } });
  res.json(result);
});

app.post("/api/realtime/session", async (_req, res) => {
  try {
    const session = await createRealtimeSession();
    res.json(session);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown realtime error.";
    publish(message, "error");
    res.status(500).json({ error: message });
  }
});

app.listen(config.port, "127.0.0.1", () => {
  publish(`Server ready on http://127.0.0.1:${config.port}`, "success");
});
