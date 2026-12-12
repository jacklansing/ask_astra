# ask_astra

Ask [GPT-6.3 Astra](https://developers.openai.com/api/docs/models/gpt-6.3-astra) for a second opinion from Claude. The MCP server runs locally over stdio. Claude launches it on demand. No listening port or separate daemon is required.

## Use in Claude

Open a new Claude Code session in a trusted project or fully quit and reopen Claude Desktop. Try this prompt in a session with the server enabled.

> Use ask_astra to review this function for edge cases. Include the function and its expected behavior in your question, then summarize Astra's suggestions.

The server is named `ask_astra`. Its only tool, `ask_astra`, accepts the following arguments.

| Argument | Description |
| --- | --- |
| `prompt` | Required question and context, up to 500,000 characters. |
| `effort` | Optional reasoning effort. Choose `low`, `medium` (default), `high`, `xhigh`, or `max`. |

Each call starts a fresh [Codex CLI run](https://learn.chatgpt.com/docs/non-interactive-mode) with `gpt-6.3-astra`, using the saved Codex login. It sends the prompt to OpenAI and counts toward that account's usage. Keep secrets out of prompts. Claude must include any relevant snippets or earlier conversation in the request. The server does not attach project files or chat history.

Codex runs in a new temporary directory with a read-only sandbox. The server disables shell tools, apps, plugins, hooks, multi-agent support and web search. It passes the prompt on stdin, returns the final text and discards the temporary directory.

## Request timeout

Each call gets **20 minutes** by default. To change the limit, set `ASTRA_TIMEOUT_MS` in the MCP server’s `env` alongside `CODEX_BIN`. For example, `"ASTRA_TIMEOUT_MS": "3600000"` allows one hour. Use a whole number of milliseconds from 1 to 2,147,483,647. Missing or invalid values use the default.

For long calls, check your client's own timeout. [Claude Code](https://code.claude.com/docs/en/env-vars) has a 30-minute idle limit for local stdio servers by default. For a one-hour Astra limit, put `"timeout": 3660000` alongside `command` in the Claude Code server entry. This gives the server an extra minute to return its result or timeout message.

Start a new Claude Code session or fully quit and reopen Claude Desktop after changing these settings.

## Install or move the server

Use Node.js 22+ and a recent Codex CLI with access to Astra. Run these checks in the project directory.

```sh
npm ci --ignore-scripts
codex login status
npm test
npm run smoke
```

If needed, run `codex login` first. The tests run offline. The smoke check makes one live request and expects `ASTRA_OK`.

### Claude Code

Register once at [user scope](https://code.claude.com/docs/en/mcp#user-scope) for all projects.

```sh
claude mcp add --scope user --transport stdio ask_astra --env "CODEX_BIN=$(command -v codex)" -- "$(command -v node)" "$PWD/server.js"
claude mcp get ask_astra
```

Check from a trusted project if the CLI reports that the current folder is untrusted. In a Claude Code session, use `/mcp` to check the connection.

### Claude Desktop on macOS

Merge the `ask_astra` entry into `mcpServers` in `~/Library/Application Support/Claude/claude_desktop_config.json`. Replace all three example paths with absolute paths from `command -v node`, `pwd` and `command -v codex`. Preserve other settings.

```json
{
  "mcpServers": {
    "ask_astra": {
      "command": "/absolute/path/to/node",
      "args": ["/absolute/path/to/ask_astra/server.js"],
      "env": { "CODEX_BIN": "/absolute/path/to/codex" }
    }
  }
}
```

Fully quit and reopen Claude Desktop. Check [local MCP servers](https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop) in Settings. Local servers require a local client and are unavailable on claude.ai.

## Remove or update

Run `claude mcp remove ask_astra --scope user` for Claude Code. For Desktop, remove just the `ask_astra` entry and restart the app. If you move this folder or change Node or Codex installations, update the saved paths in both clients.
