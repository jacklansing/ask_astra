import { strict as assert } from "node:assert";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { formatDuration, getTimeoutMs } from "./timeout.js";

test("defaults to 20 minutes and rejects invalid or overflowing timeouts", () => {
  for (const value of [undefined, "", "0", "-1", "2.5", "abc", "2147483648"]) {
    assert.equal(getTimeoutMs(value), 1_200_000);
  }
  assert.equal(formatDuration(getTimeoutMs()), "20 minutes");
  assert.equal(getTimeoutMs("900000"), 900_000);
  assert.equal(formatDuration(60_000), "1 minute");
  assert.equal(formatDuration(45_000), "45 seconds");
});

test("ask_astra over stdio with a local Codex stand-in", async t => {
  const dir = await mkdtemp(join(tmpdir(), "astra-test-"));
  const bin = join(dir, "fake codex");
  const client = new Client({ name: "test", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    await rm(dir, { recursive: true, force: true });
  });
  await writeFile(bin, `#!/bin/sh
prompt=$(cat)
echo "private diagnostic: $prompt" >&2
case "$prompt" in
  fail) exit 1 ;;
  empty) exit 0 ;;
  slow) sleep 0.6 ;;
esac
printf '%s\\n' "$@" "$prompt"
`, { mode: 0o700 });
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: ["server.js"], env: { CODEX_BIN: bin },
  }));
  const ask = args => client.callTool({ name: "ask_astra", arguments: args });

  await t.test("advertises one tool", async () => {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(tool => tool.name), ["ask_astra"]);
  });

  await t.test("sends literal multiline input through stdin with the requested model", async () => {
    const prompt = "--model other\n$(echo unexpected) '☀'";
    const result = await ask({ prompt });
    assert.ok(!result.isError);
    const text = result.content[0].text;
    assert.match(text, /^exec\n--model\ngpt-6\.3-astra\n/);
    assert.match(text, /--sandbox\nread-only\n/);
    assert.match(text, /--ephemeral\n/);
    assert.ok(text.endsWith('model_reasoning_effort="medium"\n-\n' + prompt));
    assert.doesNotMatch(text, /private diagnostic/);
  });

  await t.test("applies effort per call", async () => {
    const result = await ask({ prompt: "question", effort: "high" });
    assert.match(result.content[0].text, /model_reasoning_effort="high"/);
  });

  await t.test("stops a slow call at the configured timeout and stays usable", async t => {
    const short = new Client({ name: "timeout-test", version: "1.0.0" });
    t.after(() => short.close());
    await short.connect(new StdioClientTransport({
      command: process.execPath, args: ["server.js"],
      env: { CODEX_BIN: bin, ASTRA_TIMEOUT_MS: "200" },
    }));
    const call = prompt => short.callTool({ name: "ask_astra", arguments: { prompt } });
    const result = await call("slow");
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /timed out after 200 ms/);
    assert.ok(!(await call("quick")).isError);
    assert.ok(!(await ask({ prompt: "slow" })).isError);
  });

  await t.test("rejects invalid input", async () => {
    for (const args of [{}, { prompt: "  " }, { prompt: "hi", effort: "invalid" }]) {
      assert.equal((await ask(args)).isError, true);
    }
  });

  await t.test("reports empty and failed calls without leaking diagnostics", async () => {
    for (const prompt of ["fail", "empty"]) {
      const result = await ask({ prompt });
      assert.equal(result.isError, true);
      assert.doesNotMatch(result.content[0].text, /private diagnostic/);
    }
  });
});
