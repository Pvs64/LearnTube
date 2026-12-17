# LearnTube AI — Finalized Blueprint & Detailed Implementation Plan

> **Product Decisions Finalized — Full Product Scope**
>
> We have finalized the core product decisions. We will now treat this as the project's development blueprint.
>
> **Approach:** Build the complete LearnTube AI architecture in planned phases, develop each module properly, integrate everything, and launch a production-ready Chrome Extension with a freemium subscription model.
>
> This document defines what we will build, how we will build it, what technologies we will use, and what must be completed at each stage.

---

## 1. Finalized Product Decisions

### Product Name
- **Name:** LearnTube AI
- **Tagline:** Turn Every Video Into a Learning Experience.

### Content Acquisition
- User-uploaded authorized audio and transcripts.
- Licensed third-party transcript provider integration.
- No unauthorized YouTube audio or caption extraction.

### Authentication
- **Clerk**
- Email OTP / password authentication.
- Google login using Clerk's web Sync Host configuration.

### Data Retention
- Save transcripts and generated learning materials.
- Keep materials until the user deletes them, subject to the disclosed retention policy.
- Delete raw audio after successful processing by default.

### Initial Scope
- Full planned product across all 12 product modules.
- Development in phases rather than building everything simultaneously.

### Output Languages
- **English:** Professional, natural English.
- **Hinglish:** Natural Hindi-English mix in Roman script.
- No pure Hindi output option.

---

## 2. Product Architecture

Four major parts work together:

### A. Chrome Extension
The product users interact with:
- YouTube integration
- Side panel interface
- Transcript and AI tools
- Learning library
- User settings

### B. Backend API
The central control system:
- Authentication
- Video and transcript management
- AI orchestration
- Usage and subscription limits
- Data management

### C. AI Processing System
The intelligence behind the product:
- Transcription
- Translation
- Summarization
- RAG and Ask AI
- Flashcards and quizzes

### D. Cloud and Business Infrastructure
The infrastructure that makes the product reliable and monetizable:
- MongoDB Atlas
- Redis and BullMQ
- Render
- Cloud storage (S3-compatible)
- Clerk
- Razorpay and Stripe

---

## 3. Final Technology Stack

| Layer | Technology | Responsibility |
| :--- | :--- | :--- |
| Extension UI | React | User interface |
| Language | TypeScript | Type safety |
| Styling | Tailwind CSS | UI styling |
| Components | shadcn/ui | Reusable components |
| Build | Vite | Extension build |
| Browser | Chrome Manifest V3 | Extension platform |
| Backend | Node.js + Express | APIs |
| Backend language | TypeScript | Shared type safety |
| Database | MongoDB Atlas | Application data |
| Authentication | Clerk | User identity |
| Queue | Redis + BullMQ | Background jobs |
| AI | OpenAI APIs | AI capabilities |
| Retrieval | Atlas Vector Search | Ask AI |
| Storage | S3-compatible storage | Temporary audio/files |
| Hosting | Render | API and workers |
| Payments | Razorpay / Stripe | Subscriptions |
| Monitoring | Sentry | Error tracking |
| Version control | GitHub | Source management |

### Additional Implementation Decisions
- **Zustand** for frontend state management.
- **React Router** for application navigation.
- **Zod** for request and data validation.
- **Axios or Fetch** for API requests.
- **Lucide React** for icons.
- **Postman** for API testing.
- **Environment variables** for secrets.
- **Separate API and worker deployment services.**
- Avoid introducing unnecessary dependencies before they are needed.

---

## 4. Detailed Development Roadmap

The project has 12 development phases, divided into smaller milestones.

### Phase 1 — Project Foundation and Chrome Extension
**Objective:** Create a functioning Chrome Extension that detects YouTube videos and displays the LearnTube AI side panel.

**Tasks:**
- Create the GitHub repository.
- Initialize React, TypeScript, and Vite.
- Configure Tailwind CSS.
- Configure Chrome Manifest V3.
- Set up the side panel.
- Build the extension's initial layout.
- Implement YouTube video detection.
- Detect changes when users navigate between videos.
- Read video metadata such as title, URL, and video ID.
- Connect detected video information to the side panel.

