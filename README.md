# MeetNotes

**MeetNotes** is a real-time AI meeting transcription, co-pilot, and structured note-taking studio built with **Next.js 16 (App Router)**, **Deepgram Nova-3**, **Google Gemini**, and **Supabase**.

It captures **dual-stream audio** directly from your browser—combining your **microphone (`You`)** and **Chrome tab audio (`Remote` with speaker diarization)**—streams live transcripts in real time, and turns conversations into speaker-attributed summaries, decisions, action items, talk-time analytics, and ready-to-send follow-ups.

---

## Key Features

- **Dual-Stream Live Audio Capture**
  - Captures microphone input (`getUserMedia`) and browser tab audio (`getDisplayMedia`) simultaneously through a single `AudioContext` (`16 kHz`) and custom `AudioWorkletProcessor` ([`public/pcm-worklet.js`](public/pcm-worklet.js)).
  - Real-time VU level meters for both Mic and Tab streams, plus active microphone device detection.
- **Real-Time Diarized Transcription**
  - Streams linear16 PCM audio over WebSockets to **Deepgram Nova-3** (`interim_results`, `smart_format`, `diarize`, `endpointing`) using short-lived tokens minted by `/api/deepgram-token`.
  - Click any speaker badge (`You`, `Speaker 1`, `Speaker 2`, etc.) to rename speakers across the transcript and persist changes to Supabase.
- **Speaker-Attributed AI Notes & Meeting Lenses**
  - Powered by **Google Gemini** (`@google/genai` with automatic model fallback in [`lib/gemini.ts`](lib/gemini.ts)).
  - Generates an **Executive Summary**, **Key Highlights**, **Speaker Breakdown** (what each speaker focused on), **Decisions**, **Action Items** (owner, due date, timestamp), and a **Follow-Up Kit** (Email + Slack/Teams recap).
  - Switch **Meeting Lenses** before or after a call (**General**, **Sales Discovery**, **Engineering Standup**, **1-on-1**, **Interview**) to tailor the AI prompt to your meeting type.
- **Live & Multi-Meeting AI Assistant**
  - Ask questions mid-call or post-call, or click **Catch me up** for a quick 3-bullet recap of the latest discussion.
  - Tick checkboxes in **History** to include any combination of past meetings from Supabase in the Assistant's context—with answers citing exact **meeting titles**, **speakers**, and **`[mm:ss]` timestamps**.
- **Pin Moments (`M` Shortcut)**
  - Press `M` (or click **Pin**) while recording to bookmark key timestamps; Gemini prioritizes pinned moments when generating notes.
- **Talk-Time Analytics, History & Sharing**
  - Visual speaker talk-time balance (word %, word count, turn count).
  - History drawer to browse, load, or delete past meetings.
  - One-click **Markdown (`.md`)** export and public shareable report pages at `/n/[token]`.
- **Light & Dark Theme**
  - Editorial Light and Obsidian Dark themes via CSS custom properties with `localStorage` persistence.

---

## Architecture & Data Flow

```mermaid
flowchart LR
  Mic["Microphone (You)"] --> AC["AudioContext (16 kHz) + PCM Worklet"]
  Tab["Chrome Tab Audio (Remote)"] --> AC
  AC -->|"Int16 PCM + AnalyserNode"| DG["Deepgram Nova-3 WebSocket"]
  DG -->|"Interim & Final Segments"| UI["Studio UI (app/page.tsx)"]
  UI -->|"POST /api/segments"| DB[("Supabase (meetings & segments)")]
  UI -->|"POST /api/meetings/[id]/notes (Lens + Pins)"| Gemini["Google Gemini (@google/genai)"]
  DB -->|"Transcript + Speaker Context"| Gemini
  Gemini -->|"Summary, Speaker Breakdown, Actions, Follow-ups"| DB
  UI -->|"POST /api/copilot (Live + Checked History UUIDs)"| Gemini
  DB -->|"GET /n/[token]"| Share["Shareable Report Page"]
```

### How Recording & Summarization Flow Works

1. **Start Recording (`start()` in `app/page.tsx`)**
   - Creates a `16000 Hz` `AudioContext`, creates a new row in Supabase via `POST /api/meetings`, and requests microphone + tab audio permissions.
   - `startSource()` in [`lib/stt.ts`](lib/stt.ts) fetches a 60s Deepgram access token from `POST /api/deepgram-token`, connects each stream through a single `MediaStreamAudioSourceNode` to both `pcm-worklet` and an `AnalyserNode` (for VU meters), and opens Deepgram WebSockets.
2. **Live Transcription & Persistence**
   - Interim results render immediately in italics; finalized segments are sorted by `start_ms`, rendered with speaker badges, and saved asynchronously via `POST /api/segments`.
3. **Stop & Summarize (`stop()` -> `generate()`)**
   - Tears down audio tracks and WebSockets, waits for Deepgram to flush trailing results and in-flight segment saves, then calls `POST /api/meetings/[id]/notes` with the selected **Lens** and **Pinned Moments**.
   - Gemini generates structured JSON (`title`, `summary`, `highlights`, `speaker_summaries`, `decisions`, `action_items`, `follow_ups`), which is saved to `meetings.notes` and returned with a `share_token`.
