# ELDERVOICE AI

Web frontend built using Antigravity.

> **ElderVoice AI is an accessible, multilingual voice-first healthcare companion designed specifically for seniors and elderly individuals.**  
> **It empowers independent living through instant voice assistance, sentence-pipelined speech synthesis, emergency SOS routing, and a dedicated caregiver dashboard.**

[![React](https://img.shields.io/badge/React-18.3.1-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-5.4.11-646C99?logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4.16-38B2AC?logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)
[![Gemini API](https://img.shields.io/badge/Google_Gemini-2.5%20%2F%203.8-4285F4?logo=google&logoColor=white)](https://ai.google.dev/)

---

> [!WARNING]
> ### Safety Disclaimer: Not a Diagnostic Tool
> **ElderVoice AI is NOT a diagnostic tool and is NOT a certified medical device.**  
> It does not diagnose diseases, recommend drug dosages, prescribe treatments, or replace certified healthcare providers. All medical and health-related guidance provided by the assistant is strictly supportive, reminding seniors to consult their primary care physician. In any acute medical crisis, dial emergency services (e.g., 911 / 112 / 108) immediately.

---

## Features

- **Voice-First Accessibility**: Hands-free voice recognition with browser-native Web Speech API (`SpeechRecognition`) and accessible manual fallback input.
- **Multilingual Support**: Real-time speech interaction and localized prompts in English (`en-US`), Hindi (`hi-IN`), and Telugu (`te-IN`).
- **Low-Latency Sentence-Pipelined TTS**: Pipelined Text-to-Speech synthesis immediately streams and vocalizes the first sentence while subsequent tokens generate in the background.
- **Instant Fast-Path Routing (0ms)**: Zero-latency local dispatch for urgent queries (SOS emergency phrases, medication status check, date/time, and family memory lookups) without round-trip network delays.
- **Hedged Fallback & Circuit Breaker**: Hedged parallel requests (primary model: `gemini-2.5-flash`, fallback model: `gemini-2.5-flash-lite`) and automated circuit breakers guarantee high availability even during rate limits or upstream latency spikes.
- **Always-Visible Emergency SOS**: Persistent, high-contrast emergency trigger that dispatches immediate caregiver alerts via EmailJS / Firestore independent of LLM connectivity.
- **Caregiver Dashboard**: Firebase Auth-authenticated management portal (role verified via custom claims or `caregivers/{uid}`) for tracking medication schedules, adherence logs, vitals, and family memory vault entries.
- **WCAG AAA Compliant Interface**: Ultra-accessible interface designed for low-vision and fine-motor difficulties, featuring `min-h-[60px]` touch targets, high contrast tokens (`elderBlue`, `warmWhite`, `crimsonAlert`, `emeraldSuccess`), and gentle 0.9x TTS pacing.

---

## Tech Stack

| Layer | Technology | Description |
| :--- | :--- | :--- |
| **Frontend Framework** | React 18 (`18.3.1`) | Functional components, hooks, and responsive state management |
| **Build Tool & Bundler** | Vite (`5.4.11`) | Ultra-fast local development and optimized production bundling |
| **Styling** | Tailwind CSS (`3.4.16`) | High-contrast, accessible WCAG AAA compliant styling |
| **AI Intelligence** | Google Gemini API (`@google/genai`) | Intent classification and streamed responses via Gemini Flash models |
| **Voice Recognition** | Web Speech API (`SpeechRecognition`) | Browser-native multilingual speech-to-text |
| **Speech Synthesis** | Web Speech API (`SpeechSynthesis`) | Pipelined sentence-by-sentence text-to-speech at 0.9x speed |
| **Backend & Persistence** | Firebase Firestore & Auth (`10.14.1`) | Real-time profile, medication adherence, and alerts sync |
| **Alert Dispatch** | EmailJS (`emailjs-com` `3.2.0`) | Automated caregiver emergency notifications |
| **Icons** | Lucide React (`0.460.0`) | Crisp, accessible iconography |

---

## Demo & Screenshots

| Senior Voice Interface | Caregiver Management Dashboard |
| :---: | :---: |
| ![Senior Voice Assistant Interface](docs/screenshots/senior-assistant.png) | ![Caregiver Portal & Adherence](docs/screenshots/caregiver-dashboard.png) |
| *High-contrast voice assistant with SOS button and instant audio feedback* | *Authenticated medication scheduler, vitals log, and memory vault* |

---

## How to Run

1. **Prerequisites**:
   - Node.js (TODO: specify required Node.js version; not defined in `package.json`)
   - npm (TODO: specify required npm version; not defined in `package.json`)
   - Google Gemini API key

2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Configure environment variables**:
   Copy `.env.example` to `.env` and populate the required values:
   ```bash
   cp .env.example .env
   ```
   Environment variable names used by the application:
   - **Google Gemini AI**: `GEMINI_API_KEY` (server-side only for `/api/gemini`), `GEMINI_RATE_LIMIT_MAX`, `GEMINI_RATE_LIMIT_WINDOW_MS`, `PRIMARY_MODEL`, `FALLBACK_MODEL`, `VITE_GEMINI_MODEL`, `VITE_GEMINI_PRIMARY_MODEL`, `VITE_GEMINI_FALLBACK_MODEL`, `VITE_PRIMARY_TIMEOUT_MS`, `VITE_HEDGE_DELAY_MS`, `VITE_FALLBACK_TIMEOUT_MS`, `VITE_FILLER_TIMEOUT_MS`, `VITE_MAX_OUTPUT_TOKENS`
   - **Firebase (optional, falls back to local storage if omitted)**: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_MEASUREMENT_ID`
   - **EmailJS (optional, simulated in console if omitted)**: `VITE_EMAILJS_SERVICE_ID`, `VITE_EMAILJS_TEMPLATE_ID`, `VITE_EMAILJS_PUBLIC_KEY`

4. **Start the development server**:
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000` in your browser (configured in `vite.config.js`).

5. **Expected result on first run**:
   The page loads with the title `ElderVoice AI - Senior Companion & Care Ecosystem` and opens the **Senior View** tab by default, displaying the **Voice Assistant & Companion**, **Daily Medication Schedule**, family/people memory section, and a bottom action bar with **Tap to Speak** and Emergency Alert controls, plus a **Caregiver View** tab.

6. **Optional production build and preview**:
   ```bash
   npm run build
   npm run preview
   ```

---

## Architecture & Processing Pipeline

```mermaid
flowchart TD
    A["Elderly Voice Input / Text Fallback"] --> B["Web Speech STT Transcription"]
    B --> C{"Fast-Path Evaluation"}
    
    C -- "SOS / Emergency" --> D["Instant Emergency Action + Alert Dispatch (0ms)"]
    C -- "Medication / Time / Family" --> E["Instant In-Memory DB Lookup (0ms)"]
    C -- "Complex Health / Conversational Query" --> F["Hedged Gemini Streaming Pipeline"]
    
    F --> G["Primary Request: gemini-2.5-flash (3s Timeout)"]
    F --> H["Hedged Request: gemini-2.5-flash-lite (after 2s)"]
    
    G --> I["Sentence Boundary Splitter"]
    H --> I
    
    I --> J["Pipelined TTS Audio (Sentence 1 at 0.9x speed)"]
    I --> K["Live Transcript Streaming & Context Actions"]
    
    D --> J
    E --> J
```

---

## Benchmark: Grounded Memory RAG

Evaluation across 30 comprehensive grounding test questions (10 people facts, 8 medication/schedule facts, 7 unanswerable queries not in DB, 5 tricky/misspelling/vague queries):

| Metric | With RAG (Real Pipeline) | Without RAG (Plain LLM + Full Dump) | Delta / Tradeoff |
| :--- | :--- | :--- | :--- |
| **Accuracy (%)** | **73.3%** (22/30) | **96.7%** (29/30) | Full dump retained broader context at the cost of latency |
| **Hallucination (%)** | **13.3%** (4/30) | **0.0%** (0/30) | Fast-path regex over-matching vs strict factual retrieval |
| **Wrong Refusal (%)** | **13.3%** (4/30) | **0.0%** (0/30) | Strict safety prompt triggered when facts fell out of top-4 |
| **Average Latency** | **1358 ms** | **4374 ms** | **3016 ms faster (3.2x speedup)** |

### Command to Re-run Benchmark
To execute the automated grounding evaluation suite against both pipelines and update `results.md` and `results.csv`:
```bash
node eval_grounding.js
```

---

## Reliability & Fault Tolerance

- **Pre-API Emergency Regex**: Critical safety phrases (`help`, `emergency`, `urgent`, `chest pain`, `cannot breathe`, `fell`, `ambulance`, `बचाओ`, `मदद`, `సహాయం`, `అత్యవసరం`) are intercepted locally before making network requests. This ensures immediate emergency routing with 0ms network latency.
- **Offline & Standalone SOS**: The `EmergencyAlertButton` component functions independently of the Gemini API. Even during network disconnects or API downtime, pressing the button triggers visual alerts and local dispatch logging.
- **Model Fallback Chain & Circuit Breakers**: The system attempts generation using the configured primary model (`gemini-2.5-flash`) and automatically fires a hedged fallback to `gemini-2.5-flash-lite` if the primary is delayed or rate-limited. If consecutive failures occur, an automated circuit breaker prevents repeated timeouts.
- **Speech Engine Resilience**: When browser speech recognition is unavailable or permission is denied, the application surfaces a diagnostic status message and provides an accessible text input field as a fallback.

---

## Limitations & Safety

- **Not a Medical Device**: ElderVoice AI is an assistive prototype for communication, routine reminders, and caregiver awareness. It is not a certified medical device and is not intended for clinical diagnosis or treatment.
- **No Diagnostic Advice**: The system never prescribes medication, calculates dosages, or diagnoses medical conditions. All medical and symptom queries return fixed guidance directing the senior to consult their doctor.
- **Server-Side Gemini Proxy**: All Gemini API requests are routed through the `/api/gemini` serverless endpoint with per-IP rate limiting so `GEMINI_API_KEY` stays strictly on the server and out of the client bundle.
- **Multilingual Validation**: While Hindi (`hi`) and Telugu (`te`) deterministic replies and UI labels are functional, they require formal clinical and linguistic review by native speakers prior to production use.

---

## Team & License

- **ElderVoice AI Team**

### License

This project is licensed under the [MIT License](LICENSE).
