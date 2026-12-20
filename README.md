# MindCare

## Personal profile and response preferences

For an existing Supabase project, check the applied migration history and apply only missing files from `supabase/migrations/` in the dependency order listed in `START_HERE.md`. Do not rerun already-applied migrations or run the fresh-install schema against an existing database. For a brand-new project, run `supabase/schema.sql`. Keep the fresh schema and migration contract tests aligned as either changes. Profile and application data access uses the signed-in user's JWT and Supabase Row Level Security.



MindCare is a mental-wellbeing support application built with React + Vite, FastAPI, Groq inference, and Supabase (PostgreSQL + Supabase Auth).

> **Safety notice:** MindCare is a wellness-support prototype, not a medical device, diagnostic tool, or emergency service. The user-facing PHQ-9 is a screening instrument, not a diagnosis. Legacy GAD-7 database fields and API support remain for backward compatibility but are not exposed as a new public check-in. Previously saved GAD-7 results remain historical data and may appear in Insights. Facial-expression labels, text sentiment, and the weighted wellbeing indicator are not clinically validated risk assessments. Do not use them to make clinical decisions.

## Production-oriented stack

- **Frontend:** React 18, Vite, Tailwind CSS
- **API:** Python 3.11+, FastAPI, Pydantic, async HTTPX
- **Identity:** Supabase Auth (email/password access tokens)
- **Database:** Supabase PostgreSQL through PostgREST using the signed-in user's JWT; Row Level Security is enabled
- **LLM/agent:** LangGraph, LangChain tools and AsyncGroq with bounded tool calling. Default text model `openai/gpt-oss-20b` (overridable via `GROQ_CHAT_MODEL`)
- **Vision:** Groq's configurable `qwen/qwen3.8-27b` vision model; explicit unavailable state if the provider fails
- **Retrieval:** local BM25 and 256-dimensional static embeddings with page citations
- **Tests:** pytest and Node's built-in test runner; integration tests requiring external credentials are intentionally not run against production data

No MongoDB driver or MongoDB fallback is included. Normal data operations use caller access tokens for PostgREST and Storage, so RLS remains active. A Supabase service-role key is optional and used only by the server-side account deletion endpoint; it is never sent to the browser.

## How the chat workflow works

Both chat endpoints use [one LangGraph workflow](backend/services/groq_service.py). The router handles authentication, saved-turn replay and safety follow-up first. The graph has no persistent checkpointer and disables tracing for these turns.

1. **Prepare context.** When memory is enabled, select up to three approved notes from the account’s latest 20. Matching uses normalized word overlap with Hindi and Hinglish aliases. An explicit request to list memories can include recent notes. Profile shows the full set.
2. **Choose a response.** Groq can reply directly or request [typed LangChain tools](backend/services/wellness_tools.py) for local search and grounding. The registry contains no write actions.
3. **Check the search.** An empty result can trigger one local retry with the original short question. The graph caps work at three tool calls and two model calls. The original message is also checked for out-of-scope topics.
4. **Finish the turn.** The app validates citation markers before displaying them. Live progress events use fixed step names. The router handles storage and sends the final confirmation.

To try the different paths, open a new chat, pick **Help me focus** and send the draft. Open any source under the answer. For a direct conversation, select **Just listen** and describe your day. To keep a preference, use **Save note** under your message, edit the text and explicitly confirm. Saved notes survive deletion of the original chat. Profile controls whether the assistant can use them.

Run `python -m pytest tests/test_chat_graph.py tests/test_groq_streaming.py tests/test_retrieval.py -q` in `backend/` to exercise these branches with synthetic input and mocked model responses.

## How MindCare finds and cites references

The read-only search tool ranks 13 page-specific summaries from two PDFs. The index uses BM25 on topic terms plus cosine similarity between pooled word embeddings. A small Hindi and Hinglish vocabulary maps common phrases to English topics. Support for other wording is limited. The clinical handbook and unlisted PDFs are excluded. See [the corpus](backend/documents/passages.json) and [maintenance notes](backend/documents/README.txt).

Search runs in the API process with no embedding service, model download, database migration or new key. Groq still receives the chat context and retrieved summaries for generation. A changed PDF is skipped. If vector verification fails, BM25 remains available. Check `/api/health` for the retrieval mode and passage count. An example of a healthy index is `{"mode":"hybrid","passages":13}`.

The model chooses when to search. At most two results per lookup and four distinct results per turn are available. Chat returns only references with valid markers such as `[S1]` from this turn. Expand **View source** to see a paraphrase, the original PDF title, page and link. Citation metadata is stored with the assistant message so a replay does not require a new search. Marker validation establishes reference identity. It cannot establish whether every generated claim follows from the cited text.

### Offline evaluation

From `backend/`, run `python -m evals.retrieval` and `python -m pytest tests/test_retrieval.py -q`. The latter also runs in the existing CI suite. The 104 synthetic examples in [queries.tsv](backend/evals/queries.tsv) include 72 answerable questions and 32 that should return no passage. The evaluation reports top-1 accuracy by language, hit rate and reciprocal rank at two, abstention and individual misses.

