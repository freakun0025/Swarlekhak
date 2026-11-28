# SwarLekhak – voice-first scribe and study companion

**SwarLekhak** (स्वर-लेखक, "voice writer") lets students with visual impairments, cerebral palsy, limb impairments, dyslexia and other access needs **take examinations without a human scribe** and **study by voice**.

> **Listen to the question → Speak the answer → Listen to it → Correct it → Confirm it → Submit.**

| Submission item | Link |
|---|---|
| Live application | **https://swarlekhak.onrender.com** (Render free tier: the first visit after idle can take ~1 minute to wake up) |
| Video walkthrough | _To be added after recording_ — shot list in [`docs/VIDEO_SCRIPT.md`](docs/VIDEO_SCRIPT.md) |
| Idea deck | [`docs/SwarLekhak-Idea-Deck.pptx`](docs/SwarLekhak-Idea-Deck.pptx) · [PDF](docs/SwarLekhak-Idea-Deck.pdf) |

### Demo accounts

All demo accounts use the password **`swar2026`**. The sign-in page also has one-click demo buttons.

| Username | Role | Notes |
|---|---|---|
| `student` | Student | Preferred language English (India) |
| `student2` | Student | Preferred language Hindi |
| `examiner` | Examiner | Creates papers and reviews submissions with their revision history |

---

## The problem

Students who rely on human scribes face real barriers. Finding a scribe is hard. Answers can be misheard, skipped or reworded without anyone noticing. Students often can't check what was written, which costs them independence and adds stress. SwarLekhak puts the student back in control: they hear every question, dictate every word, listen to what was recorded, fix it, and decide when it is final.

## Features

