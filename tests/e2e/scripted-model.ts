import type { Page } from "@playwright/test";

export type Reply = { text: string } | { tool: string; args: Record<string, unknown> | ((lastResult: string) => Record<string, unknown>) };
export interface ModelRequest {
  messages: { role: string; content: string | null }[];
  tools?: { function: { name: string } }[];
}

const FAKE_KEY = "otk_v1_scripted_stand_in_key";

/** Answer the page's model requests from a script, in order. No real model is called. */
export async function scriptModel(page: Page, replies: Reply[]): Promise<ModelRequest[]> {
  const requests: ModelRequest[] = [];
  await page.route("https://api.otari.ai/**", async (route) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (!route.request().url().endsWith("/chat/completions")) {
      return route.fulfill({ json: { data: [{ id: "alibaba/qwen3.8-flash" }] }, headers });
    }
    const request = route.request().postDataJSON() as ModelRequest;
    const reply = replies[requests.length] ?? { text: "The script has no more replies." };
    requests.push(request);
    const lastResult = request.messages.findLast((message) => message.role === "tool")?.content ?? "";
    const delta =
      "text" in reply
        ? { role: "assistant", content: reply.text }
        : {
            role: "assistant",
            tool_calls: [{ index: 0, id: `call_${requests.length}`, type: "function", function: { name: reply.tool, arguments: JSON.stringify(typeof reply.args === "function" ? reply.args(lastResult) : reply.args) } }],
          };
    const chunks = [
      { choices: [{ index: 0, delta }] },
      { choices: [{ index: 0, delta: {}, finish_reason: "text" in reply ? "stop" : "tool_calls" }] },
    ];
    return route.fulfill({
      headers: { ...headers, "content-type": "text/event-stream" },
      body: `${chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join("")}data: [DONE]\n\n`,
    });
  });
  return requests;
}

export async function openWithKey(page: Page, url: string): Promise<void> {
  await page.goto(url);
  // The runtime opens its settings panel by itself while a key is missing.
  await page.locator("#assistant-status").getByText("needs your AI provider key").waitFor();
  await page.locator("#ns-key").fill(FAKE_KEY);
  await page.getByRole("button", { name: "Save and start" }).click();
  await page.getByText("Assistant connected to this page.").waitFor();
}

export async function ask(page: Page, text: string): Promise<void> {
  await page.locator("#ns-input").fill(text);
  await page.locator("#agent-app").getByRole("button", { name: "Send" }).click();
}
