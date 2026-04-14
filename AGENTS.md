# AGENTS.md

## Project Overview
Web UI Browser MCP is a local MCP server for authenticated UI auditing in Chrome. It launches a dedicated Chrome profile, connects through CDP, captures selected components, assets, runtime clues, and traces, then writes reports under `~/Downloads/Web UI Browser MCP/`.

## Safety and Scope
- Only work on company-owned or explicitly authorized sites.
- Keep `readOnly` as the default for `action.run`.
- Do not remove or weaken allowed-domain checks, profile isolation, or the `ALLOW_INTERACTION` confirmation gate.
- Preserve redaction for cookies, authorization headers, tokens, and similar secrets in any exported artifacts.
- Do not reuse the user's main Chrome profile; the project expects its own profile under `.profiles/`.

## Repository Layout
- `src/server.js`: MCP entry point and tool registry.
- `src/chrome-session.js`: Chrome/CDP orchestration, capture flows, and report generation.
- `src/browser-scripts.js`: injected browser scripts for picker, trace, and snapshot capture.
- `src/extension-bridge.js`: local bridge on `127.0.0.1:48231` for Chrome extension state sync.
- `src/mcp-protocol.js`: JSON-RPC framing and message dispatch.
- `src/cdp-client.js`: low-level Chrome DevTools Protocol client.
- `src/reporting.js`: report writing, asset saving, and zip export.
- `src/utils.js`: shared utilities.
- `src/floating-ui/`: Preact-based floating Inspector UI built with Vite (`npm run build:float`). Entry at `src/floating-ui/main.jsx`; injected into pages by the extension.
- `extension/`: Manifest V3 permission center and picker bridge.
- `demo/`: static demo site used by `scripts/live-demo.mjs`.
- `scripts/`: smoke test, live demo, and extension-state inspection helpers.

## Development Rules
- Keep the codebase in ESM JavaScript. Node.js 22 or newer is required.
- Prefer focused changes over broad refactors.
- Prefer reusable component boundaries for repeated UI patterns. If two places render the same kind of control, extract a shared component or style primitive instead of duplicating markup and behavior; keep wrappers responsible only for local labels, layout, or state wiring.
- Preserve the JSON-RPC framing in `src/mcp-protocol.js`.
- If you change the extension state schema, update both `extension/background.js` and `src/extension-bridge.js`.
- If you change injected browser behavior, verify overlays, listeners, and temporary markers still clean up correctly.
- Avoid adding dependencies unless there is a clear reason.

## Common Commands
- `npm run start`
- `npm run smoke`
- `npm run live-demo`
- `npm run show-extension-state`

## Validation
- Use `npm run smoke` for protocol-level changes.
- Use `npm run live-demo` for end-to-end changes touching Chrome/CDP, picker behavior, traces, or reporting.
- After report changes, verify the output under the latest `run-*` directory in `~/Downloads/Web UI Browser MCP/`.

## Product Workflow

Product specs live in `ProductDoc/` and must follow this status pipeline:

```
Todo → InProgress → InReview → Done
```

- A new requirement starts as a `.md` file in `ProductDoc/todo/`.
- When work begins, move the file to `ProductDoc/InProgress/`.
- When ready for review, move it to `ProductDoc/InReview/`.
- When accepted and shipped, move it to `ProductDoc/Done/`.

Never skip stages or move files backwards without an explicit reason.

## Reporting Notes
- Reports are markdown, JSON, screenshots, downloaded assets, and zip archives inside each `run-*` folder.
- Keep artifact names stable and filesystem-safe.
