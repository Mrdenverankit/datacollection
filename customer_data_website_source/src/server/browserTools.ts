import fs from "node:fs/promises";
import path from "node:path";
import { chromium, type BrowserContext, type Page } from "playwright";
import { config } from "./config";
import { publish } from "./events";
import { inspectSafety } from "./safety";
import type { ToolCall, ToolName, ToolResult } from "../shared/tools";

let context: BrowserContext | null = null;
let page: Page | null = null;
let stopped = false;
let lastElements: Array<{ text: string; selector: string; href?: string }> = [];

async function ensureDirs() {
  await fs.mkdir(config.browserProfileDir, { recursive: true });
  await fs.mkdir(config.notesDir, { recursive: true });
  await fs.mkdir(config.screenshotsDir, { recursive: true });
}

async function ensurePage() {
  await ensureDirs();
  if (!context) {
    publish("Launching separate Chromium profile for the agent.");
    context = await chromium.launchPersistentContext(config.browserProfileDir, {
      headless: false,
      viewport: { width: 1360, height: 820 },
      acceptDownloads: false
    });
    context.on("page", (newPage) => {
      page = newPage;
    });
  }

  if (!page || page.isClosed()) {
    page = context.pages()[0] ?? (await context.newPage());
  }

  return page;
}

function assertNotStopped() {
  if (stopped) {
    throw new Error("Run stopped by user.");
  }
}