4. **Multi-Meeting Assistant (`POST /api/copilot`)**
   - Checking meetings in **History** stores only their UUIDs (`selectedContextIds`) in client state.
   - When you submit a question, `/api/copilot` fetches summaries, `speaker_summaries`, and segments for those UUIDs from Supabase, combines them with any active live transcript, and prompts Gemini to respond with speaker and meeting citations.

---

## Tech Stack

- **Framework:** Next.js `16.5.0` (App Router, Turbopack, `cacheComponents`, `partialPrefetching`)
- **UI & Language:** React `19.3.1`, TypeScript `^5`, Tailwind CSS `4.3.3` (`@tailwindcss/turbopack`), `Geist` & `Geist_Mono` fonts
- **Speech-to-Text:** Deepgram Nova-3 Streaming WebSocket API + Web Audio `AudioWorklet`
- **AI / LLM:** `@google/genai` (`^2.32.0`)
- **Database:** Supabase (`@supabase/supabase-js` `^2.109.0`)

---

## Project Structure

```text
meetnotes-main/
├── app/
│   ├── api/
│   │   ├── copilot/route.ts              # Live & multi-meeting AI Assistant endpoint
│   │   ├── deepgram-token/route.ts       # Mints short-lived Deepgram access tokens
│   │   ├── meetings/
│   │   │   ├── route.ts                  # GET (list history) & POST (create meeting)
│   │   │   └── [id]/
│   │   │       ├── route.ts              # GET (load), PATCH (title/rename speaker), DELETE
│   │   │       └── notes/route.ts        # POST (Gemini structured notes + speaker breakdown)
│   │   └── segments/route.ts             # POST (persist finalized transcript segments)
│   ├── components/
│   │   ├── CopilotPanel.tsx              # Assistant UI ("Catch me up", presets, multi-meeting scope)
│   │   ├── HistoryDrawer.tsx             # Slide-over history with context checkboxes & delete
│   │   └── NotesPanel.tsx                # Brief, Speaker Breakdown, Follow-ups, Analytics, Export
│   ├── n/[token]/page.tsx                # Public shareable meeting report page
│   ├── globals.css                       # Tailwind v4 + Light/Dark CSS theme variables
│   ├── layout.tsx                        # Root layout & Geist fonts
│   └── page.tsx                          # Main MeetNotes Studio workspace
├── lib/
│   ├── gemini.ts                         # Gemini client, fallback model chain, & Lens prompts
│   ├── stt.ts                            # AudioWorklet loader, Deepgram WebSocket, & level meter
│   ├── supabase.ts                       # Supabase server client
│   └── types.ts                          # Shared TypeScript types & speaker badge helpers
├── public/
│   └── pcm-worklet.js                    # AudioWorkletProcessor (Float32 -> 100ms Int16 PCM)
├── next.config.ts
└── package.json
```

---

## API Reference

| Method & Route | Purpose |
| :--- | :--- |
| `POST /api/deepgram-token` | Requests a 60-second Deepgram `access_token` for browser WebSocket streaming. |
| `GET /api/meetings` | Lists the 25 most recent meetings (`id`, `title`, `started_at`, `share_token`, `notes`). |
| `POST /api/meetings` | Creates a new meeting row and returns `{ id }`. |
| `GET /api/meetings/[id]` | Loads a single meeting and its ordered `segments`. |
| `PATCH /api/meetings/[id]` | Updates `title` or renames a speaker across all `segments` in the meeting. |
| `DELETE /api/meetings/[id]` | Deletes the meeting and all associated `segments`. |
| `POST /api/meetings/[id]/notes` | Generates structured notes with Gemini using the selected `lens` and `pins`. |
| `POST /api/segments` | Inserts a finalized transcript segment (`meeting_id`, `speaker`, `start_ms`, `text`). |
| `POST /api/copilot` | Answers questions or summarizes recent lines across live + selected history meetings. |

---

## Getting Started

### 1. Prerequisites
- **Node.js** 20+
- **Chrome / Chromium** (required for `getDisplayMedia` tab audio capture)
- API keys for **Deepgram**, **Google Gemini**, and a **Supabase** project with `meetings` and `segments` tables.

### 2. Environment Variables
Create a `.env` file in the project root:

```env
DEEPGRAM_API_KEY=your_deepgram_api_key
GEMINI_API_KEY=your_gemini_api_key
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
```

### 3. Install & Run

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in Chrome.

### 4. Recording a Meeting
1. Select a **Meeting Lens** (e.g., *General*, *Sales*, *Standup*, *1-on-1*, *Interview*) and click **Record**.
2. Grant **Microphone** permission.
3. In the browser screen-share picker, choose a **Chrome Tab** and check **Share tab audio**.
4. Speak and watch live transcription + VU meters; press `M` anytime to pin key moments.
5. Click **Stop & Summarize** (or stop tab sharing) to generate your structured brief, follow-up drafts, and shareable `/n/[token]` link.
