# LearnTube AI

**Turn Every Video Into a Learning Experience.**

LearnTube AI is a Chrome Extension and AI learning platform designed to transform authorized educational video transcripts and audio into structured summaries, notes, transcript-grounded Q&A (Ask AI), flashcards, and quizzes in English and Hinglish.

## Planned Architecture

- **Chrome Extension (`apps/extension`)**: React, TypeScript, Tailwind CSS, shadcn/ui, Vite, Chrome Manifest V3 Side Panel
- **Backend API (`apps/api`)**: Node.js, Express, TypeScript, Clerk Auth, Zod validation
- **Worker (`apps/worker`)**: Redis + BullMQ background jobs for transcription, translation, summaries, embeddings, flashcards, quizzes, and exports
- **Web Portal (`apps/web`)**: Clerk Sync Host, account portal, and Razorpay/Stripe checkout
- **Database & Storage**: MongoDB Atlas (+ Atlas Vector Search) and S3-compatible temporary storage

## Documentation

- [Finalized Blueprint & Detailed Implementation Plan](./docs/BLUEPRINT.md)

## Development Roadmap

1. **Milestone 1 — Foundation** (Phases 1–2): Chrome Extension shell + YouTube detection, Backend API, MongoDB Atlas, Clerk Auth
2. **Milestone 2 — Core Learning Engine** (Phases 3–5): Transcript acquisition, English/Hinglish engine, Summaries & Notes
3. **Milestone 3 — AI Learning Assistant** (Phases 6–7): Ask AI (RAG), Flashcards & Quizzes
4. **Milestone 4 — Complete Product** (Phases 8–10): Learning Library, Monetization, Analytics & Exports
5. **Milestone 5 — Launch** (Phases 11–12): Security/cost testing & Chrome Web Store release

## Current Status

- **Phase 1 — Project Foundation and Chrome Extension**: Completed (Manifest V3 side panel, YouTube SPA detection, background sync, 8-tab UI, English/Hinglish selector, and unit tests).
- **Phase 2 — Backend, Database, and Authentication**: Completed (`apps/api` Node.js/Express/TypeScript + MongoDB Atlas Mongoose models + Clerk Bearer verification, `apps/web` Clerk Sync Host portal, `packages/api-client`, and extension auth bridge).
- **Phase 3 — Transcript Acquisition and Processing Engine**: Completed (`apps/worker` BullMQ + Redis worker, Route A text/SRT/VTT & chunked audio transcription, Route B licensed transcript provider normalization, S3/local temp audio deletion & retention cleanup, topic-aware chunking, search, and interactive `TranscriptTab` with YouTube timestamp seek).
- **Phase 4 — English and Hinglish Language Engine**: Completed (3-representation transcript storage: Original, Normalized, and Translated; Roman-script Hinglish & English translation preserving technical terms & timestamps; selection translation; BullMQ `transcript_translation` job; and 6-category evaluation dataset tests).
- **Phase 5 — AI Summary and Notes Engine**: Completed (hierarchical long-video summarization, Quick/Standard/Detailed/Topic-wise/Chapter-wise summaries, structured notes with definitions, formulas, examples, exam notes, section-targeted note generation, Markdown editing, save toggles, and interactive `SummaryTab` & `NotesTab`).
- **Phase 6 — Ask AI and RAG**: Completed (OpenAI embeddings on `transcriptChunks`, hybrid semantic + keyword retrieval, transcript-grounded Q&A with clickable timestamp citations, out-of-video-scope disclosure, Simple/Detailed/Examples modes, English/Hinglish answers, conversation history, BullMQ `embedding_generation` job, and interactive `AskAiTab`).
- **Phase 7 — Flashcards and Quiz Engine**: Completed (active-recall flashcards with topic/difficulty, flip, known/unknown, favorite, shuffle, and save + MCQ quizzes with configurable count/topic/difficulty, explanations, scoring, attempt history, weak-topic identification, BullMQ jobs, and interactive `FlashcardsTab` & `QuizTab`).
- **Phase 8 — Learning Library and History**: Completed (`folders` & `libraryItems` models, folder CRUD, search & kind/folder filtering, recently viewed videos with readiness badges, cascading video deletion, session resume, and interactive `LibraryTab` completing all 8 extension tabs).
- **Phase 9 — Monetization and Subscription System**: Completed (Free vs Monthly/Annual Pro quotas, server-side `enforceFeatureQuota` middleware, Stripe & Razorpay checkout sessions, timing-safe HMAC-verified `/api/webhooks/stripe` & `/api/webhooks/razorpay`, `billingTransactions` & `auditEvents`, cancel/downgrade/expiry flows, and quota/upgrade UI in extension `SettingsPanel` & `apps/web`).
- **Phase 10 — Analytics, Export, and Advanced Learning Features**: Completed (learning analytics dashboard, study streaks, weekly activity, weak topics & recommendations, SM-2 spaced repetition review, configurable learning goals, and downloadable exports: PDF notes, TXT/SRT/VTT/JSON transcripts, CSV/MD/JSON flashcards, and MD/JSON quizzes).
- **Phase 11 — Testing, Security, and Optimization**: Completed (per-user/IP rate limiting, duplicate request idempotency guard, audio magic-byte validation, recursive secret redaction in logs, `@sentry/node` monitoring for API & worker, cost-control unit economics via `/api/usage/costs`, and full E2E integration tests).
- **Next Milestone**: **Phase 12 — Chrome Web Store Launch** (Render deployment blueprint, Chrome Web Store packaging script, privacy policy, terms of service, permissions justification, and production release checklist).

## Local Development

```bash
npm install
npm run typecheck
npm run test
npm run build
```

### Environment Setup
- **Backend API**: Copy `apps/api/.env.example` to `apps/api/.env` and set `MONGODB_URI` and `CLERK_SECRET_KEY` (plus optional `REDIS_URL`, `OPENAI_API_KEY`, S3, and licensed provider keys).
- **Background Worker**: Copy `apps/worker/.env.example` to `apps/worker/.env` and set `MONGODB_URI`, `REDIS_URL`, and `OPENAI_API_KEY`.
- **Web Sync Host**: Copy `apps/web/.env.example` to `apps/web/.env` and set `VITE_CLERK_PUBLISHABLE_KEY`.
- **Chrome Extension**: Copy `apps/extension/.env.example` to `apps/extension/.env` to connect Clerk Sync Host and the local API, then load `apps/extension/dist` in Chrome (`chrome://extensions` → **Load unpacked**).

