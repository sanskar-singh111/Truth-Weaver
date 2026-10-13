<div align="center">

# ⚖️ Truth Weaver: Digital Verification

**Multi-Agent Factual Verification Workspace with Hardware-Grade Media Forensics & Triangulated Evidence Networks**

[![React 19](https://img.shields.io/badge/React%2019-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)](https://react.dev)
[![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vitejs.dev)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)](https://tailwindcss.com)
[![Google Gemini](https://img.shields.io/badge/Google%20Gemini-8E75B2?style=for-the-badge&logo=google&logoColor=white)](https://ai.google.dev)
[![Groq](https://img.shields.io/badge/Groq-F05A22?style=for-the-badge&logo=speedtest&logoColor=white)](https://groq.com)
[![MIT License](https://img.shields.io/badge/License-MIT-22c55e.svg?style=for-the-badge)](LICENSE)

<br/>

<p align="center">
  <img src="./.github/assets/hero-banner.png" alt="Truth Weaver Verification Suite Mockup" width="94%" />
  <br/>
  <em>Figure 1: Truth Weaver Operational Workspace displaying triangulated claim stance matrices, temporal video keyframe forensics, and interactive evidence decomposition graphs.</em>
</p>

---

### Quick Navigation

| [Architecture & Dataflow](#-system-architecture--dataflow) | [Feature Showcase](#-visual-feature-showcase) | [Comparative Matrix](#-media-forensics-vs-standard-llm-checking) | [Telemetry & Thresholds](#-sensor-telemetry--threshold-reference) | [Installation & Quickstart](#-installation--quickstart) |
| :---: | :---: | :---: | :---: | :---: |

</div>

<br/>

> [!IMPORTANT]
> **Why Truth Weaver Exists:** Standard Large Language Models (LLMs) cannot see raw image bytes, cannot scrub temporal video keyframes, cannot inspect voice clone spectrogram vocoder anomalies, and regularly hallucinate chronological court developments. **Truth Weaver replaces blind token prediction with an adversarial multi-tier pipeline combining deterministic signal forensics, live web corroboration, and consensus arbitration.**

---

## 🏛 System Architecture & Dataflow

Truth Weaver routes every ingested claim, social link, or media binary through a 6-stage verification cascade that isolates factual assertions, applies deterministic forensic filters, and validates evidence through multi-agent arbitration:

```mermaid
flowchart TD
    %% Node Styling
    classDef inputStyle fill:#1e293b,stroke:#3b82f6,stroke-width:2px,color:#f8fafc;
    classDef sensorStyle fill:#0f172a,stroke:#10b981,stroke-width:2px,color:#f8fafc;
    classDef aiStyle fill:#1e1b4b,stroke:#8b5cf6,stroke-width:2px,color:#f8fafc;
    classDef arbStyle fill:#31102b,stroke:#ec4899,stroke-width:2px,color:#f8fafc;
    classDef uiStyle fill:#022c22,stroke:#14b8a6,stroke-width:2px,color:#f8fafc;

    subgraph INGESTION["1. Omni-Input Ingestion & Unfurling"]
        A[User Input Ingestion]:::inputStyle
        A1[Freeform Text Claim]:::inputStyle
        A2[Social URL / X / YouTube Unfurler]:::inputStyle
        A3[Media File: MP4, MP3, JPEG, PNG]:::inputStyle
        A --> A1 & A2 & A3
    end

    subgraph PARALLEL_SENSORS["2. Deterministic Forensic Hardware & OSINT Dispatch"]
        B1["Sightengine Visual Forensics<br/>• Error Level Analysis (ELA)<br/>• Spliced Frame GenAI Probability<br/>• Deepfake Face Mask Artifacts"]:::sensorStyle
        B2["Resemble AI / DSP Acoustic Filter<br/>• Vocoder High-Frequency Cutoff (>16kHz)<br/>• Pitch Variance & Synthetic Glottal Pulse<br/>• Voice Clone Likelihood"]:::sensorStyle
        B3["Tavily & SerpAPI Web Grounding<br/>• Live Domain Authority Scrape<br/>• Chronological Legal Progression<br/>• Independent Press Stance Matrix"]:::sensorStyle
    end

    A1 & A2 & A3 --> PARALLEL_SENSORS

    subgraph MULTIMODAL_TIER["3. Tier 1: Multimodal Semantic Parsing"]
        C["Google Gemini (3.6-Flash / 3.8-Flash)<br/>• Frame-by-Frame OCR & Visual QA<br/>• Atomic Claim Breakdown<br/>• High-Demand Dynamic Account Rotation"]:::aiStyle
    end

    B1 & B2 & B3 --> C

    subgraph ADVERSARIAL_TIER["4. Tier 2: Adversarial Temporal Audit"]
        D["Groq Ultra-Fast Llama-3.3<br/>• Temporal Consistency Auditing<br/>• Rhetorical Bias & Fallacy Check<br/>• Counter-Factual Challenge Generation"]:::aiStyle
    end

    C --> D

    subgraph ARBITRATION_TIER["5. Tier 3: Consensus Arbitration"]
        E["OpenRouter DeepSeek Arbitration<br/>• Cross-Model Confidence Scoring<br/>• Discrepancy Triangulation<br/>• Weighted Synthetic Ratio Output"]:::arbStyle
    end

    D --> E

    subgraph TELEMETRY_UI["6. React Presentation & Audit Dossier"]
        F["Truth Weaver Intelligence Dashboard<br/>• Interactive 3-Cluster Knowledge Graph<br/>• Split-Lens ELA & Keyframe Scrubber<br/>• Source Stance Matrix & Cryptographic Hash"]:::uiStyle
    end

    E --> F
```

---

## 📸 Visual Feature Showcase

| Interface View | Feature Overview & Analytical Capabilities |
| :--- | :--- |
| <img src="./.github/assets/omni-bar.png" alt="Omni-Input Bar" width="420" /> | **Universal Omni-Input Ingestion Bar**<br/>• Supports single/multi-statement factual claims.<br/>• Direct social URL unfurling (X/Twitter posts via FxTwitter fallback, YouTube embeds, news articles).<br/>• Drag-and-drop multipart binary uploader handling raw video, audio, and images without browser downsampling. |
| <img src="./.github/assets/node-graph.png" alt="3-Cluster Triangulated Node Graph" width="420" /> | **3-Cluster Triangulated Evidence Graph**<br/>• Real-time HTML5 Canvas force-directed graph.<br/>• Visually clusters **Primary Claims**, **Context Limitations**, and **Source Authorities**.<br/>• Edge weights dynamically calculate confidence correlations, allowing investigators to visually trace logical dependencies. |
| <img src="./.github/assets/media-visualizer.png" alt="Split-Lens ELA & Keyframe Scrubber" width="420" /> | **Temporal Scrubber & Forensic Media Visualizer**<br/>• Asynchronous FFmpeg sampling extracting keyframes at 5s, 10s, 15s, and scene cut boundaries.<br/>• Pinpoints spliced synthetic scenes (e.g. 99% AI generated at `10.0s` vs. authentic footage at `57.0s`).<br/>• One-click seeking jumps playback to flagged timestamps. |
| <img src="./.github/assets/stance-matrix.png" alt="Claim-by-Source Stance Matrix" width="420" /> | **Domain Credibility & Stance Matrix**<br/>• Categorizes retrieved reporting into **Corroborating**, **Refuting**, or **Contextualizing**.<br/>• Incorporates automated domain trust rankings (0–100%) and publishes exact citations to counter misinformation spread. |

---

## 🔬 Media Forensics vs. Standard LLM Checking

| Forensic Dimension | Standard LLM Fact-Checking (ChatGPT / Perplexity) | Truth Weaver Deterministic Pipeline |
| :--- | :--- | :--- |
| **Pixel Manipulation & Inpainting** | ❌ **Blind.** Relies solely on text prompts and image captions; cannot inspect raw pixels or spatial frequency anomalies. | ✅ **Error Level Analysis (ELA) + Sightengine**: Evaluates discrete cosine transform (DCT) quantization error and noise residuals to highlight local edits. |
| **Audio Voice Clones & Deepfakes** | ❌ **Incapable.** Cannot analyze audio waveforms, phoneme transitions, or frequency bands. | ✅ **Resemble AI + Spectral DSP**: Detects artificial vocoder cutoffs above 16 kHz, unnatural pitch periodicity, and phase anomalies characteristic of voice models. |
| **Temporal Video Splicing** | ❌ **Zero Timeline Awareness.** Evaluates a single thumbnail or description, missing spliced synthetic frames. | ✅ **Multi-Point Keyframe Sampling (FFmpeg)**: Samples temporal segments across the clip timeline, identifying hybrid video where AI scenes are spliced into authentic footage. |
| **Chronological Legal Progression** | ⚠️ **Frequent Hallucinations.** Conflates distinct procedural phases (e.g., interim remand vs. final sentencing). | ✅ **Chronological Multi-Source Web Scrape**: Parses timestamped court dockets and reputable judicial reporting to construct an accurate timeline. |
| **API Availability & Rate Limits** | ❌ **Fails abruptly** upon encountering 429 quota exhaustion or model outage. | ✅ **KeyPool Multi-Tier Rotation**: Seamlessly cascades across Gemini accounts, Groq, and OpenRouter with automatic retry logic. |

---

## ⚙️ Sensor Telemetry & Threshold Reference

<details>
<summary><strong>🔍 Click to expand Forensic Thresholds & Hardware Constants</strong></summary>

<br/>

### 1. Sightengine Visual Telemetry
- **Endpoint**: `https://api.sightengine.com/1.0/check.json`
- **Models Loaded**: `genai,deepfake`
- **Labels** (a score is a signal, not proof; no label says that media is authentic):
  - score of `70` or more: **Strong AI-generation signal** / **Strong deepfake signal**.
  - score of `40` to `69`: **Possible AI-generation signal** / **Possible deepfake signal**.
  - lower: **No AI-generation signal detected (low score)**.
  - Videos: up to 4 frames are sampled and checked one per second; frames scoring `70` or more are listed in `detected_timestamps`.
  - Daily limit: operations are counted per UTC day (saved to `.data/`), and a check that would pass `SIGHTENGINE_DAILY_OPERATION_LIMIT` (default 500) is skipped as **Not checked (daily sensor quota reached)**.

### 2. Resemble AI Acoustic Telemetry
- **Synthetic Vocal Floor**: Probabilities `> 0.70` indicate neural text-to-speech synthesis (e.g., ElevenLabs / Bark / Tortoise).
- **Spectral Rolloff**: Loss of natural vocal harmonics between 16 kHz – 22 kHz triggers synthetic vocal alerts.

### 3. Tavily & SerpAPI OSINT Grounding
- **Search Engine**: Google Organic Index via SerpAPI / Tavily News Grounding.
- **Result Quotas**: 5–10 highly ranked domains analyzed per sub-claim.
- **Stance Classification**: Evaluated based on sentiment similarity against positive and negative semantic vectors.

</details>

<details>
<summary><strong>📄 Click to expand Standardized Output JSON Schema</strong></summary>

```json
{
  "fingerprint": "8bfa2e41f0c97d2e...",
  "status": "completed",
  "is_video": true,
  "video_url": "https://video.twimg.com/amplify_video/.../vid.mp4",
  "data": {
    "overall_verdict": {
      "verdict_label": "Supported | Contradicted | Misleading | Mixed | Unverified | Opinion",
      "scope": "Comprehensive scope of claim under scrutiny",
      "takeaway": "Direct summary of findings",
      "what_is_confirmed": "Explicit points substantiated by evidence",
      "what_is_disputed_or_needs_context": "Disputed or missing facts"
    },
    "scores": {
      "overall_confidence_percent": 94,
      "source_diversity_percent": 88
    },
    "video_forensics": {
      "manipulation_status": "Strong AI-generation signal (high score, highest of 4 sampled frames)",
      "peak_ai_percent": 99,
      "detected_timestamps": ["10.0s", "15.0s"],
      "temporal_breakdown": [
        { "timestamp": "5.0s", "ai_generated": 19, "deepfake": 0 },
        { "timestamp": "10.0s", "ai_generated": 99, "deepfake": 0 },
        { "timestamp": "15.0s", "ai_generated": 99, "deepfake": 0 },
        { "timestamp": "57.0s", "ai_generated": 0, "deepfake": 0 }
      ]
    },
    "sources": [
      {
        "title": "Reuters Fact Check",
        "url": "https://reuters.com/fact-check/...",
        "reliability_score": 96,
        "stance": "Refuting",
        "snippet": "Video depicts computer-generated military simulation..."
      }
    ]
  }
}
```

</details>

---

## 🚀 Installation & Quickstart

### Prerequisites

- **Node.js**: `v18.0.0` or higher
- **FFmpeg**: Required for video keyframe extraction and audio separation (`sudo apt install ffmpeg` or `brew install ffmpeg`)

### 1. Clone & Install Dependencies

```bash
git clone https://github.com/your-org/truth-weaver.git
cd truth-weaver
npm install
```

### 2. Environment Configuration

Copy the sample environment file:

```bash
cp .env.example .env
```

<details>
<summary><strong>🔑 Click to view Environment Variable Dictionary</strong></summary>

| Variable | Description | Required | Example |
| :--- | :--- | :---: | :--- |
| `GEMINI_API_KEYS` | Comma-separated Gemini API keys for automated account pool rotation | Yes | `AIzaSyA...,AIzaSyB...` |
| `GROQ_API_KEYS` | Groq high-speed Llama fallback API keys | Optional | `gsk_...` |
| `OPENROUTER_API_KEYS` | OpenRouter API keys for DeepSeek consensus arbitration | Optional | `sk-or-v1-...` |
| `TAVILY_API_KEYS` | Tavily Search keys for live web grounding | Recommended | `tvly-...` |
| `SERPAPI_API_KEY` | SerpAPI key for organic Google search retrieval | Optional | `...` |
| `SIGHTENGINE_API_USER` | Sightengine API User ID for deepfake & synthetic visual telemetry | Recommended | `12345678` |
| `SIGHTENGINE_API_SECRET`| Sightengine API Secret | Recommended | `abc123xyz...` |
| `RESEMBLE_API_KEY` | Resemble AI API Key for voice clone & acoustic detection | Optional | `...` |
| `PORT` | Local server port (Default: `3000`) | No | `3000` |

</details>

### 3. Launch Development Server

```bash
npm run dev
```

The application will start with full Express API routing and Vite hot middleware at:
**`http://localhost:3000`**

### 4. Run Smoke Tests & Diagnostics

Verify system health and active key pools:

```bash
curl -s http://localhost:3000/api/health
```

Run a headless verification check against the verification endpoint:

```bash
curl -s -X POST http://localhost:3000/api/verify \
  -H "Content-Type: application/json" \
  -d '{"claim_text": "Did Apollo 11 land humans on the Moon in July 1969?"}'
```

---

## 🐳 Docker Deployment

Truth Weaver includes built-in container support bundled with native FFmpeg binaries:

```bash
# Build the production image
docker build -t truth-weaver:latest .

# Run container on port 3000 with your environment configuration
docker run -d \
  -p 3000:3000 \
  --env-file .env \
  --name truth-weaver-app \
  truth-weaver:latest
```

> [!TIP]
> When hosting in cloud environments behind reverse proxies (Nginx, Cloudflare, or Cloud Run), ensure the server receives incoming requests on port `3000`. The internal streaming proxy automatically negotiates HTTP `206 Partial Content` requests for video players.

---

## 🛡️ Responsible Disclosure & Usage

Truth Weaver is designed for OSINT researchers, journalists, fact-checking organizations, and intelligence analysts. It is built to adhere to defensive digital forensics practices and does not generate synthetic media or alter original content.

---

## 📄 License

Distributed under the **MIT License**. See `LICENSE` for more information.