**Initial UI Structure:**
- LearnTube AI branding
- Current video information
- Navigation tabs
- Language selector
- Main content area
- User profile and settings
- Processing status

**Navigation Structure:**

| Tab | Purpose |
| :--- | :--- |
| Overview | Current video and learning actions |
| Transcript | Video transcript |
| Summary | AI-generated summaries |
| Notes | Structured notes |
| Ask AI | Chat interface |
| Flashcards | Revision cards |
| Quiz | MCQ practice |
| Library | Saved learning materials |

**Completion Criteria:**
- Extension installs successfully.
- Side panel opens correctly.
- YouTube videos are detected.
- Switching videos updates the extension.
- No unnecessary browser permissions are requested.

**Deliverable:** Working Chrome Extension foundation.

---

### Phase 2 — Backend, Database, and Authentication
**Objective:** Build the backend foundation before integrating AI functionality.

**Backend Setup:**
- Create a separate backend project.
- Initialize Node.js, Express, and TypeScript.
- Configure environment variables.
- Configure MongoDB Atlas and establish database connection.
- Create API routing structure.
- Add request validation, centralized error handling, and logging.

**Clerk Authentication:**
- Signup and Login
- Email OTP / password
- Google authentication (using Clerk's web Sync Host approach)
- Logout
- Session handling
- User profile retrieval

**Backend Security:**
Every protected request must:
1. Receive the user's authentication token.
2. Verify the token on the backend.
3. Identify the authenticated user.
4. Check authorization.
5. Process the request.

Never trust a user ID supplied by the frontend as proof of identity.

**Initial Database Collections:**

| Collection | Important Information |
| :--- | :--- |
| `users` | Clerk ID, preferences, profile |
| `videos` | Video ID, URL, title, owner |
| `transcripts` | Original transcript, source, language |
| `subscriptions` | Plan, status, expiry |
| `usageLogs` | User usage and AI costs |
| `processingJobs` | Job ID, status, errors |

**Completion Criteria:**
- User can register and log in.
- Backend verifies authentication.
- Database stores user information.
- Protected APIs reject unauthorized requests.
- Extension can access authenticated backend endpoints.

**Deliverable:** Secure, authenticated application foundation.

---

### Phase 3 — Transcript Acquisition and Processing Engine
**Objective:** Allow users to obtain transcripts through two supported routes.

**Route A — User-Provided Content (Audio or Transcript Upload):**
- Upload authorized audio or text transcript.
- Validate file type and size.
- Process audio through speech-to-text.
- Generate timestamped transcript where supported.

**Route B — Licensed Provider (Third-Party Integration):**
- Connect a licensed provider.
- Verify source and access permissions.
- Request transcript for supported videos.
- Normalize provider output into a common transcript format so both routes feed the same downstream AI system.

**Processing Pipeline:**
Content submitted -> Source and permission validation -> Audio/transcript processing -> Language identification -> Timestamp and segmentation -> Transcript stored -> Ready for AI features

**Transcript Features:**
- Original transcript & source language detection
- Timestamp support & timestamp navigation
- Paragraph segmentation & topic-aware chunking
- Search
- Processing status, error handling, and retry

**Long Audio Handling:**
- Validate upload size and duration.
- Split large files into appropriate chunks and process chunks independently.
- Preserve timestamps across chunks and reassemble the transcript.
- Detect missing or failed sections.

**Audio Retention:**
- Delete temporary raw audio by default after successful processing.
- Retain the transcript and relevant learning materials.
- Clean up abandoned or failed temporary uploads under a defined retention policy.

**Deliverable:** Reliable transcript engine with two acquisition routes.

---

### Phase 4 — English and Hinglish Language Engine
**Objective:** Establish the language system used by every AI feature.

**Internal Language Structure:**
Preserve three representations:
1. Original transcript
2. Normalized transcript (improves readability while retaining source meaning)
3. Translated transcript

**Language Functionality:**
- English translation and Hinglish translation
- Technical terminology preservation
- Paragraph and timestamp alignment
- Translation of selected text
- User language preferences and language switching

**Quality Testing:**
Create an internal test dataset covering programming lectures, DBMS lectures, mathematics, general educational videos, lectures with technical terminology, and multi-speaker lectures to verify translation quality, meaning preservation, grammar, and naturalness.

**Deliverable:** Consistent English and Hinglish generation across the product.

---

### Phase 5 — AI Summary and Notes Engine
**Objective:** Convert transcripts into useful learning material.

**Summary Engine:**
- Quick summary, Standard summary, Detailed summary
- Topic-wise summary, Chapter-wise summary
- Key takeaways

**Notes Engine:**
- Definitions, Important concepts, Examples, Formulas
- Technical explanations, Exam-oriented notes, Timestamp references

**Long-Video Summarization Architecture (Hierarchical Processing):**
Full transcript -> Topic-aware segmentation -> Individual section summaries -> Global synthesis -> Complete lecture summary

**User Controls:**
- Summary depth & output language
- Regenerate, Copy, Save
- Generate notes from selected sections

**Deliverable:** Complete AI summary and note-generation system.

---

### Phase 6 — Ask AI and RAG
**Objective:** Build a chatbot grounded in the actual video content.

**RAG Architecture:**
1. Divide transcript into meaningful chunks and generate embeddings.
2. Store searchable chunks and embeddings.
3. Receive user question and retrieve relevant transcript chunks (hybrid semantic + keyword retrieval).
4. Send relevant context to the AI model, generate a grounded answer, and attach relevant timestamps.
5. Clearly identify when an answer goes beyond what the video covered.

**Additional Features:**
- Follow-up conversations and conversation history
- English / Hinglish response selection
- Simple explanations, detailed explanations, and real-world examples
- Timestamp navigation

**Deliverable:** Transcript-grounded AI assistant.

---

### Phase 7 — Flashcards and Quiz Engine
**Objective:** Convert learning material into active revision.

**Flashcards:**
- Automatic generation (question & answer)
- Topic grouping and difficulty
- Flip interaction, known/unknown tracking
- Save, favorite, shuffle, and language selection

**Quizzes:**
- MCQ generation with configurable question count, topic, and difficulty
- Answer explanations, scoring, quiz history, and weak-topic identification

**Quality Requirements:**
Questions must be relevant to the selected video, factually consistent with the source, non-duplicative, clear and unambiguous, and correctly explained.

**Deliverable:** Complete revision and assessment system.

---

### Phase 8 — Learning Library and History
**Objective:** Make LearnTube AI useful beyond a single video session.

**Features:**
- Subject/folder organization and folder management
- Saved videos, transcripts, summaries, notes, flashcards, and quizzes
- Search and filtering
- Recently viewed videos
- Delete saved content and resume previous sessions

**Data Ownership:**
Every saved item belongs to an authenticated user; backend authorization prevents cross-user access.

**Deliverable:** Personal learning workspace.

---

### Phase 9 — Monetization and Subscription System
**Objective:** Convert LearnTube AI into a sustainable SaaS product.

**Subscription Tiers:**

| Feature | Free | Pro |
| :--- | :--- | :--- |
| Video processing | Limited | Higher limits |
| Transcript | Limited | Higher limits |
| Summaries | Limited | More options |
| Ask AI | Limited | Higher quota |
| Flashcards | Limited | Higher quota |
| Quizzes | Limited | Higher quota |
| Library | Basic | Full experience |
| Analytics | Basic | Expanded later |

*(Quota values to be finalized after measuring API costs.)*

**Payment Workflow:**
User selects Pro -> Backend creates checkout session -> Hosted Razorpay / Stripe checkout -> Payment provider sends webhook -> Backend verifies payment -> Subscription updated -> Pro activated

**Business Features:**
- Free plan quotas; Monthly & Annual Pro subscriptions
- Upgrade, downgrade, renewal, expiry, failed payment, and cancellation handling
- Billing history and server-side usage enforcement

**Deliverable:** Working subscription and billing system.

---

### Phase 10 — Analytics, Export, and Advanced Learning Features
Implemented after the core learning workflow is stable.

- **Learning Analytics:** Videos processed, learning activity, quiz scores, subject-wise progress, weak topics, weekly activity, revision history.
- **Export:** PDF notes, transcript export, flashcard export, quiz export, copy and share functionality.
- **Advanced Learning:** Spaced repetition, revision reminders, study streaks, learning goals, personalized revision recommendations.

**Deliverable:** Extended learning experience.

---

### Phase 11 — Testing, Security, and Optimization
Runs continuously throughout development, concluding with a production-readiness review.

- **Functional Testing:** Video detection, transcript processing, translation, summaries, Ask AI, flashcards, quizzes, library, authentication, payments.
- **AI Testing:** English/Hinglish quality, long transcript handling, hallucination checks, timestamp accuracy, question quality, translation consistency.
- **Security Testing:** Authentication verification, API authorization, file upload validation, rate limiting, subscription enforcement, secret protection, user data isolation, webhook verification.
- **Performance & Cost Testing:** Concurrent processing, large video uploads, failed jobs, retries, duplicate requests, AI token consumption, DB query performance, worker capacity.
- **Cost-Control Architecture:** Measure cost per processed minute, summary, Ask AI question, quiz generation, and monthly cost per active user; apply caching, model selection, quotas, and on-demand generation.

**Deliverable:** Production-ready application.

---

### Phase 12 — Chrome Web Store Launch
**Objective:** Publish LearnTube AI and make it available to users.

**Launch Checklist:**
- Production extension build, backend, and database
- Stable extension ID
- Clerk and payment production configurations
- Privacy policy, terms of service, support contact
- Store description, screenshots, promotional graphics
- Permissions justification and data disclosure
- End-to-end testing
- Ensure extension functionality is self-contained in the packaged extension without remotely hosted executable code (per Chrome Web Store Program Policies).

**Deliverable:** Published LearnTube AI Chrome Extension.

---

## 5. Backend API Planning

Modular API contract plan:

| API Group | Responsibilities |
| :--- | :--- |
| `/api/users` | Profile, preferences, account |
| `/api/videos` | Add, retrieve, and manage videos |
| `/api/transcripts` | Upload, retrieve, search |
| `/api/processing` | Start jobs and check status |
| `/api/translation` | English and Hinglish |
| `/api/summaries` | Summary generation |
| `/api/notes` | Notes generation and management |
| `/api/chat` | Ask AI conversations |
| `/api/flashcards` | Generate and manage cards |
| `/api/quizzes` | Generate quizzes and submit answers |
| `/api/library` | Saved learning materials |
| `/api/subscriptions` | Plan and subscription status |
| `/api/usage` | Usage and quota |
| `/api/webhooks` | Payment provider events |

### Background Processing Jobs (BullMQ)
Processed asynchronously so the extension never needs to remain open:
- Audio transcription (can take several minutes)
- Large transcript translation (long-running AI operation)
- Detailed summary (large content processing)
- Embedding generation (multiple transcript chunks)
- Flashcard generation (potentially large outputs)
- Quiz generation (multiple questions and explanations)
- Export generation (file creation and storage)

---

## 6. Database Structure — Full Version

MongoDB collections organized by domain:

| Collection | Key Data |
| :--- | :--- |
| `users` | Profile, Clerk ID, preferences |
| `videos` | Video metadata, owner, source |
| `transcriptSources` | Provider/upload provenance |
| `transcripts` | Original and normalized transcript |
| `transcriptChunks` | Chunk text, timestamps, embeddings |
| `translations` | English and Hinglish versions |
| `summaries` | Summary types and content |
| `notes` | Notes and user edits |
| `conversations` | Ask AI sessions |
| `messages` | User and assistant messages |
| `flashcardSets` | Sets of revision cards |
| `flashcards` | Questions, answers, difficulty |
| `quizzes` | Quiz definitions and questions |
| `quizAttempts` | Answers, scores, and history |
| `folders` | User-created subject folders |
| `libraryItems` | Saved material references |
| `subscriptions` | Plan and billing status |
| `usageLogs` | Feature consumption |
| `processingJobs` | Processing status and retry data |
| `auditEvents` | Important security and account events |

Indexes will align with real query patterns (especially `userId`, `videoId`, job status, and creation dates), alongside deletion rules to prevent orphaned learning data.

---

## 7. Proposed Repository Structure

```text
learntube-ai/
├── apps/
│   ├── extension/   # React, TypeScript, side panel, popup, background service worker, content scripts
│   ├── api/         # Express API, routes, middleware, controllers, and services
│   ├── worker/      # BullMQ jobs, transcription, translation, AI processing
│   └── web/         # Sync Host, account portal, checkout, and future dashboard
├── packages/
│   ├── shared/      # Shared types and schemas
│   ├── config/      # Shared configuration
│   └── api-client/  # Typed API client
├── docs/            # Architecture, API contracts, database design, product requirements
├── README.md
└── .gitignore
```

Exact folders and package management will be finalized during Phase 1.

---

## 8. User Interface Design Plan

### Main Screens
- **Overview:** Current video, quick actions, and learning status.
- **Transcript:** Original and translated transcript.
- **Notes:** Organized lecture notes and summaries.
- **Ask AI:** Questions, answers, and source timestamps.
- **Flashcards:** Active revision experience.
- **Quiz:** Practice, scoring, and explanations.

### UI Principles
- Professional SaaS appearance with consistent spacing and typography.
- Dark mode initially, with light mode support planned.
- Responsive side panel with loading, empty, and clear error states.
- No intrusive popups; user-initiated actions and accessible controls.

---

## 9. Project Management & Quality Gates

Each phase must pass its quality gate before moving forward:

| Phase | Gate Requirement |
| :--- | :--- |
| 1 | Working extension and YouTube detection |
| 2 | Secure login and database |
| 3 | Working transcript from both supported routes |
| 4 | Reliable English and Hinglish output |
| 5 | Useful summaries and notes |
| 6 | Grounded answers with timestamps |
| 7 | Working flashcards and quizzes |
| 8 | Persistent learning library |
| 9 | Verified subscriptions and quotas |
| 10 | Analytics and exports |
| 11 | Security, performance, and cost checks |
| 12 | Store-ready production release |

### Testing Strategy
- Unit tests for individual functions
- Integration tests for APIs and database interactions
- End-to-end tests for complete user journeys
- AI evaluation datasets for generation quality
- Manual Chrome Extension testing
- Production monitoring after launch

### GitHub Workflow
- `main` for stable releases
- Feature branches for individual modules
- Pull requests or reviewed merges
- Meaningful commit messages
- Environment-specific configuration
- Release tags for production versions

---

## 10. Deployment Architecture

API and worker processes run separately so heavy AI jobs do not block normal API requests:

| Service | Hosting |
| :--- | :--- |
| Chrome Extension | Chrome Web Store |
| Backend API | Render Web Service |
| Processing Worker | Render Background Worker |
| Sync Host / Account Portal | Render or suitable web host |
| Database | MongoDB Atlas |
| Queue | Managed Redis |
| Temporary File Storage | S3-compatible storage |
| Authentication | Clerk |
| Payments | Razorpay / Stripe |

---

## 11. Development Priorities & Milestones

| Milestone | Scope | Phases |
| :--- | :--- | :--- |
| Milestone 1 — Foundation | Extension, backend, database, and authentication | Phases 1–2 |
| Milestone 2 — Core Learning Engine | Transcript, English/Hinglish, summaries, and notes | Phases 3–5 |
| Milestone 3 — AI Learning Assistant | Ask AI, flashcards, and quizzes | Phases 6–7 |
| Milestone 4 — Complete Product | Library, monetization, analytics, and exports | Phases 8–10 |
| Milestone 5 — Launch | Testing, optimization, and Chrome Web Store publication | Phases 11–12 |

---

## 12. Risk Management

| Risk | Mitigation |
| :--- | :--- |
| Unauthorized video extraction | Licensed provider and user-provided content |
| Chrome worker termination | Backend processing queue |
| Poor Hinglish quality | Dedicated evaluation dataset |
| Long-video context loss | Hierarchical summarization |
| AI costs | Quotas, caching, and model routing |
| Ask AI hallucinations | Transcript-grounded RAG |
| Authentication problems | Clerk SDK and verified backend tokens |
| Data privacy issues | Consent, deletion, and retention controls |
| Payment fraud | Verified provider webhooks |
| Processing failures | Retries, job states, and monitoring |
| Unavailable speaker labels | Optional diarization where supported |
