# AI providers: verified facts and adapter rules

The spec says: **never invent API endpoints, model names or authentication methods.**
This file is the single record of what has been verified from official documentation, what has not,
and the rules every provider adapter follows. Adapters are written against this file only.

Provider availability in this release:

| Provider | Status |
|---|---|
| `MOCK` | Available. Rule-based, offline, clearly labelled as simulated. Default for development. |
| `META_MUSE` | Available. Adapter written from the official docs below. **Not exercised against the live API during development** (see "Not verified"). |
| `GEMINI`, `OPENAI`, `CUSTOM` | Not available yet (Phase 2). The settings page shows them as unavailable. No endpoints are guessed. |

## Meta Model API (Muse)

Official documentation: <https://dev.meta.ai/docs/quickstart>.
Pages were read on 2026-12-15; the fetch tool returned stored copies dated 2026-10-27, so
**re-check pricing and model IDs before launch.**

| Item | Verified value | Source page |
|---|---|---|
| Base URL | `https://api.meta.ai/v1` | quickstart |
| Authentication | `Authorization: Bearer <API key>` | quickstart |
| Where a key is created | dev.meta.ai, API keys, Create API key | quickstart |
| Key format | **Not documented.** Do not validate keys by pattern. | n/a |
| Chat endpoint (used) | `POST /v1/chat/completions` (OpenAI-compatible) | protocols/chat-completions |
| Connectivity check (used) | `GET /v1/models` (optional `client` query parameter; response body shape not shown, so treat HTTP 200 as success and do not parse it strictly) | api-reference/models/list-models |
| Also exists (not used) | `POST /v1/responses`, which Meta recommends for new work | quickstart, tool-calling |
| Standard models | `muse-spark-1.3`, `muse-spark-1.2`, `muse-spark-1.1`, `muse-wonder-1.0` | quickstart, pricing-rate-limits |
| Contributor-mode models | `muse-spark-1.3-contributor`, `muse-spark-1.2-contributor`. Data terms not verified, so **never offered by default.** | pricing-rate-limits |
| Speech to text model | `muse-voice-transcribe-1.0` (Phase 4, not implemented) | pricing-rate-limits |

### Chat Completions request

- Required: `model`, `messages`. Roles: `system`, `developer`, `user`, `assistant`, `tool`.
- Optional and used: `max_completion_tokens` (`max_tokens` is deprecated), `stream`, `tools`, `parallel_tool_calls`.
- `temperature` is 0 to 2 (default 1.0). The docs advise leaving it unset. Use `temperature` or `top_p`, not both.
- `n` supports only `1`. `reasoning_effort: "none"` returns HTTP 400 on Muse Spark, so **never send it.**
- HTTP 400 if sent: `stop`, `logprobs: true`, `logit_bias`, `prediction`, `modalities`, `audio`, `web_search_options`, `text.format`. `frequency_penalty` and `presence_penalty` are not supported either.

### Tool calling (Chat Completions)

- Declare tools as `{ "type": "function", "function": { "name", "description", "parameters": <JSON Schema> } }`.
- Function names must match `^[a-zA-Z0-9_.-]+$` and contain at most one dot. Every FORMA tool name (`search_products`, ...) complies.
- `tool_choice`: only `"auto"` (the default) is supported. `"none"`, `"required"` and named choices return HTTP 400, so the sales agent **cannot force a tool call** and must not rely on that.
- The assistant reply carries `tool_calls: [{ id, type: "function", function: { name, arguments } }]` with `finish_reason: "tool_calls"`. `arguments` is a JSON **string**, so it is parsed and validated with the tool's Zod schema before anything runs.
- To continue, append the full assistant message including its `tool_calls`, then one `{ "role": "tool", "tool_call_id", "content" }` message per call. Omitting the assistant message returns HTTP 400.
- `parallel_tool_calls` defaults to `true`, so one turn can contain several calls.

### Streaming

`stream: true` with `Accept: text/event-stream`. Server-sent events, each line prefixed `data: `, ending with `data: [DONE]`.
Chunks carry `choices[0].delta.content`; tool call deltas are accumulated by `index`. Streaming requests are exempt from the non-streaming time limit (HTTP 504 `gateway_timeout`).

### Usage, limits, pricing

- Response `usage`: `prompt_tokens`, `completion_tokens`, `total_tokens`. Written to `ai_usage_logs`.
- Rate limits are **per team, not per key**: Standard Muse Spark and Muse Wonder 3,000 requests/min and 4,000,000 tokens/min.
- Headers on successful token responses: `x-ratelimit-limit-tokens`, `x-ratelimit-remaining-tokens`, `x-ratelimit-limit-requests`, `x-ratelimit-remaining-requests`.
- HTTP 429: retry with exponential backoff and jitter starting around 500 ms; wait at least `Retry-After` when present.
- Standard pricing per 1M tokens ("$", currency code not stated): `muse-spark-1.3/1.2/1.1` input 1.25, cached input 0.15, output 4.25. `muse-wonder-1.0` input 4.00, cached 0.20, output 20.00. Muse Voice Transcribe 0.18 per hour of audio.
  Pricing lives in provider **config**, not in code, and every cost figure shown in the UI is labelled an estimate.

## Not verified (do not assume)

1. **The API key supplied during development has not been tested.** `api.meta.ai` was blocked by the development sandbox's network policy, so no request was ever sent. Whether the key is valid, and which models it can reach, is unknown until the **Test** button is used in a real deployment.
2. The models catalogue page (<https://dev.meta.ai/docs/models>) could not be fetched. Per-model context windows and modality support are therefore unknown. Vision is reported as unavailable for Meta Muse until the media understanding page is read and implemented.
3. The speech-to-text request format was not read. Transcription is reported as unavailable until Phase 4.
4. The terms of Contributor mode.
5. How well Muse Spark handles Sinhala and Singlish. Evaluate in the Test Playground (Phase 4) before relying on it.
6. The exact 4xx/5xx error body. Docs only say "OpenAI-style error envelope". Adapters read `error.message` when present and otherwise fall back to the HTTP status text.

## Adapter rules (all providers)

- **Fixed base URLs.** The administrator cannot edit the Meta base URL. A free-form URL would be an SSRF vector; the `CUSTOM` provider will need an https-only, public-IP-only allowlist before it exists.
- **Credentials**: encrypted with AES-256-GCM (`APP_ENCRYPTION_KEY`) into `ai_providers.credentials_enc`. Decrypted only inside the adapter call. The API never returns a credential; it returns only whether one is configured.
- **Redaction**: the `Authorization` header, credentials and full request bodies are never logged. Error messages are stripped of anything resembling a bearer token before logging or returning them.
- **Retries**: HTTP 429, 408 and 5xx are retried at most 3 times with exponential backoff, jitter and `Retry-After`. HTTP 400, 401 and 403 are never retried.
- **Timeouts**: every request has an abort timeout (45 s non-streaming).
- **Tool arguments** are untrusted model output: parsed, validated with the tool's Zod schema, authorised for the tenant, then executed. Prices, stock, discounts and totals are always computed by the backend.
- **Customer text** only ever appears as `user` content. It is never concatenated into the system prompt.
- **Spend control**: usage is recorded per request; the monthly limit on `ai_providers` is enforced before a call is made.
- **Keys in chat**: credentials pasted into a chat are never written to source, `.env.example`, docs, test fixtures or the delivered archive. Real keys belong in the Settings page (encrypted) or a deployment secret store.
