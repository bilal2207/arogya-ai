# Aarogya AI — Real-Time Conversational Health Intake & Clinical Screening Platform

**Aarogya AI** is a state-of-the-art, full-stack voice health screening platform. It allows patients to participate in a natural, real-time voice interview with an adaptive AI intake specialist. The system captures patient dialogue, isolates single utterances, maintains a persistent structured clinical state machine, and automatically generates doctor-ready Clinical Screening Reports.

---

## 🌟 Key Capabilities & Features

### 🎙️ 1. Real-Time Voice Intake Call
- **Interactive Voice Canvas**: Features dynamic voice visualization orbs for both patient and AI agent.
- **Continuous Speech Recognition**: Leverages the browser Web Speech API paired with WebSocket real-time audio transport.
- **Single-Utterance Isolation**: Automatically isolates completed speech turns so past conversation turns are never repeatedly sent to the backend.
- **STT Misspelling & Error Normalization**: Corrects speech recognition misinterpretations (e.g., *"facing figures"* $\rightarrow$ *"fever since last night"*, *"read it 8"* $\rightarrow$ *"severity 8/10"*).
- **Multilingual Support**: Supports both **English** and **Hindi** out-of-the-box with automatic language switching.

### 🧠 2. Intelligent Conversation State Engine (`apps/backend/conversation/`)
- **Single Source of Truth (`HealthSessionState`)**: Maintains structured health data (`patientName`, `chiefConcern`, `duration`, `severity`, `associatedSymptoms`) independently of raw transcripts.
- **Hybrid Fact Extractor (`stateExtractor.ts`)**: Combines a zero-latency deterministic rule extractor with Gemini LLM enrichment. Extracts multiple clinical facts from a single user sentence.
- **Deterministic Question Selector (`questionSelector.ts`)**: Dynamically guides the intake process through a prioritized question sequence:
  $$\text{Name} \longrightarrow \text{Chief Concern} \longrightarrow \text{Duration} \longrightarrow \text{Severity} \longrightarrow \text{Associated Symptoms} \longrightarrow \text{Conclude}$$
- **Turn Isolation & Rejection**: Ignores duplicate transcript events and preserves collected state across all turns.

### 📊 3. Clinical Report Dashboard
- **Instant Scannability**: Designed for 5-second physician scans.
- **Programmatic Field Construction**: Core intake fields are constructed programmatically from structured session state. The LLM is **never allowed** to overwrite verified clinical state with `null` or missing data.
- **Severity Meter & Triage Badges**: Visual severity score (`8 / 10`) and triage priority badges (`ROUTINE`, `ATTENTION`, `URGENT`, `EMERGENCY`, `UNDETERMINED`).
- **Screening Progress Checklist**: Tracks completion of basic information, primary concern, duration, severity, and related symptoms.
- **Clean Dialogue Transcript**: Displays authentic patient-AI dialogue while filtering internal LLM workflow reasoning.

### ⚡ 4. Robust 429 Rate Limit Fallback System
- **API Quota Protection**: Detects Google Gemini free-tier rate limits (`429 RESOURCE_EXHAUSTED`).
- **Zero-Loop Fallback**: Automatically switches to deterministic report synthesis without crashing, retrying infinitely, or dropping captured screening data.

---

## 🏗️ System Architecture

```mermaid
graph TD
    UserMic[User Microphone / Web Speech API] -->|Isolated Utterance| ClientWS[Frontend WebSocket Client]
    ClientWS -->|JSON Message / PCM Audio| BackendServer[Express WebSocket Server]
    
    BackendServer --> ConvMgr[Conversation Manager - conversationManager.ts]
    ConvMgr --> StateExtract[Hybrid State Extractor - stateExtractor.ts]
    
    StateExtract -->|Clinical Updates| StateStore[(HealthSessionState - Single Source of Truth)]
    StateStore -->|Serialize reportJson| PostgresDB[(PostgreSQL Database)]
    
    StateStore --> QSelector[Question Selector - questionSelector.ts]
    QSelector -->|Next Uncollected Field| ResponseGen[Response Generator]
    
    ResponseGen -->|Target Prompt| GeminiLive[Gemini Multimodal Live API]
    GeminiLive -->|Spoken Audio Chunk| BackendServer
    BackendServer -->|24kHz Audio Stream| ClientWS
    
    PostgresDB --> ReportGen[Report Generator - result.ts]
    StateStore --> ReportGen
    ReportGen -->|Physician Report JSON| DashboardUI[Clinical Dashboard UI]
```

