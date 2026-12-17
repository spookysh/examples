# Cloudflare Agents SDK

Run `npm ci` and `npm run demo` from the [repository root](../../README.md) for a browser preview with scripted responses. To use real services, create `agents/cloudflare-agents/.dev.vars` with your [credentials](../../README.md#use-real-services). Generate the client token separately with `openssl rand -hex 32`.

```dotenv
AGENT_TOKEN=replace_with_a_random_token
SPOOKY_BASE_URL=https://your-context.example
SPOOKY_API_KEY=replace_with_your_context_key
OPENAI_API_KEY=replace_with_your_model_key
```

Run `npm run dev` at the root. Open the local URL and enter the agent token. Attach [incident.rtf](../../fixtures/incident.rtf) and ask “How many errors are in this report?” This starts local workerd against the configured live endpoints.

```text
Browser ── question + file ──► Worker ── question + tool reference ──► BriefingAgent
                                 │                                      │
                                 │ encrypted file                       └── model
                                 ▼
                            Spooky Context
                                 │
                       LibreOffice → PDF → OCR
```

The [Worker](src/index.ts) holds the incoming stream and passes a one-use callback to an [Agent](https://developers.cloudflare.com/agents/agent-class/) over [Workers RPC](https://developers.cloudflare.com/workers/runtime-apis/rpc/). When the model selects a tool, the Worker starts the pipeline. The Durable Object receives extracted evidence. The upload and intermediate files stay outside the Durable Object.

The upload limit here is 64 MiB. Each tab has a thread ID. The agent retains six exchanges with tool names and transport. **Clear history** removes the saved turns in the current thread. Answers may contain sensitive details.

This is a single-user demo. Anyone with the token and thread ID can access that thread. Before sharing a deployment, scope IDs to authenticated users and add quotas. The [configuration](wrangler.toml) includes the SQLite migration, disables workers.dev and preview URLs, and defines no public route.