| Search configuration | Correct first result | Correct abstention |
| --- | ---: | ---: |
| Same corpus and filters, lexical only | 62/72 | 32/32 |
| Hybrid | 70/72 | 32/32 |

These are development regression results. They measure this small retrieval fixture, not real-world clinical performance, tool selection or answer quality. Indirect expressions such as “butterflies before speaking on stage” can still miss. The tests use mocked generation to check streaming, citation integrity and replay.

### Rebuilding the optional embedding asset

The bundled 786-word vocabulary comes from [MinishLab Potion Base 8M](https://huggingface.co/minishlab/potion-base-8M/tree/bf8b056651a2c21b8d2565580b8569da283cab23) under the [MIT license](backend/documents/POTION_LICENSE.txt). The build keeps up to ten neighbouring whole words per known search term and quantizes each vector to signed bytes. This is a compact subset of the English model. It uses no user data.

Download `model.safetensors` and `tokenizer.json` from that pinned revision into a temporary directory. In a separate build environment with NumPy and safetensors, run `python scripts/build_vectors.py /path/to/model` from `backend/`. The script checks both input hashes. After reviewing any asset change, update `VECTOR_SHA` in `services/rag_service.py` and rerun the tests.

## Brand, profile and personalization

The profile editor supports username changes, a preferred display name, pronouns, time zone, preferences, avatar upload/removal, and permanent account deletion. Permanent deletion uses the Supabase Auth admin API on the server after removing the user's private avatar; Supabase cascades the user's application rows through their auth-user foreign keys.

The supplied “MindCare — A Calmer You, Everyday” artwork is cropped into a compact mark and a horizontal lockup under `frontend/public/brand/` and used on the landing/auth shell, workspace sidebar, loading screen, and favicon. The Profile screen supports a display name, optional DOB with computed age, optional pronouns, timezone, response style, focus areas, and profile photo upload/removal. Avatar uploads are re-encoded to WebP to strip image metadata and stored in a private bucket at an owner-scoped path. The chatbot receives the saved display name/username, optional pronouns, calculated age (never the raw DOB), response style, and selected focus areas. It never receives a profile photo.

New accounts without a preferred display name see a compact “Make this space yours” card on Home, linking to Profile. Personal details remain optional.

## Frontend experience

The public preview uses prewritten examples for the four conversation styles. The landscape photographs are served from `frontend/public/landscapes/`. Original Unsplash assets include [lake](https://images.unsplash.com/photo-1470770841072-f978cf4d019e), [hills](https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05) and [forest](https://images.unsplash.com/photo-1441974231531-c6227db76b6e) under the [Unsplash license](https://unsplash.com/license).

The authenticated workspace includes a responsive side navigation, an account-specific profile and response preferences, a welcoming overview with saved conversation/assessment recovery, a conversational chat layout with quick-start prompts, streamed replies, stop/retry behavior and saved-history navigation, a PHQ-9-only public assessment journey, with legacy GAD-7 endpoints and saved records retained for compatibility, responsive emotion/insights screens, profile-time-zone-aware timestamps, keyboard-visible focus states, and reduced-motion handling. The public landing page includes plain-language privacy and use notices. Those notices are an application summary—not a substitute for a complete legal policy.

## Project layout

```text
Mindcare-main/
├── backend/
│   ├── auth/dependencies.py      # Supabase session validation
│   ├── db/supabase.py            # pooled async HTTP client for Auth/PostgREST
│   ├── routers/                  # auth, chat, assessment, emotion, metrics
│   ├── services/                 # Groq, RAG, risk indicators, trajectory
│   ├── documents/                # reference PDFs for optional retrieval
│   ├── tests/                    # offline unit/API tests
│   ├── main.py
│   ├── requirements.txt
│   └── .env.example
├── frontend/
├── supabase/schema.sql           # schema, trigger, indexes, RLS, grants and private avatar bucket
├── frontend/public/brand/       # supplied MindCare brand mark and wordmark lockup
├── Dockerfile
├── docker-compose.yml
└── render.yaml
```

## Setup

### 1. Configure Supabase

1. Create a Supabase project. For a **new** project, open SQL Editor and run all of `supabase/schema.sql`. For the existing MindCare project, apply each file under `supabase/migrations/` in filename order; do not rerun the fresh-install schema blindly. Supabase manages RLS on `storage.objects`; the MindCare SQL adds owner-scoped avatar policies without attempting to change the managed table's RLS mode or owner.
3. In Project Settings → API, copy the project URL and publishable/anon key.
4. In **Authentication → URL Configuration**, set **Site URL** to `http://localhost:5173` during local development and add `http://localhost:5173/**` to the Redirect URLs allowlist. Remove any stale `http://localhost:3000` entry as the Site URL unless you actually serve the app on port 3000.
5. In **Authentication → Providers → Email**, keep email confirmation enabled if you want verified accounts. The app sends confirmation links to `/auth/callback`, provides a resend-confirmation flow for expired links, and supports password reset/update.
6. The confirmation/reset emails must use Supabase’s confirmation URL or the configured redirect URL. If you customized the email template to hard-code `{{ .SiteURL }}`, update it so the confirmation flow respects the intended redirect; avoid manually hard-coding `localhost:3000`.
7. Optional **Google sign-in**: in Supabase Authentication → Sign In / Providers, enable Google and enter your Google OAuth client ID and secret. In Google Cloud, add the app origin `http://localhost:5173` and the Supabase OAuth callback URL shown in the Supabase Google provider panel. Google sign-in is a real OAuth request, and will return a clear setup error until the provider is configured.
8. Keep RLS enabled. Policies restrict profiles, conversations, messages, assessments, and trajectories to the signed-in owner. The backend uses the user's Supabase JWT when it accesses PostgREST.

### 2. Backend

```bash
cd backend
python -m venv .venv
```

Windows PowerShell:

```powershell
.venv\Scripts\Activate.ps1
Copy-Item .env.example .env
pip install -r requirements.txt
uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

macOS/Linux:

```bash
source .venv/bin/activate
cp .env.example .env
pip install -r requirements.txt
uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

Set these values in `backend/.env`:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY` (or Supabase publishable key supported by your project)
- `SUPABASE_SERVICE_ROLE_KEY` (optional; server-side only, required to enable permanent account deletion)
- `GROQ_API_KEY`
- `ALLOWED_ORIGINS` to your exact frontend origin

Optional model overrides: `GROQ_CHAT_MODEL` and `GROQ_VISION_MODEL`. Defaults are the current Groq-supported model IDs documented in Groq's models/vision docs. Model availability can change; verify in Groq Console if an inference request returns a model error.

### 3. Frontend

In a separate terminal:

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Set `VITE_API_URL=http://localhost:8000` in `frontend/.env`. Open the Vite URL, typically `http://localhost:5173`.

### 4. Health / API docs

- `GET /` — liveness
- `GET /api/health` — verifies Supabase PostgREST schema reachability and optional feature state
- `GET /docs` — Swagger API docs during development

## Deployment

For Render, create the service from `render.yaml` and set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `GROQ_API_KEY` in its environment. Set `SUPABASE_SERVICE_ROLE_KEY` only if you want to enable account deletion; keep it server-side and never add it to a `VITE_*` variable. Set `ALLOWED_ORIGINS` to the exact Vercel URL. Do not set `DATABASE_URL`, `MONGO_URL`, or `DB_NAME`; MongoDB has been removed from this version.

For Vercel, set `VITE_API_URL` to the deployed FastAPI URL. Never put Groq credentials or a Supabase service-role/secret key in any `VITE_*` variable.

## Performance choices

- Reuses a pooled async HTTP client for Supabase network calls.
- Uses AsyncGroq so inference waits do not block the event loop.
- Uses bounded conversation history (last 12 persisted messages) and bounded completion size.
- Streams chat output over server-sent events and derives stable message IDs from the session/request IDs so retries can recover an already-saved reply without duplicating the pair.
- Runs PDF retrieval locally with a compact vocabulary and in-memory ranking.
- Uses asynchronous Groq Vision requests and strict image type/size checks without loading local model weights at startup.
- Uses Supabase refresh tokens to renew sessions rather than forcing sign-in on every access-token expiry.
- Email verification, resend-confirmation, password recovery/password update, expired-link messaging, and optional Google OAuth all use real Supabase Auth endpoints.
- Implements bounded read-only agent tools for local wellness-reference search and grounding exercises; no autonomous external actions.
- Avoids requiring a remote database connection at process import/startup; health endpoint reports actual schema reachability.

A free-tier host may still cold-start after inactivity; this is a host plan behavior, not something application code can fully eliminate.

## Privacy and safety notes

- The application intentionally stores conversations and assessment records in Supabase so history and trend tracking can persist. The in-app privacy notice explains the main data flows, but it is not a complete legal policy. Document retention, deletion requests, operator contact details, and legal requirements before public use.
- Provide camera consent and a non-camera path; do not use emotion recognition as a clinical measure.
- The heuristic wellbeing indicator is explanatory UI context only, not a diagnosis or validated suicide-risk score. Unavailable assessment signals are excluded rather than treated as zero.
- Keyword crisis detection can miss indirect language. It is a safety layer, not a guarantee; verify local emergency resources and provide professional escalation guidance.
- Do not log message text, access tokens, passwords, or image payloads.

## Tests

```bash
cd frontend
npm test
npm run build

cd ../backend
python -m pytest -q
```

Install frontend dependencies with `npm ci`. Install the backend test and audit tools first with `pip install -r requirements-dev.txt`. The automated suites validate stream parsing, scoring, API contracts, and configuration without a real Supabase or Groq account. Before deployment, perform real integration smoke tests against a **separate test Supabase project**: signup with confirmation, email/password login, `/me`, streamed chat persistence, history, session deletion, PHQ-9 persistence, profile/avatar persistence, RLS cross-user isolation, trajectory, and metrics.

## Existing MongoDB data

This codebase intentionally does not auto-migrate legacy MongoDB data. If the old deployment contains users or conversations worth retaining, export them and design a controlled migration to UUID-based Supabase Auth identities. Do not copy password hashes and assume they work with Supabase Auth; use a password-reset flow unless migration compatibility is explicitly validated.
