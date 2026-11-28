import { config } from "./config";
import { publish } from "./events";
import { executeTool, resetStopFlag } from "./browserTools";
import { toolDefinitions, type ToolCall } from "../shared/tools";

type OpenAIOutputItem = {
  type?: string;
  name?: string;
  call_id?: string;
  arguments?: string;
  content?: Array<{ type?: string; text?: string }>;
};

type OpenAIResponse = {
  id: string;
  output?: OpenAIOutputItem[];
  output_text?: string;
};

const instructions = `
You are a browser-first laptop AI agent for a Windows user.
Speak in natural Hinglish by default.
Your v1 job is research assistance: search, open pages, extract text, compare information, summarize clearly, and save notes when useful.
You control a separate Playwright Chromium profile, not the user's main browser.
You may autonomously browse ordinary pages, click search results, read content, and capture screenshots.
Never try to bypass approvals. If a tool returns approval_required, explain what needs approval and pause.
Do not submit payments, purchases, login forms, password changes, uploads, account changes, posts, or messages without approval.
Keep final answers concise, cite page URLs from extracted content when available, and mention saved note paths when notes are saved.
`;

function extractText(response: OpenAIResponse) {
  if (response.output_text) return response.output_text;
  return (response.output ?? [])
    .flatMap((item) => item.content ?? [])
    .map((content) => content.text ?? "")
    .join("\n")
    .trim();
}

function getToolCalls(response: OpenAIResponse) {
  return (response.output ?? []).filter((item) => item.type === "function_call" && item.name && item.call_id);
}

async function callResponses(body: Record<string, unknown>): Promise<OpenAIResponse> {
  if (!config.openaiApiKey) {
    throw new Error("OPENAI_API_KEY is missing. Add it to .env before running the agent.");
  }

  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.openaiApiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`OpenAI Responses API error ${response.status}: ${text}`);
  }

  return (await response.json()) as OpenAIResponse;
}

export async function runAgent(message: string) {
  resetStopFlag();
  publish(`User: ${message}`);

  let response = await callResponses({
    model: config.textModel,
    instructions,
    input: [
      {
        role: "user",
        content: [{ type: "input_text", text: message }]
      }
    ],
    tools: toolDefinitions,
    tool_choice: "auto",
    reasoning: { effort: "medium" }
  });

  for (let step = 0; step < 8; step += 1) {
    const calls = getToolCalls(response);
    if (calls.length === 0) {
      const answer = extractText(response) || "Done.";
      publish("Agent finished.", "success");
      return { answer, responseId: response.id };
    }

    const outputs = [];
    for (const call of calls) {
      const parsedArgs = call.arguments ? JSON.parse(call.arguments) : {};
      const toolCall: ToolCall = {
        name: call.name as ToolCall["name"],
        arguments: parsedArgs
      };
      publish(`Tool: ${toolCall.name}`);
      const result = await executeTool(toolCall);
      outputs.push({
        type: "function_call_output",
        call_id: call.call_id,
        output: JSON.stringify(result)
      });
    }

    response = await callResponses({
      model: config.textModel,
      previous_response_id: response.id,
      input: outputs,
      tools: toolDefinitions,
      tool_choice: "auto",
      reasoning: { effort: "medium" }
    });
  }

  return {
    answer: "Maine maximum tool steps complete kar liye. Current activity log check kar lo; agar aur depth chahiye to same task continue bol sakte ho.",
    responseId: response.id
  };
}

export async function createRealtimeSession() {
  if (!config.openaiApiKey) {
    throw new Error("OPENAI_API_KEY is missing. Add it to .env before using realtime voice.");
  }

  const response = await fetch("https://api.openai.com/v1/realtime/client_secrets", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.openaiApiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      session: {
        type: "realtime",
        model: config.realtimeModel,
        instructions,
        audio: {
          output: { voice: "alloy" }
        },
        tools: toolDefinitions,
        tool_choice: "auto"
      }
    })
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`OpenAI Realtime session error ${response.status}: ${text}`);
  }

  const session = await response.json();
  publish("Realtime voice session created.", "success");
  return {
    ...session,
    model: config.realtimeModel
  };
}
