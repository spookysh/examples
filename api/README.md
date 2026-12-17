# Vercel Function

Use [Vercel Sandbox](../agents/vercel-sandbox/) for an interactive agent process. For one question per HTTP request, the [Node.js Function](brief.ts) accepts a raw file up to 4 MiB.

Import the root of this repository as a Vercel project using the Other framework preset. The [configuration](../vercel.json) copies the synthetic report into the static output directory. Set the three required [service variables](../README.md#use-real-services) plus a random `AGENT_TOKEN` in your project. Use a separate token generated with `openssl rand -hex 32`. Keep access restricted and add rate limits before sharing.

With the local shell variables `ORIGIN` and `AGENT_TOKEN` pointing to your deployment and client token, run from the repository root.

```sh
curl --fail-with-body "$ORIGIN/api/brief" \
  -H "Authorization: Bearer $AGENT_TOKEN" \
  -H "X-File-Format: rtf" \
  -H "X-Question: How many errors?" \
  --data-binary @fixtures/incident.rtf
```

The JSON includes the question, an answer and the tool pipeline. Each request starts a new conversation. Use the lowercase file extension as the format and encode the question with `encodeURIComponent` if it contains special characters. Keep sensitive text out of headers that may be logged. See the [Vercel Functions guide](https://vercel.com/docs/functions) for the fetch handler convention.
