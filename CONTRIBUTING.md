# Contributing to Creator MCP

Thanks for helping. This project values small, well-tested changes over large ones.

## Setup

Requires Node.js 22.12+ (the test runner, vitest 5, needs it).

```bash
git clone https://github.com/buildcoolshit/creator-mcp.git
cd creator-mcp
npm install
npm test
npm run demo
```

No API keys are needed: mock mode (`CREATOR_MCP_MOCK=1`) is the default. To try real connectors, `cp .env.example .env` and fill in only what you need. Never commit `.env`.

## Scripts

| Command | What it does |
|---|---|
| `npm run build` | Compile TypeScript to `dist/` |
| `npm test` | Run the vitest suite once |
| `npm run typecheck` | Type-check src, examples and tests without emitting |
| `npm run lint` | ESLint (flat config, typescript-eslint) |
| `npm run format` | Prettier (CI runs `prettier --check .`) |
| `npm run demo` | Run all 5 tools against mock data with formatted output |
| `npm run dev` | Run the server from source with `tsx` (stdio) |
| `npm start` | Run the built server (stdio) |
| `npm run start:http` | Run the built server over Streamable HTTP on `127.0.0.1:8787/mcp` |

## Ground rules

- **Read-only in v1.** Don't add tools that post, edit, schedule or delete. Write actions are a roadmap item and will be gated behind `CREATOR_MCP_ALLOW_WRITES` plus per-tool confirmation.
- **Official APIs only.** No scraping, no unofficial endpoints, no password handling.
- **The contract is fixed.** Tool names, input fields and output shapes live in `src/types.ts` and the tool schemas. Changing them is a breaking change and needs an issue first.
- **Mock data is always labelled.** Mock connectors must set `isMock: true` so results carry `source: "mock"`, `mock: true` and the note.
- **No secrets in logs.** Use the logger in `src/lib/logger.ts` (stderr, redacted). Never `console.log` in server code: stdout is the stdio protocol channel.
- **Handlers never throw.** Wrap work in `try/catch` and return `toFailure(source, err)`.

## Adding a connector

1. **Interface.** Implement `SocialConnector` or `DeadlineConnector` from `src/connectors/types.ts`. If you need a new kind of connector, open an issue to discuss the interface first.
2. **Real client.** Add `src/connectors/<name>.ts`:
   - read credentials from `Config` (add new env vars in `src/lib/config.ts` and document them in `.env.example`);
   - throw `missingCredential("<name>", ["ENV_VAR", …])` at **call time** when credentials are missing;
   - `fetch` with a 10s timeout, retry once on network/5xx, map `429` → `RATE_LIMITED`, `401`/`403` → `AUTH_FAILED`;
   - never put tokens in error messages or logs; request the narrowest read-only scope.
3. **Mock.** Add realistic seed data and a mock implementation in `src/connectors/mock-data.ts` with `isMock: true`.
4. **Wire it up** in `createConnectors()` in `src/connectors/index.ts`, including the cache wrapper.
5. **Tests.** Cover the mock in `tests/connectors.mock.test.ts`, and the error mapping of the real client with a stubbed `fetch` (no real network in tests).
6. **Docs.** Add a section to `docs/connectors.md` and a row to the README's "Real connectors" table: env vars, where to get them, scopes, app review status.

## Adding a tool

1. **Pure logic first.** Put the computation in `src/tools/<name>-logic.ts` as pure functions (no network, no `Date.now()`, no randomness; take `now` as a parameter). This is where most tests go.
2. **Output type.** Add the `data` shape to `src/types.ts`.
3. **ToolDefinition.** Create `src/tools/<name>.ts` exporting `export const <camelName>Tool: ToolDefinition<…>` with `name` (snake_case), `title`, `description` (say what it returns and when to use it), a zod `inputSchema` with bounds and defaults, `readOnly: true`, and a `handler` that fetches via `ctx.connectors`, calls the logic, and returns `ok(source, data, connector.isMock)` or `toFailure(...)`.
4. **Register** it in the `tools` array in `src/tools/index.ts`.
5. **Tests.** Unit tests for the logic, plus a handler test in `tests/tools.test.ts` using mock connectors and an injected clock.
6. **Docs + demo.** Add a row to the README tool table and `docs/architecture.md`; add a section to `examples/demo.ts` if it helps the story.

## Pull request checklist

- [ ] `npm test` passes
- [ ] `npm run build` (or `npm run typecheck`) passes with no errors
- [ ] `npm run demo` still runs cleanly
- [ ] No secrets, tokens, `.env` or key files in the diff (`git diff --cached | grep -iE "token|secret|key"` and check the hits)
- [ ] Nothing new written to stdout from server code; logs go through the logger
- [ ] Mock data is labelled (`isMock: true` → `source: "mock"`, `mock: true`, note)
- [ ] New tools are read-only and validate input with bounds
- [ ] Docs updated (README tables, `docs/`, `.env.example`) for any new tool, connector or env var
- [ ] No invented metrics or claims in docs

## Reporting security issues

Please don't open a public issue. See [docs/security.md](docs/security.md#reporting-a-vulnerability).

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
