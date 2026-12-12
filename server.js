import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { formatDuration, getTimeoutMs } from "./timeout.js";

const timeoutMs = getTimeoutMs(process.env.ASTRA_TIMEOUT_MS);
const run = promisify(execFile);
const server = new McpServer({ name: "ask_astra", version: "1.0.0" });

async function askAstra(prompt, effort, signal) {
  const cwd = await mkdtemp(join(tmpdir(), "ask_astra-"));
  try {
    const args = [
      "exec", "--model", "gpt-6.3-astra", "--ephemeral", "--ignore-user-config",
      "--skip-git-repo-check", "--sandbox", "read-only",
      "--disable", "shell_tool", "--disable", "apps", "--disable", "plugins",
      "--disable", "hooks", "--disable", "multi_agent",
      "-c", 'web_search="disabled"', "-c", 'approval_policy="never"',
      "-c", `model_reasoning_effort="${effort}"`, "-",
    ];
    const { HOME, PATH, TMPDIR, CODEX_HOME } = process.env;
    const call = run(process.env.CODEX_BIN || "codex", args, {
      cwd, env: { HOME, PATH, TMPDIR, CODEX_HOME }, signal,
      timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024,
    });
    // A failed or cancelled CLI can close its pipe before a long prompt finishes.
    call.child.stdin?.on("error", () => {});
    call.child.stdin?.end(prompt);
    const { stdout } = await call;
    return stdout.trimEnd();
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

function failureMessage(error) {
  // Codex echoes input and diagnostics to stderr. Never forward that stream.
  if (error.code === "ENOENT") return "Codex CLI not found. Check CODEX_BIN.";
  if (error.name === "AbortError") return "Astra request cancelled.";
  if (error.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") return "Response too large. Ask for a shorter answer.";
  if (error.killed) return `Astra timed out after ${formatDuration(timeoutMs)}. Try a smaller question or increase ASTRA_TIMEOUT_MS.`;
  return "Astra request failed. Check codex login status, model access, usage limits and network connectivity.";
}

server.registerTool("ask_astra", {
  description: "Ask GPT-6.3 Astra for a second opinion, code review or analysis via OpenAI. Each call is independent. Include relevant text or code in the prompt, omitting secrets.",
  inputSchema: {
    prompt: z.string().trim().min(1).max(500_000).describe("Self-contained question with context"),
    effort: z.enum(["low", "medium", "high", "xhigh", "max"]).default("medium"),
  },
  annotations: { readOnlyHint: true, openWorldHint: true },
}, async ({ prompt, effort }, { signal }) => {
  try {
    const text = await askAstra(prompt, effort, signal);
    if (text) return { content: [{ type: "text", text }] };
    return { isError: true, content: [{ type: "text", text: "Astra returned no text." }] };
  } catch (error) {
    return { isError: true, content: [{ type: "text", text: failureMessage(error) }] };
  }
});

await server.connect(new StdioServerTransport());
for (const event of ["SIGINT", "SIGTERM"]) process.once(event, () => server.close());
process.stdin.once("end", () => server.close());