---

## 💻 Technology Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend Framework** | React 18, Vite, TypeScript |
| **Styling & Icons** | Vanilla CSS, TailwindCSS, Lucide Icons, Radix UI |
| **Audio & STT** | Web Speech API (`webkitSpeechRecognition`), Web Audio API Context (24kHz PCM) |
| **Backend Runtime** | Bun v1.3+ / Node.js, Express |
| **Real-Time Communication**| WebSockets (`ws` protocol) |
| **Database & ORM** | PostgreSQL, Prisma ORM v6.19 |
| **AI Models** | Google Gemini Multimodal Live API (`models/gemini-2.5-flash-native-audio-latest`), `gemini-flash-latest` |

---

## 📁 Directory Structure

```text
ai-interviewer-main/
├── apps/
│   ├── frontend/                  # React + Vite Frontend Application
│   │   ├── src/
│   │   │   ├── components/
│   │   │   │   ├── Form.tsx       # Pre-interview intake start screen
│   │   │   │   ├── Interview.tsx  # Live voice screening call canvas
│   │   │   │   └── Result.tsx     # Physician clinical report dashboard
│   │   │   ├── App.tsx
│   │   │   └── main.tsx
│   │   └── package.json
│   │
│   └── backend/                   # Node / Bun Express & WebSocket Server
│       ├── conversation/
│       │   ├── types.ts           # HealthSessionState & turn data contracts
│       │   ├── stateExtractor.ts  # Hybrid fact extractor (Rules + Gemini)
│       │   ├── questionSelector.ts# Deterministic next-field selector
│       │   └── conversationManager.ts # Session manager & turn orchestrator
│       ├── prisma/
│       │   └── schema.prisma      # HealthCall, Message, TriageFlag schema
│       ├── db.ts                  # Prisma Client singleton
│       ├── geminiLive.ts          # Gemini Multimodal Live WebSocket relay
│       ├── result.ts              # Programmatic report generator & 429 fallback
│       ├── index.ts               # Express API routes & HTTP server
│       ├── testConversation.ts    # Multi-turn engine verification test
│       └── testReportSync.ts      # Integration test for report state sync
└── README.md
```

---

## 🚀 Installation & Setup Guide

### 1. Prerequisites
- **Bun** (recommended, v1.3+) or **Node.js** (v18+)
- **PostgreSQL Database** running on `localhost:5432`
- **Google AI Studio API Key** (Free from [aistudio.google.com](https://aistudio.google.com/))

### 2. Environment Configuration
Create a `.env` file in `apps/backend/.env`:

```env
DATABASE_URL="postgresql://postgres:9149272230Ab%23@localhost:5432/postgres?sslmode=disable"
GEMINI_API_KEY="AIzaSyYourActualGeminiApiKeyHere"
```

### 3. Database Migration
Navigate to the backend directory and synchronize the PostgreSQL schema:

```powershell
cd apps/backend
bunx prisma db push
bunx prisma generate
```

### 4. Start Backend Server
Run the Express backend server:

```powershell
cd apps/backend
bun run index.ts
```
*The server will start listening on `http://localhost:3001`.*

### 5. Start Frontend Application
In a separate terminal window, start the React dev server:

```powershell
cd apps/frontend
bun run dev
```
*Open `http://localhost:5173` in your browser.*

---

## 🧪 Automated Testing Suite

The repository includes standalone automated verification scripts to validate state extraction, conversation flow, and report synchronization independently of browser media inputs.

### Test 1: Golden Multi-Turn Conversation Engine Test
Tests the 5-turn intake conversation flow, state updates, and assertion matching:

```powershell
cd apps/backend
bun run testConversation.ts
```

### Test 2: Report State Synchronization Integration Test
Verifies that noisy STT transcripts (e.g. *"Saeed last night"*, *"I would read it 8"*, *"nausea and dizziness"*) correctly produce a 100% complete clinical report with zero missing fields:

```powershell
cd apps/backend
bun run testReportSync.ts
```

---

## ⚠️ Medical Safety & Clinical Disclaimer

> **IMPORTANT MEDICAL NOTICE**: Aarogya AI is designed solely as an **AI-assisted clinical intake screening aid** for preliminary symptom documentation. It is **NOT** a diagnostic system, medical device, or replacement for professional clinical advice. All evaluations, triage flags, and summaries generated by the platform must be reviewed by a licensed healthcare professional.