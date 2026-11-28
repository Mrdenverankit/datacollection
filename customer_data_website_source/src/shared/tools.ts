export type ToolName =
  | "browser.open_url"
  | "browser.search_web"
  | "browser.click"
  | "browser.type"
  | "browser.extract_text"
  | "browser.screenshot"
  | "notes.save_research_summary"
  | "run.stop";

export type ToolCall = {
  name: ToolName;
  arguments: Record<string, unknown>;
};

export type ToolResult = {
  ok: boolean;
  message: string;
  data?: unknown;
  requiresApproval?: boolean;
  approvalId?: string;
};

export const toolDefinitions = [
  {
    type: "function",
    name: "browser.open_url",
    description: "Open a URL in the agent's separate Chromium profile.",
    parameters: {
      type: "object",
      properties: {
        url: { type: "string", description: "The full URL to open." }
      },
      required: ["url"],
      additionalProperties: false
    }
  },
  {
    type: "function",
    name: "browser.search_web",
    description: "Search the web for a query using Bing in the agent browser.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search query." }
      },
      required: ["query"],
      additionalProperties: false
    }
  },
  {
    type: "function",
    name: "browser.click",
    description: "Click an element by visible text, CSS selector, or element index.",
    parameters: {
      type: "object",
      properties: {
        selector: { type: "string", description: "CSS selector to click." },
        text: { type: "string", description: "Visible text to click." },
        index: { type: "number", description: "Index from the latest extracted element list." }
      },
      additionalProperties: false
    }
  },
  {
    type: "function",
    name: "browser.type",
    description: "Type text into an input found by selector or label.",
    parameters: {
      type: "object",
      properties: {
        selector: { type: "string", description: "CSS selector for the input." },
        label: { type: "string", description: "Associated label or placeholder text." },
        text: { type: "string", description: "Text to type." }
      },
      required: ["text"],
      additionalProperties: false
    }
  },
  {
    type: "function",
    name: "browser.extract_text",
    description: "Extract readable text, title, URL, and clickable candidates from the current page.",
    parameters: {
      type: "object",
      properties: {
        maxChars: { type: "number", description: "Maximum number of text characters to return." }
      },
      additionalProperties: false
    }
  },
  {
    type: "function",
    name: "browser.screenshot",
    description: "Capture a screenshot of the current browser page.",
    parameters: {
      type: "object",
      properties: {
        fullPage: { type: "boolean", description: "Capture the full page if true." }
      },
      additionalProperties: false
    }
  },
  {
    type: "function",
    name: "notes.save_research_summary",
    description: "Save a research note locally as Markdown.",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string" },
        summary: { type: "string" },
        sources: {
          type: "array",
          items: { type: "string" }
        }
      },
      required: ["title", "summary"],
      additionalProperties: false
    }
  },
  {
    type: "function",
    name: "run.stop",
    description: "Stop the current browser agent run immediately.",
    parameters: {
      type: "object",
      properties: {
        reason: { type: "string" }
      },
      additionalProperties: false
    }
  }
] as const;

export const realtimeTools = toolDefinitions.map((tool) => ({
  ...tool,
  type: "function" as const
}));
