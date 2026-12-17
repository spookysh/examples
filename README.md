# Spooky examples

Give a small agent tools for video, speech, and documents. Run the same file briefing agent on five platforms. The model selects a tool, Spooky runs the native programs, and the agent answers from the result.

## Try the agent without API keys

Use Node.js 24.2 or newer and npm. The terminal demo also needs Bash.

```sh
git clone https://github.com/spookysh/examples.git
cd examples
npm ci
npm run demo
```

Open the local link printed in your terminal. Click **Try a sample report**, then ask “How many errors was that?” The first turn uses LibreOffice, a PDF renderer and OCR. The follow-up reuses the answer. To run the same conversation in a terminal, use `npm run demo:node`.

Both previews use a scripted model and local HTTP fixtures. The agent runs locally and returns sample results even if you upload your own file. Use sample data only.

![Cloudflare agent showing 12,371 server errors in the sample report and the three tools used](docs/briefing.png)

## Pick a host

| Guide | Where the agent runs | Conversation history |
| --- | --- | --- |
| [Cloudflare Agents SDK](agents/cloudflare-agents/) | Worker and Durable Object | Last six turns per thread |
| [Fly Sprites](agents/fly-sprites/) | Node.js in a Sprite | Up to six turns per command |
| [boat.dev](agents/boat/) | Node.js over SSH | Up to six turns per command |
| [Daytona](agents/daytona/) | Node.js in a Daytona sandbox | Up to six turns per command |
| [Vercel Sandbox](agents/vercel-sandbox/) | Node.js in a Vercel sandbox | Up to six turns per command |
| [Vercel Function](api/) | Node.js HTTP handler | One turn per request |

## What to ask

| Attachment | Example question | Native tools |
| --- | --- | --- |
| MP4 | What codec and frame rate does this use? | FFmpeg |
| MP4 or WAV | What did the speaker promise to send? | FFmpeg → Whisper |
| PDF | What does page 2 say? | PDF renderer → OCR |
| DOCX or RTF | How many errors are in this report? | LibreOffice → PDF renderer → OCR |

The [agent](shared/agent.ts) uses the AI SDK and an OpenAI-compatible Chat Completions endpoint. Its [file tools](shared/files.ts) bind one attachment to one Spooky run. The model can choose an action and a page number from 1 to 50. Only extracted text or metadata goes back to the model. The text preview is limited to 6,000 characters. Reattach the file to inspect another page.

The [Spooky HTTP client](shared/spooky.ts) starts the run while the [encrypted upload](shared/upload.ts) is in progress. Each native step runs in an Orb. Intermediate files move directly between Orbs. The host requests four shared vCPUs and 1 GB per Orb with a $0.05 Spooky budget per run. This is a configured budget. Model and host charges are separate.

## Use real services

The host guides use these settings. Live calls require access to a Spooky Context and a model that supports required tool calls. The repository uses the Context HTTP API and has no private package dependencies.

| Variable | Purpose |
| --- | --- |
| `SPOOKY_BASE_URL` | HTTPS origin of your Context, without a trailing `/v1` |
| `SPOOKY_API_KEY` | Scoped Spooky credential |
| `OPENAI_API_KEY` | Model provider credential |
| `OPENAI_BASE_URL` | Optional Chat Completions base URL, including `/v1` |
| `MODEL` | Optional model ID, defaults to `gpt-4.1-mini` |
| `SPOOKY_REGION` | Optional placement region, defaults to `iad` |
| `AGENT_TOKEN` | Separate random client token for the Worker and Function only |

For a local live check, export the first three variables in your shell and run from the repository root.

```sh
npm run agent -- local local fixtures/incident.rtf "How many errors?" "Repeat only the number."
```

**For remote sandboxes, use a trusted machine and short-lived credentials.** The [launcher](tools/sandbox.ts) sends the bundled [Node agent](shared/runner.ts), local file, questions, and both API keys over the provider CLI’s stdin. A sandbox operator can read them. Avoid logging stdin and keep sensitive text out of shell history. The launcher targets an existing sandbox and leaves it running. Stop it when finished.

## Check a change

```sh
npm run typecheck
npm test
npm run check:worker
```

The tests exercise local workerd, conversation recovery, file streaming, the Vercel handler, and the actual bundled agent through local stand-ins for each CLI. They use no provider accounts and perform no deployments. The Worker check is a dry run.