function toStringArg(value: unknown, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function toNumberArg(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function toBooleanArg(value: unknown, fallback: boolean) {
  return typeof value === "boolean" ? value : fallback;
}

async function openUrl(args: Record<string, unknown>): Promise<ToolResult> {
  assertNotStopped();
  const target = toStringArg(args.url);
  const url = /^https?:\/\//i.test(target) ? target : `https://${target}`;
  const currentPage = await ensurePage();
  publish(`Opening ${url}`);
  await currentPage.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
  return {
    ok: true,
    message: `Opened ${url}`,
    data: { url: currentPage.url(), title: await currentPage.title() }
  };
}

async function searchWeb(args: Record<string, unknown>): Promise<ToolResult> {
  assertNotStopped();
  const query = toStringArg(args.query);
  const url = `https://www.bing.com/search?q=${encodeURIComponent(query)}`;
  const currentPage = await ensurePage();
  publish(`Searching web: ${query}`);
  await currentPage.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
  return extractText({ maxChars: 5000 });
}

async function click(args: Record<string, unknown>): Promise<ToolResult> {
  assertNotStopped();
  const currentPage = await ensurePage();
  const selector = toStringArg(args.selector);
  const text = toStringArg(args.text);
  const index = toNumberArg(args.index, -1);

  publish(`Clicking ${selector || text || `element ${index}`}`);

  if (selector) {
    await currentPage.locator(selector).first().click({ timeout: 15000 });
  } else if (text) {
    await currentPage.getByText(text, { exact: false }).first().click({ timeout: 15000 });
  } else if (index >= 0 && lastElements[index]) {
    await currentPage.locator(lastElements[index].selector).first().click({ timeout: 15000 });
  } else {
    return { ok: false, message: "No selector, text, or valid element index was provided." };
  }

  await currentPage.waitForLoadState("domcontentloaded", { timeout: 15000 }).catch(() => undefined);
  return {
    ok: true,
    message: "Clicked element.",
    data: { url: currentPage.url(), title: await currentPage.title() }
  };
}

async function typeText(args: Record<string, unknown>): Promise<ToolResult> {
  assertNotStopped();
  const currentPage = await ensurePage();
  const selector = toStringArg(args.selector);
  const label = toStringArg(args.label);
  const text = toStringArg(args.text);

  publish(`Typing into ${selector || label || "focused input"}`);

  if (selector) {
    await currentPage.locator(selector).first().fill(text, { timeout: 15000 });
  } else if (label) {
    const input = currentPage.getByLabel(label).or(currentPage.getByPlaceholder(label)).first();
    await input.fill(text, { timeout: 15000 });
  } else {
    await currentPage.keyboard.type(text);
  }

  return { ok: true, message: "Typed text." };
}

async function extractText(args: Record<string, unknown>): Promise<ToolResult> {
  assertNotStopped();
  const currentPage = await ensurePage();
  const maxChars = Math.min(toNumberArg(args.maxChars, 8000), 20000);
  publish("Extracting current page text.");

  const extractor = new Function(
    "limit",
    `
      const cssPath = el => {
        const parts = [];
        let current = el;
        while (current && current.nodeType === Node.ELEMENT_NODE && current !== document.body) {
          if (current.id) {
            parts.unshift("#" + CSS.escape(current.id));
            break;
          }
          const tag = current.tagName.toLowerCase();
          const parent = current.parentElement;
          if (!parent) break;
          const currentTag = current.tagName;
          const sameTagSiblings = [...parent.children].filter(child => child.tagName === currentTag);
          const index = sameTagSiblings.indexOf(current) + 1;
          parts.unshift(tag + ":nth-of-type(" + index + ")");
          current = parent;
        }
        return parts.length ? parts.join(" > ") : "body";
      };

      const selectors = ["a", "button", "[role='button']", "input[type='submit']"];
      const elements = selectors
        .flatMap(selector => [...document.querySelectorAll(selector)])
        .filter(el => {
          const rect = el.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        })
        .slice(0, 40)
        .map(el => {
          const text =
            (el.innerText && el.innerText.trim()) ||
            el.getAttribute("aria-label") ||
            el.getAttribute("value") ||
            el.getAttribute("title") ||
            "";
          return {
            text: text.slice(0, 120),
            selector: cssPath(el),
            href: el instanceof HTMLAnchorElement ? el.href : undefined
          };
        })
        .filter(el => el.text);

      return {
        title: document.title,
        url: location.href,
        text: document.body.innerText.replace(/\\s+/g, " ").trim().slice(0, limit),
        elements
      };
    `
  ) as (limit: number) => {
    title: string;
    url: string;
    text: string;
    elements: Array<{ text: string; selector: string; href?: string }>;
  };

  const result = (await currentPage.evaluate(extractor, maxChars)) as {
    title: string;
    url: string;
    text: string;
    elements: Array<{ text: string; selector: string; href?: string }>;
  };

  lastElements = result.elements;
  return {
    ok: true,
    message: "Extracted page text.",
    data: result
  };
}

async function screenshot(args: Record<string, unknown>): Promise<ToolResult> {
  assertNotStopped();
  const currentPage = await ensurePage();
  await ensureDirs();
  const fullPage = toBooleanArg(args.fullPage, false);
  const filename = `screenshot-${Date.now()}.png`;
  const filePath = path.join(config.screenshotsDir, filename);
  publish("Capturing browser screenshot.");
  await currentPage.screenshot({ path: filePath, fullPage });
  return {
    ok: true,
    message: "Screenshot captured.",
    data: { path: filePath }
  };
}

async function saveResearchSummary(args: Record<string, unknown>): Promise<ToolResult> {
  await ensureDirs();
  const title = toStringArg(args.title, "research-summary");
  const summary = toStringArg(args.summary);
  const sources = Array.isArray(args.sources) ? args.sources.filter((item) => typeof item === "string") : [];
  const safeTitle = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "research-summary";
  const filePath = path.join(config.notesDir, `${safeTitle}-${Date.now()}.md`);
  const content = [
    `# ${title}`,
    "",
    summary,
    "",
    "## Sources",
    ...sources.map((source) => `- ${source}`)
  ].join("\n");
  await fs.writeFile(filePath, content, "utf8");
  publish(`Saved research note: ${path.basename(filePath)}`, "success");
  return {
    ok: true,
    message: "Research summary saved.",
    data: { path: filePath }
  };
}

const handlers: Record<ToolName, (args: Record<string, unknown>) => Promise<ToolResult>> = {
  "browser.open_url": openUrl,
  "browser.search_web": searchWeb,
  "browser.click": click,
  "browser.type": typeText,
  "browser.extract_text": extractText,
  "browser.screenshot": screenshot,
  "notes.save_research_summary": saveResearchSummary,
  "run.stop": async (args) => {
    stopped = true;
    publish(`Run stopped${args.reason ? `: ${args.reason}` : "."}`, "warning");
    return { ok: true, message: "Run stopped." };
  }
};

export function resetStopFlag() {
  stopped = false;
}

export async function executeTool(call: ToolCall, options: { bypassSafety?: boolean } = {}): Promise<ToolResult> {
  const handler = handlers[call.name];
  if (!handler) {
    return { ok: false, message: `Unknown tool: ${call.name}` };
  }

  if (!options.bypassSafety) {
    const safetyResult = inspectSafety(call);
    if (safetyResult) {
      publish(safetyResult.message, "warning", safetyResult.data);
      return safetyResult;
    }
  }

  try {
    const result = await handler(call.arguments);
    publish(result.message, result.ok ? "success" : "warning", result.data);
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown tool error.";
    publish(message, "error", { call });
    return { ok: false, message };
  }
}
