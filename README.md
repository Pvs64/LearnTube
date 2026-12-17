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

- **Phase 1 — Project Foundation and Chrome Extension**: Completed (Manifest V3 side panel, YouTube SPA video detection, background service worker sync, Zustand state, 8-tab shell, English/Hinglish selector, and unit tests).
- **Next Milestone**: **Phase 2 — Backend, Database, and Authentication** (`apps/api` with Node.js, Express, TypeScript, MongoDB Atlas, and Clerk Auth).

## Local Development

```bash
npm install
npm run typecheck
npm run test
npm run build
```

Load `apps/extension/dist` in Chrome (`chrome://extensions` → Enable Developer mode → **Load unpacked**).

