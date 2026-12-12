import { strict as assert } from "node:assert";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";
import { getTimeoutMs } from "./timeout.js";

const client = new Client({ name: "astra-smoke", version: "1.0.0" });
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [fileURLToPath(new URL("./server.js", import.meta.url))],
  env: {
    CODEX_BIN: process.env.CODEX_BIN || "codex",
    CODEX_HOME: process.env.CODEX_HOME,
    ASTRA_TIMEOUT_MS: process.env.ASTRA_TIMEOUT_MS,
  },
});

try {
  await client.connect(transport);
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(tool => tool.name), ["ask_astra"]);
  const result = await client.callTool({
    name: "ask_astra", arguments: { prompt: "Reply with just ASTRA_OK", effort: "low" },
  }, undefined, { timeout: Math.min(getTimeoutMs(process.env.ASTRA_TIMEOUT_MS) + 10_000, 2_147_483_647) });
  assert.equal(result.content[0].text, "ASTRA_OK");
  console.log("ask_astra returned ASTRA_OK");
} finally {
  await client.close();
}
