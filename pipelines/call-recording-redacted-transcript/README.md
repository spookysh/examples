# Call recording to redacted transcript

Turn an English call recording into a transcript with personal information replaced by tags such as `[PHONE_NUMBER]`. FFmpeg decodes the audio, a voice activity detector cuts the pauses, Whisper transcribes the speech and a PII model replaces what it finds. The redacted text goes to your storage, and only that step's result returns to your code or your model. [Read the walkthrough](https://spooky.sh/blog/transcribe-call-recordings-redact-pii-ai-agent).

| File | Contents |
| --- | --- |
| [pipeline.ts](pipeline.ts) | The probe and the four-step pipeline as typed functions, and the list of labels |
| [run.ts](run.ts) | Runs the pipeline and prints the counts, the saved file's size and the run's machines, wall time and cost |
| [agent.ts](agent.ts) | A model probes the recording, then writes and runs the pipeline with `spooky_run`. Also a one-tool agent with the pipeline fixed in code |
| [transcript.plan.json](transcript.plan.json), [probe.plan.json](probe.plan.json) | The `spooky_run` arguments for each pipeline, generated from `pipeline.ts` |
| [example.ts](example.ts) | Placeholder inputs and the cost figures used by the checks |

## Run it

You need a Spooky API key, a URL the recording can be downloaded from and a signed upload URL that accepts `text/plain`. The speech must be English. The scripts name the recording `call.mp3` with the type `audio/mpeg`. For another format, change both in `run.ts`.

```sh
export SPOOKY_API_KEY=<YOUR_API_KEY>
npx tsx pipelines/call-recording-redacted-transcript/run.ts "<RECORDING_URL>" "<UPLOAD_URL>"
```

The script prints the recording's duration and audio track count, a line such as `<n> spans replaced` with the count for each label, the size of the saved file, and `4 machines, <ms> ms, $<cost>` for the whole run. The run is capped at $0.10. It never prints the transcript.

The PII model is statistical. It can miss personal information and it can replace harmless text. If it finds nothing, the saved file is the whole transcript, and the script warns you. Read a sample of the output before you rely on it.

To let a model compose the pipeline, also set `OPENAI_API_KEY`. `OPENAI_BASE_URL` and `MODEL` are optional.

```sh
npx tsx pipelines/call-recording-redacted-transcript/agent.ts "<RECORDING_URL>" "<UPLOAD_URL>" "What was replaced in this call?"
```

A model that writes its own plan can write one that returns the unredacted text. Set `FIXED_PIPELINE=1` to give the model a single tool, `redact_call_recording`, that takes no arguments and runs `redactedTranscript()` as written.

## What it costs

These are planning figures for one six-minute call. No recording backs them. Replace each with the wall time your own run reports.

| Step | Size | Action time | Basis | Cost |
| --- | --- | ---: | --- | ---: |
| `ffmpeg.extractAudio` | 8 CU | 3 s | assumed | $0.00008 |
| `vad.trim` | 2 CU | 5 s | assumed | $0.000033 |
| `whisper.transcribe` | 32 CU | 30 s | assumed | $0.0032 |
| `pii.redact` | 16 CU | 10 s | assumed | $0.00053 |
| **Total** | | **48 s** | | **$0.0038** |

The worst case, every step running to its timeout, is $0.0508. Print the tables, including the comparison with a single sandbox, with `npm run pipelines:costs call-recording-redacted-transcript`.

## Change it

- Edit `callLabels` in `pipeline.ts`. A label is a plain name such as `policy number`. The list replaces the tool's defaults, so keep the ones you still want.
- Set `redactionStyle: "mask"` to replace every match with `[REDACTED]`, which hides the kind of information as well.
- If Whisper needs more than its five-minute timeout on your longest calls, add `.timeout(600_000)` after `.compute(32)`. The worst case becomes $0.0828, which the $0.10 budget still covers.

After changing `pipeline.ts`, run `npm run pipelines:plans` to refresh the plan files.
