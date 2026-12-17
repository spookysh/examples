# File briefing agent on Vercel Sandbox

Run the [Node agent](../../shared/runner.ts) inside an existing sandbox. Ask it about the [sample report](../../fixtures/incident.rtf), then ask a follow-up in the same process. Spooky handles document conversion, page rendering and OCR.

1. From the [repository root](../../), run `npm ci` with Node 24.2 or newer.
2. Sign in with the [Vercel Sandbox CLI](https://vercel.com/docs/sandbox/sdk/cli). Replace `my-sandbox` below with the name or ID of a trusted sandbox with Bash and Node 22.15 or newer.
3. Export `SPOOKY_BASE_URL`, `SPOOKY_API_KEY` and `OPENAI_API_KEY` in the local shell. Review the [credential and billing notes](../../README.md#use-real-services) before running.

```sh
sandbox exec my-sandbox -- node --version
npm run agent -- vercel my-sandbox fixtures/incident.rtf \
  "How many server errors were recorded?" "Repeat only the number."
```

Expect one JSON line per answer. The first should include **12,371** and a LibreOffice → PDF → OCR trace. The second uses conversation history. To inspect a local video, substitute the file path and ask “What resolution is this?”

The launcher uses `sandbox exec --stdin` from the standalone `sandbox` CLI. Run it in your linked Vercel project. For a stateless HTTP endpoint, see the [Vercel Function](../../api/).

The [provider command](command.ts) receives a bundle from the [launcher](../../tools/sandbox.ts). It includes the file, up to six questions, and credentials for the model and Spooky. Use a local file up to 16 MiB. Keep the sandbox private and stop it when finished.
