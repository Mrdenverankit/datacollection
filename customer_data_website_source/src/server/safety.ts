import type { ToolCall, ToolResult } from "../shared/tools";

type PendingApproval = {
  id: string;
  call: ToolCall;
  reason: string;
  createdAt: string;
};

const approvals = new Map<string, PendingApproval>();

const sensitivePatterns = [
  /\b(pay|payment|checkout|buy now|purchase|order|subscribe|confirm order)\b/i,
  /\b(password|passcode|otp|2fa|security code|credit card|card number|cvv)\b/i,
  /\b(delete account|account settings|change password|sign in|login|log in)\b/i,
  /\b(send|submit|post|publish|upload|attach file|download executable)\b/i
];

export function inspectSafety(call: ToolCall): ToolResult | null {
  const joined = JSON.stringify(call.arguments);

  if (call.name === "run.stop") {
    return null;
  }

  if (call.name === "browser.type" && /\b(password|otp|cvv|card|secret|token)\b/i.test(joined)) {
    return approval(call, "Sensitive credential or payment text detected.");
  }

  if (call.name === "browser.click" && sensitivePatterns.some((pattern) => pattern.test(joined))) {
    return approval(call, "This click may submit, pay, upload, log in, or change account data.");
  }

  if (call.name === "browser.open_url" && /\.(exe|msi|bat|cmd|ps1|scr|zip)(\?|$)/i.test(joined)) {
    return approval(call, "This URL looks like a direct download or executable file.");
  }

  return null;
}

export function approval(call: ToolCall, reason: string): ToolResult {
  const id = crypto.randomUUID();
  approvals.set(id, {
    id,
    call,
    reason,
    createdAt: new Date().toISOString()
  });
  return {
    ok: false,
    message: `Approval required: ${reason}`,
    requiresApproval: true,
    approvalId: id,
    data: { call, reason }
  };
}

export function listApprovals() {
  return [...approvals.values()];
}

export function consumeApproval(id: string) {
  const approvalItem = approvals.get(id);
  if (approvalItem) approvals.delete(id);
  return approvalItem;
}