### Exam Mode (core; no AI)
- **Questions read aloud.** Starting an exam reads the instructions and question 1 aloud, then focuses the answer box so dictation can begin straight away.
- **Wispr Flow dictation** goes into a large, clearly labelled answer box (see [How Wispr Flow is used](#how-wispr-flow-is-used)).
- **Automatic read-back.** When a dictated passage lands in the answer box, SwarLekhak reads it back ("You said: …").
- **Review and correct by voice:**
  - "Read my answer" and "Read last sentence".
  - "Change the last sentence" selects that sentence, so the next dictation replaces it.
  - "Delete last sentence" and "Undo".
- **Confirm.** "Confirm answer" saves the answer as final and speaks the save time. If the student edits it afterwards, it is marked *changed since confirmed* until they confirm again.
- **Navigation.** Next and previous question, "Go to question 3", a question map that shows each question's state, a timer with spoken warnings at 10, 5 and 1 minutes, and "Time left" and "Status" commands.
- **Submit with confirmation.** The submit dialog states how many answers are confirmed, unconfirmed or empty, and waits for an explicit "Confirm submission". Afterwards the student gets a receipt they can listen to. When time runs out, the exam is submitted automatically.
- **Integrity safeguards:**
  - No generative AI in Exam Mode. `scripts/integrity.test.mjs` guards this.
  - Answers are stored verbatim. Browser spell-check, autocorrect and Grammarly are disabled on the answer box.
  - Autosaved drafts and every confirmation are kept with timestamps and their input source (answer box, browser speech fallback, or edit command), in a **revision history** examiners can read.
  - The server rejects any change once an exam is submitted.
  - **Study Mode (AI) is locked server-side while an exam is in progress.**
- **Examiner console.** Create papers in any language, publish or unpublish them, and review each attempt's final answers, confirmation times and full revision history.

### Study Mode (AI allowed)
- Ask questions by voice (Wispr Flow in the question box, or the browser fallback) or by typing.
- Quick actions: *Explain simply*, *Summarise* (PDF), *Quiz me* (one question at a time), *Make practice questions*, *Describe the diagram / image*.
- Upload a **PDF** to ask questions about it. Upload an **image** to get a description written for students who can't see it.
- Replies come in the student's chosen language, written as plain sentences that read well aloud. They are read aloud automatically, with Listen and Stop controls.
- Powered by Claude (`claude-opus-5-5`) through the official Anthropic SDK, with server-side refusal fallback enabled.

### Voice commands, and how to give them
Commands can be given in three ways, so no single input method is required:
1. **Wispr Flow into the Command box.** Press `Alt+K` and dictate "Next question". The command runs as soon as the text arrives.
2. **Browser speech recognition** ("Speak a command", `Alt+V`). This is a fallback and is **not** Wispr Flow.
3. **Keyboard shortcuts and large buttons** for every action: `Alt+Q` repeat question, `Alt+A` read answer, `Alt+L` change last sentence, `Alt+C` confirm, `Alt+N`/`Alt+P` next/previous, `Alt+S` submit, `Esc` stop audio, and more (listed on screen).

Commands are recognised in **English and Hindi**, including common transliterations such as "नेक्स्ट". Commands the app doesn't recognise are never guessed. The app says what it heard and asks the student to repeat.

### Accessibility
- Large text (adjustable from 100% to 200%) and large touch targets.
- Light, dark and **high-contrast** (yellow on black) themes.
- Strong focus indicators, and a skip link.
- Screen-reader support: semantic landmarks and labels, polite and assertive live regions for every status change, and focus moved to the page heading on navigation.
- On-screen captions of everything spoken, for students who are deaf or hard of hearing.
- Adjustable speech rate and voice choice per language. Spoken announcements can be switched off for screen-reader users.
- Automated audit: **0 axe-core violations** (WCAG 2.1 A/AA and best-practice rules) on login, home, exam intro, exam room (all 3 themes), settings and the Wispr guide.

## How Wispr Flow is used

[Wispr Flow](https://wisprflow.ai) is a dictation app for Mac, Windows, iPhone and Android. It types what you say into **whichever text field is focused**. SwarLekhak uses exactly that documented workflow:

- **No Wispr API, SDK or direct integration is used or claimed.**
- The answer box, Command box and Study question box are ordinary text fields designed for dictation. The answer box is focused automatically when an exam starts and after each question change, `Alt+W` returns focus to it, and its label says to dictate with Wispr Flow.
- Wispr Flow inserts a whole phrase in one input event. SwarLekhak detects these phrase-sized insertions to trigger read-back, and to run commands dictated into the Command box.
- "Change the last sentence" *selects* the sentence. Wispr Flow then types over the selection, like normal text insertion.
- The in-app **Wispr Flow guide** (`/wispr`) covers setup and the exam workflow. It also reminds students and institutions that Wispr Flow can tidy up dictation itself, so they should turn off any Wispr feature the exam rules don't allow.
- The **browser speech fallback** (Web Speech API) is labelled as *not Wispr Flow* everywhere it appears. When the browser reports low confidence (below 55%), SwarLekhak doesn't insert the text. It reads back what it heard and offers *Insert anyway*, *Try again* or *Discard*.

## Multilingual support: what actually works

| Capability | Who provides it | Languages |
|---|---|---|
| Answer dictation (primary) | Wispr Flow | Wispr Flow says it supports 100+ languages with automatic language detection. Configure languages in Wispr Flow. |
| Answer dictation (fallback) | Browser Web Speech API | Depends on the browser (best in Chrome and Edge). Uses the student's chosen answer language. |
| Reading questions and answers aloud | Browser `speechSynthesis` | Depends on the voices installed on the device. **Settings → What this device supports** lists, language by language, whether a voice is available. |
| Study Mode replies | Claude | Replies in the selected language, and mirrors mixed-language questions (e.g. Hindi plus English). |
| Voice command phrases | SwarLekhak | English and Hindi. Buttons and shortcuts work whatever language the student uses. |
| Interface text | SwarLekhak | English only for now (see Limitations). |

30 languages are selectable (Indian languages, major world languages and others; see `shared/languages.json`). Examinations have a **question language**, and students pick an **answer language** at the start. Answers are **never translated** and are stored exactly as dictated, mixed-language sentences included.

## Architecture

```
Browser (React + TypeScript, Vite)                     Server (Node 22 + Express + TypeScript)
 ├─ Exam room: TTS, commands, autosave  ── /api ──►  ├─ auth.ts     cookie sessions, scrypt passwords
 ├─ Study: chat, PDF/image upload                    ├─ exam.ts     attempts, autosave, confirm, submit (NO AI)
 ├─ Settings / Wispr guide / Examiner                ├─ study.ts    Claude Messages API (Study Mode only)
 └─ speechSynthesis + Web Speech (fallback)          ├─ admin.ts    exam creation, review with revisions
                                                     └─ SQLite (node:sqlite) users, sessions, exams, questions,
                                                        attempts, answers, answer_revisions, study_documents
```

It runs as a single container: Express serves the built frontend and the API. The database is one SQLite file on a volume (`/data`). No microservices.

## Running it

### Docker (recommended)
```bash
cp .env.example .env    # add ANTHROPIC_API_KEY to enable Study Mode (Exam Mode works without it)
docker compose up --build
# open http://localhost:8080
```

### Without Docker (Node 22.13+)
```bash
npm run install:all
npm run build
ANTHROPIC_API_KEY=sk-ant-... npm start     # http://localhost:8080
```
For development, run `npm run dev:server` and `npm run dev:client` together. Vite proxies `/api` to port 8080.

### Environment variables
| Variable | Default | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | – | Enables Study Mode. Without it, Study Mode shows a clear "not configured" message. |
| `ANTHROPIC_MODEL` | `claude-opus-5-5` | Model used for Study Mode |
| `ANTHROPIC_EFFORT` | `low` | Response depth/latency trade-off for Study replies |
| `PORT` | `8080` | HTTP port |
| `DATABASE_PATH` | `/data/swarlekhak.db` in Docker | SQLite file location |

Demo users and three sample papers are added automatically when the database is empty: an English science paper, a Hindi social-science paper, and a two-question quick demo.

## Testing

| Suite | Command | What it checks |
|---|---|---|
| Unit | `npm run test:unit` | Command parsing (English, Hindi, transliterated), sentence detection across scripts, and the exam-integrity guard |
| End-to-end | `BASE_URL=http://localhost:8080 npm run test:e2e` | 17 steps in real Chromium. Wispr-style dictation is simulated by inserting whole phrases into the focused field, and speech output is recorded so the test can check what is spoken and in which language. Covers the full exam flow, revision history, Hindi question read-out, mixed-language answers, and the Study Mode lock. |
| Study (mock) | `npm run test:study-mock` | Runs Study Mode against a **local mock** of the Claude API (app started with `ANTHROPIC_BASE_URL=http://localhost:8097`). Checks the request shape (model, fallbacks, PDF document block, image block), read-aloud in the chosen language, and file-type validation. Does **not** test model quality. |

Live deployment (https://swarlekhak.onrender.com, 28 Nov 2026): health check OK and **E2E 17/17** against the live site. Local results (Docker image, fresh containers): unit **5/5 + integrity 1/1**; E2E **17/17, 4 consecutive runs**; Study mock **4/4**; axe **0 violations**. Testing found and fixed two real bugs: *undo* could skip the student's latest typed edit, and undoing back to the confirmed text didn't restore the "confirmed" state.

Not covered by automated tests: real Wispr Flow (a desktop/mobile app; verify by hand on a Mac or Windows machine), real TTS audio output, and real Claude responses (until the deployment has an API key).

## Limitations and future work
- **Interface language is English.** Spoken prompts ("Answer confirmed") use an English voice. Next: localise UI strings and prompts, starting with Hindi.
- **TTS quality depends on the device.** Some languages have no voice on some devices; the Settings page says so. Next: an optional cloud TTS provider for consistent multilingual voices.
- **No confidence signal from Wispr Flow.** It only delivers text, so SwarLekhak relies on read-back for verification. The low-confidence check applies only to the browser fallback.
- **Wispr Flow's own clean-up** (punctuation, filler removal, optional AI features) happens before text reaches SwarLekhak. Institutions should define which Wispr settings are allowed.
- Exam security is basic: there is no proctoring or lockdown browser, and examiners create papers through a simple form. Next: invigilator dashboard, accommodations (extra time per student), question import, and export of answer scripts to PDF.
- The live demo runs on Render's free tier, whose disk is temporary: answers saved there are cleared when the service restarts or sleeps, and the demo accounts and papers are recreated automatically. A persistent disk (paid plan) or PostgreSQL fixes this.
- SQLite in one container suits a pilot. Scaling out would mean moving to PostgreSQL.

## Repository layout
```
server/   Express API (TypeScript) – src/{index,auth,db,exam,study,admin,languages}.ts
client/   React app (TypeScript) – src/pages/*, src/lib/{speech,commands,api,app-context}
shared/   languages.json (single source of the language list)
e2e/      Playwright end-to-end tests and fixtures
scripts/  integrity guard test
docs/     video script and submission material
```
