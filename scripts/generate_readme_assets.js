import fs from "fs";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);
const outputDir = path.resolve(".github/assets");

if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

// ----------------------------------------------------------------------------
// 1. HERO BANNER (1200 x 630)
// ----------------------------------------------------------------------------
const heroSvg = `<svg width="1200" height="630" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#090d16"/>
      <stop offset="50%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#080c14"/>
    </linearGradient>
    <linearGradient id="blueCyan" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#38bdf8"/>
      <stop offset="100%" stop-color="#818cf8"/>
    </linearGradient>
    <linearGradient id="redRose" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#f43f5e"/>
      <stop offset="100%" stop-color="#fb7185"/>
    </linearGradient>
    <linearGradient id="emeraldTeal" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#10b981"/>
      <stop offset="100%" stop-color="#34d399"/>
    </linearGradient>
    <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="8" result="blur"/>
      <feMerge>
        <feMergeNode in="blur"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>
  </defs>

  <!-- Background -->
  <rect width="1200" height="630" fill="url(#bgGrad)"/>

  <!-- Subtle Grid Pattern -->
  <g stroke="#334155" stroke-width="0.75" opacity="0.35">
    <line x1="0" y1="90" x2="1200" y2="90"/>
    <line x1="0" y1="180" x2="1200" y2="180"/>
    <line x1="0" y1="270" x2="1200" y2="270"/>
    <line x1="0" y1="360" x2="1200" y2="360"/>
    <line x1="0" y1="450" x2="1200" y2="450"/>
    <line x1="0" y1="540" x2="1200" y2="540"/>
    <line x1="200" y1="0" x2="200" y2="630"/>
    <line x1="400" y1="0" x2="400" y2="630"/>
    <line x1="600" y1="0" x2="600" y2="630"/>
    <line x1="800" y1="0" x2="800" y2="630"/>
    <line x1="1000" y1="0" x2="1000" y2="630"/>
  </g>

  <!-- Top App Navigation Header -->
  <rect x="40" y="30" width="1120" height="54" rx="12" fill="#1e293b" fill-opacity="0.7" stroke="#475569" stroke-width="1"/>
  <circle cx="70" cy="57" r="6" fill="#f43f5e"/>
  <circle cx="92" cy="57" r="6" fill="#f59e0b"/>
  <circle cx="114" cy="57" r="6" fill="#10b981"/>
  
  <text x="145" y="62" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="16" font-weight="700" fill="#f8fafc" letter-spacing="0.5">TRUTH WEAVER</text>
  <text x="275" y="62" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="12" font-weight="600" fill="#38bdf8" letter-spacing="1.5">// DIGITAL FORENSIC INTELLIGENCE</text>
  
  <!-- Right status chips -->
  <rect x="850" y="44" width="140" height="26" rx="13" fill="#064e3b" stroke="#059669" stroke-width="1"/>
  <circle cx="866" cy="57" r="4" fill="#34d399"/>
  <text x="880" y="61" font-family="sans-serif" font-size="11" font-weight="600" fill="#a7f3d0">SENSORS ONLINE</text>

  <rect x="1005" y="44" width="135" height="26" rx="13" fill="#31102b" stroke="#db2777" stroke-width="1"/>
  <text x="1025" y="61" font-family="sans-serif" font-size="11" font-weight="600" fill="#fbcfe8">MULTI-TIER ACTIVE</text>

  <!-- 3 Primary Workspace Columns -->
  <!-- Col 1: Verdict & Investigation Dossier -->
  <rect x="40" y="105" width="350" height="490" rx="16" fill="#0f172a" fill-opacity="0.9" stroke="#334155" stroke-width="1.5"/>
  <rect x="60" y="125" width="110" height="24" rx="6" fill="#4c0519" stroke="#be123c" stroke-width="1"/>
  <text x="72" y="141" font-family="sans-serif" font-size="11" font-weight="700" fill="#fda4af">VERDICT: REFUTED</text>
  
  <text x="60" y="180" font-family="sans-serif" font-size="18" font-weight="700" fill="#f8fafc">Viral Combat Engagement</text>
  <text x="60" y="202" font-family="sans-serif" font-size="12" fill="#94a3b8">Source: X / Twitter @viral_clip_archive</text>

  <rect x="60" y="225" width="310" height="75" rx="10" fill="#1e293b" stroke="#334155" stroke-width="1"/>
  <text x="75" y="248" font-family="sans-serif" font-size="11" font-weight="600" fill="#cbd5e1">FINDINGS SUMMARY</text>
  <text x="75" y="268" font-family="sans-serif" font-size="11" fill="#94a3b8">Footage contains spliced synthetic media</text>
  <text x="75" y="286" font-family="sans-serif" font-size="11" fill="#94a3b8">generated via video game CGI at 10.0s &amp; 15.0s.</text>

  <!-- Metric Gauges -->
  <text x="60" y="330" font-family="sans-serif" font-size="12" font-weight="600" fill="#64748b">SYNTHETIC MANIPULATION PROBABILITY</text>
  <rect x="60" y="342" width="310" height="12" rx="6" fill="#1e293b"/>
  <rect x="60" y="342" width="280" height="12" rx="6" fill="url(#redRose)"/>
  <text x="345" y="330" font-family="sans-serif" font-size="14" font-weight="800" fill="#f43f5e">99%</text>

  <text x="60" y="385" font-family="sans-serif" font-size="12" font-weight="600" fill="#64748b">SOURCE CREDIBILITY CONSENSUS</text>
  <rect x="60" y="397" width="310" height="12" rx="6" fill="#1e293b"/>
  <rect x="60" y="397" width="260" height="12" rx="6" fill="url(#emeraldTeal)"/>
  <text x="345" y="385" font-family="sans-serif" font-size="14" font-weight="800" fill="#10b981">92%</text>

  <!-- Source chips -->
  <rect x="60" y="440" width="310" height="130" rx="10" fill="#1e293b" fill-opacity="0.6" stroke="#334155" stroke-width="1"/>
  <text x="75" y="465" font-family="sans-serif" font-size="11" font-weight="700" fill="#38bdf8">CORROBORATING INTEL</text>
  <circle cx="80" cy="490" r="4" fill="#f43f5e"/>
  <text x="92" y="494" font-family="sans-serif" font-size="11" fill="#e2e8f0">Reuters: "DCS Simulation footage mislabeled"</text>
  <circle cx="80" cy="515" r="4" fill="#f43f5e"/>
  <text x="92" y="519" font-family="sans-serif" font-size="11" fill="#e2e8f0">Bellingcat: "Terrain coordinates refute claim"</text>
  <circle cx="80" cy="540" r="4" fill="#10b981"/>
  <text x="92" y="544" font-family="sans-serif" font-size="11" fill="#e2e8f0">AP Fact: "Audio track altered in post-production"</text>

  <!-- Col 2: Media Forensics & Temporal Scrubber -->
  <rect x="410" y="105" width="410" height="490" rx="16" fill="#0f172a" fill-opacity="0.9" stroke="#334155" stroke-width="1.5"/>
  <text x="430" y="135" font-family="sans-serif" font-size="13" font-weight="700" fill="#38bdf8" letter-spacing="1">TEMPORAL VIDEO SCRUBBER &amp; KEYFRAMES</text>

  <!-- Video player viewport -->
  <rect x="430" y="150" width="370" height="190" rx="12" fill="#020617" stroke="#1e293b" stroke-width="2"/>
  
  <!-- Simulated video target graphics -->
  <rect x="470" y="180" width="130" height="110" rx="8" fill="#1e293b" stroke="#38bdf8" stroke-dasharray="4,4"/>
  <text x="480" y="235" font-family="monospace" font-size="11" fill="#38bdf8">AI SPLICED [99%]</text>
  <rect x="630" y="195" width="140" height="85" rx="8" fill="#1e293b" stroke="#10b981"/>
  <text x="645" y="240" font-family="monospace" font-size="11" fill="#10b981">AUTHENTIC [0%]</text>

  <!-- Video Controls & Time overlay -->
  <rect x="445" y="305" width="340" height="24" rx="6" fill="#0f172a" fill-opacity="0.8"/>
  <circle cx="460" cy="317" r="6" fill="#38bdf8"/>
  <line x1="475" y1="317" x2="730" y2="317" stroke="#334155" stroke-width="4" stroke-linecap="round"/>
  <line x1="475" y1="317" x2="560" y2="317" stroke="#f43f5e" stroke-width="4" stroke-linecap="round"/>
  <circle cx="560" cy="317" r="7" fill="#f43f5e" filter="url(#glow)"/>
  <text x="745" y="321" font-family="monospace" font-size="11" fill="#94a3b8">00:15 / 01:28</text>

  <!-- Keyframe Timeline Strips -->
  <text x="430" y="365" font-family="sans-serif" font-size="11" font-weight="600" fill="#64748b">KEYFRAME TIMELINE BREAKDOWN</text>
  
  <g transform="translate(430, 380)">
    <!-- Frame 1 -->
    <rect x="0" y="0" width="85" height="95" rx="8" fill="#1e293b" stroke="#334155"/>
    <text x="10" y="20" font-family="monospace" font-size="10" fill="#94a3b8">05.0s</text>
    <rect x="10" y="30" width="65" height="40" rx="4" fill="#0f172a"/>
    <text x="14" y="85" font-family="sans-serif" font-size="10" font-weight="700" fill="#38bdf8">AI: 19%</text>

    <!-- Frame 2 (FLAGGED) -->
    <rect x="95" y="0" width="85" height="95" rx="8" fill="#4c0519" stroke="#f43f5e" stroke-width="1.5"/>
    <text x="105" y="20" font-family="monospace" font-size="10" fill="#fca5a5">10.0s</text>
    <rect x="105" y="30" width="65" height="40" rx="4" fill="#881337"/>
    <text x="109" y="85" font-family="sans-serif" font-size="10" font-weight="700" fill="#f43f5e">AI: 99%</text>

    <!-- Frame 3 (FLAGGED) -->
    <rect x="190" y="0" width="85" height="95" rx="8" fill="#4c0519" stroke="#f43f5e" stroke-width="1.5"/>
    <text x="200" y="20" font-family="monospace" font-size="10" fill="#fca5a5">15.0s</text>
    <rect x="200" y="30" width="65" height="40" rx="4" fill="#881337"/>
    <text x="204" y="85" font-family="sans-serif" font-size="10" font-weight="700" fill="#f43f5e">AI: 99%</text>

    <!-- Frame 4 (Authentic) -->
    <rect x="285" y="0" width="85" height="95" rx="8" fill="#064e3b" stroke="#10b981"/>
    <text x="295" y="20" font-family="monospace" font-size="10" fill="#6ee7b7">57.0s</text>
    <rect x="295" y="30" width="65" height="40" rx="4" fill="#022c22"/>
    <text x="299" y="85" font-family="sans-serif" font-size="10" font-weight="700" fill="#10b981">REAL: 0%</text>
  </g>

  <!-- Audio Waveform at bottom of Col 2 -->
  <rect x="430" y="495" width="370" height="75" rx="10" fill="#1e293b" stroke="#334155"/>
  <text x="445" y="515" font-family="sans-serif" font-size="11" font-weight="600" fill="#cbd5e1">ACOUSTIC SPECTROGRAM (Resemble AI)</text>
  <path d="M 445 545 Q 460 525 475 545 T 505 545 T 535 520 T 565 550 T 595 530 T 625 555 T 655 535 T 685 545 T 715 520 T 745 550 T 775 545" stroke="#f59e0b" stroke-width="2" fill="none"/>
  <text x="445" y="560" font-family="sans-serif" font-size="10" fill="#94a3b8">Vocoder High-Frequency Cutoff Flagged (&gt;16kHz Artificial Rolloff)</text>

  <!-- Col 3: Triangulated 3-Cluster Knowledge Graph -->
  <rect x="840" y="105" width="320" height="490" rx="16" fill="#0f172a" fill-opacity="0.9" stroke="#334155" stroke-width="1.5"/>
  <text x="860" y="135" font-family="sans-serif" font-size="13" font-weight="700" fill="#a855f7" letter-spacing="1">EVIDENCE NETWORK GRAPH</text>

  <!-- Graph canvas simulation -->
  <g transform="translate(860, 160)">
    <!-- Connecting Edges -->
    <line x1="140" y1="120" x2="60" y2="50" stroke="#64748b" stroke-width="1.5" stroke-dasharray="3,3"/>
    <line x1="140" y1="120" x2="220" y2="60" stroke="#64748b" stroke-width="1.5"/>
    <line x1="140" y1="120" x2="70" y2="220" stroke="#f43f5e" stroke-width="2"/>
    <line x1="140" y1="120" x2="210" y2="210" stroke="#10b981" stroke-width="2"/>

    <!-- Central Node: Core Claim -->
    <circle cx="140" cy="120" r="28" fill="#4c0519" stroke="#f43f5e" stroke-width="3" filter="url(#glow)"/>
    <text x="140" y="124" font-family="sans-serif" font-size="9" font-weight="800" fill="#fff" text-anchor="middle">PRIMARY CLAIM</text>

    <!-- Cluster 1: Context Limitations (Amber) -->
    <circle cx="60" cy="50" r="20" fill="#451a03" stroke="#f59e0b" stroke-width="2"/>
    <text x="60" y="54" font-family="sans-serif" font-size="8" font-weight="700" fill="#fde68a" text-anchor="middle">CGI ASSET</text>

    <!-- Cluster 2: Spatial Metadata (Cyan) -->
    <circle cx="220" cy="60" r="22" fill="#082f49" stroke="#38bdf8" stroke-width="2"/>
    <text x="220" y="64" font-family="sans-serif" font-size="8" font-weight="700" fill="#bae6fd" text-anchor="middle">GEOLOC 48°</text>

    <!-- Cluster 3: Source Authorities (Emerald) -->
    <circle cx="70" cy="220" r="22" fill="#022c22" stroke="#10b981" stroke-width="2"/>
    <text x="70" y="224" font-family="sans-serif" font-size="8" font-weight="700" fill="#a7f3d0" text-anchor="middle">REUTERS</text>

    <circle cx="210" cy="210" r="22" fill="#022c22" stroke="#10b981" stroke-width="2"/>
    <text x="210" y="214" font-family="sans-serif" font-size="8" font-weight="700" fill="#a7f3d0" text-anchor="middle">BELLINGCAT</text>
  </g>

  <!-- Node inspector card -->
  <rect x="860" y="440" width="280" height="130" rx="10" fill="#1e293b" stroke="#334155"/>
  <text x="875" y="465" font-family="sans-serif" font-size="11" font-weight="700" fill="#f8fafc">SELECTED NODE INSPECTOR</text>
  <text x="875" y="485" font-family="sans-serif" font-size="11" fill="#94a3b8">Node ID: <tspan fill="#38bdf8">src_reuters_01</tspan></text>
  <text x="875" y="503" font-family="sans-serif" font-size="11" fill="#94a3b8">Type: <tspan fill="#10b981">Verified Fact-Check Agency</tspan></text>
  <text x="875" y="521" font-family="sans-serif" font-size="11" fill="#94a3b8">Trust Weight: <tspan fill="#f8fafc">0.96 (High Authority)</tspan></text>
  <text x="875" y="545" font-family="sans-serif" font-size="10" fill="#38bdf8">→ Inspect cryptographic audit proof</text>
</svg>`;

// ----------------------------------------------------------------------------
// 2. OMNI-INPUT BAR (840 x 420)
// ----------------------------------------------------------------------------
const omniBarSvg = `<svg width="840" height="420" viewBox="0 0 840 420" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="omniBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0b0f19"/>
      <stop offset="100%" stop-color="#111827"/>
    </linearGradient>
    <linearGradient id="btnGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#2563eb"/>
      <stop offset="100%" stop-color="#38bdf8"/>
    </linearGradient>
  </defs>

  <rect width="840" height="420" fill="url(#omniBg)"/>

  <!-- Card Frame -->
  <rect x="30" y="30" width="780" height="360" rx="16" fill="#0f172a" stroke="#334155" stroke-width="1.5"/>

  <!-- Ingestion Modes Pill Switcher -->
  <rect x="55" y="55" width="410" height="42" rx="10" fill="#1e293b" stroke="#334155"/>
  <rect x="60" y="60" width="130" height="32" rx="8" fill="#3b82f6"/>
  <text x="125" y="81" font-family="sans-serif" font-size="12" font-weight="700" fill="#ffffff" text-anchor="middle">CLAIM / TEXT</text>

  <text x="255" y="81" font-family="sans-serif" font-size="12" font-weight="600" fill="#94a3b8" text-anchor="middle">SOCIAL LINK / URL</text>
  <text x="390" y="81" font-family="sans-serif" font-size="12" font-weight="600" fill="#94a3b8" text-anchor="middle">MEDIA BINARY</text>

  <!-- URL / Text Input Area -->
  <rect x="55" y="115" width="730" height="120" rx="12" fill="#020617" stroke="#475569" stroke-width="1.5"/>
  <text x="75" y="145" font-family="sans-serif" font-size="13" font-weight="600" fill="#38bdf8">CLAIM STATEMENT OR SOCIAL MEDIA LINK</text>
  <text x="75" y="175" font-family="monospace" font-size="14" fill="#f8fafc">https://x.com/BreakingNews/status/2096865800829440297</text>
  <text x="75" y="205" font-family="sans-serif" font-size="12" fill="#64748b">Claim: "Fact check viral video alleging airstrike deployment in contested airspace..."</text>

  <!-- File Upload Drag and Drop Ribbon -->
  <rect x="55" y="250" width="450" height="70" rx="10" fill="#1e293b" fill-opacity="0.5" stroke="#475569" stroke-dasharray="6,6"/>
  <text x="135" y="280" font-family="sans-serif" font-size="12" font-weight="600" fill="#e2e8f0">Drop raw video, audio, or image binary</text>
  <text x="135" y="300" font-family="sans-serif" font-size="11" fill="#94a3b8">Supports MP4, WEBM, MP3, WAV, JPG, PNG up to 25MB</text>
  <circle cx="95" cy="285" r="16" fill="#334155"/>
  <path d="M 95 277 L 95 293 M 89 283 L 95 277 L 101 283" stroke="#38bdf8" stroke-width="2" fill="none" stroke-linecap="round"/>

  <!-- Submit and Verify Action Button -->
  <rect x="520" y="250" width="265" height="70" rx="12" fill="url(#btnGrad)"/>
  <text x="652" y="285" font-family="sans-serif" font-size="15" font-weight="800" fill="#ffffff" text-anchor="middle">VERIFY INTEL NOW</text>
  <text x="652" y="304" font-family="sans-serif" font-size="11" font-weight="500" fill="#dbeafe" text-anchor="middle">Multi-Tier Forensic Ingestion Active</text>

  <!-- Hardware Telemetry status indicator at bottom -->
  <circle cx="70" cy="355" r="5" fill="#10b981"/>
  <text x="85" y="359" font-family="sans-serif" font-size="11" fill="#94a3b8">Forensic Sensors: <tspan fill="#34d399">Sightengine GenAI</tspan>, <tspan fill="#38bdf8">Resemble Voice</tspan>, <tspan fill="#818cf8">Tavily Live Grounding</tspan></text>
</svg>`;

// ----------------------------------------------------------------------------
// 3. NODE GRAPH (840 x 420)
// ----------------------------------------------------------------------------
const nodeGraphSvg = `<svg width="840" height="420" viewBox="0 0 840 420" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="graphBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#070a13"/>
      <stop offset="100%" stop-color="#0f172a"/>
    </linearGradient>
    <filter id="nodeGlow" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="6" result="blur"/>
      <feMerge>
        <feMergeNode in="blur"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>
  </defs>

  <rect width="840" height="420" fill="url(#graphBg)"/>
  <rect x="25" y="25" width="790" height="370" rx="16" fill="#0b1120" stroke="#334155" stroke-width="1.5"/>

  <!-- Title & Legend -->
  <text x="50" y="60" font-family="sans-serif" font-size="15" font-weight="700" fill="#f8fafc">3-CLUSTER TRIANGULATED EVIDENCE GRAPH</text>
  <text x="50" y="80" font-family="sans-serif" font-size="11" fill="#94a3b8">Interactive force-directed topology showing claim decomposition &amp; source corroboration</text>

  <!-- Legend Pills -->
  <g transform="translate(480, 50)">
    <circle cx="10" cy="10" r="5" fill="#f43f5e"/>
    <text x="22" y="14" font-family="sans-serif" font-size="11" fill="#fca5a5">Primary Claim</text>
    <circle cx="120" cy="10" r="5" fill="#f59e0b"/>
    <text x="132" y="14" font-family="sans-serif" font-size="11" fill="#fde68a">Context Limit</text>
    <circle cx="230" cy="10" r="5" fill="#10b981"/>
    <text x="242" y="14" font-family="sans-serif" font-size="11" fill="#a7f3d0">Source Authority</text>
  </g>

  <!-- Canvas Simulation Graph -->
  <g transform="translate(100, 110)">
    <!-- Dynamic Vectors -->
    <line x1="320" y1="130" x2="160" y2="60" stroke="#f43f5e" stroke-width="3" stroke-opacity="0.8"/>
    <line x1="320" y1="130" x2="480" y2="60" stroke="#f59e0b" stroke-width="2.5"/>
    <line x1="320" y1="130" x2="180" y2="200" stroke="#10b981" stroke-width="3"/>
    <line x1="320" y1="130" x2="460" y2="200" stroke="#10b981" stroke-width="2.5"/>
    <line x1="160" y1="60" x2="180" y2="200" stroke="#475569" stroke-width="1.5" stroke-dasharray="4,4"/>

    <!-- Central Node -->
    <circle cx="320" cy="130" r="38" fill="#4c0519" stroke="#f43f5e" stroke-width="3" filter="url(#nodeGlow)"/>
    <text x="320" y="130" font-family="sans-serif" font-size="11" font-weight="800" fill="#ffffff" text-anchor="middle">PRIMARY CLAIM</text>
    <text x="320" y="146" font-family="sans-serif" font-size="9" fill="#fca5a5" text-anchor="middle">Conf: 94%</text>

    <!-- Cluster Node 1 -->
    <circle cx="160" cy="60" r="28" fill="#451a03" stroke="#f59e0b" stroke-width="2"/>
    <text x="160" y="60" font-family="sans-serif" font-size="9" font-weight="700" fill="#fde68a" text-anchor="middle">CGI SIMULATION</text>
    <text x="160" y="74" font-family="sans-serif" font-size="8" fill="#fed7aa" text-anchor="middle">DCS Asset Match</text>

    <!-- Cluster Node 2 -->
    <circle cx="480" cy="60" r="28" fill="#082f49" stroke="#38bdf8" stroke-width="2"/>
    <text x="480" y="60" font-family="sans-serif" font-size="9" font-weight="700" fill="#bae6fd" text-anchor="middle">TERRAIN GEOLOC</text>
    <text x="480" y="74" font-family="sans-serif" font-size="8" fill="#7dd3fc" text-anchor="middle">48.23°N Coordinate</text>

    <!-- Cluster Node 3: Reuters -->
    <circle cx="180" cy="200" r="30" fill="#022c22" stroke="#10b981" stroke-width="2"/>
    <text x="180" y="200" font-family="sans-serif" font-size="10" font-weight="700" fill="#a7f3d0" text-anchor="middle">REUTERS INTEL</text>
    <text x="180" y="214" font-family="sans-serif" font-size="8" fill="#6ee7b7" text-anchor="middle">Trust: 96%</text>

    <!-- Cluster Node 4: Bellingcat -->
    <circle cx="460" cy="200" r="30" fill="#022c22" stroke="#10b981" stroke-width="2"/>
    <text x="460" y="200" font-family="sans-serif" font-size="10" font-weight="700" fill="#a7f3d0" text-anchor="middle">BELLINGCAT</text>
    <text x="460" y="214" font-family="sans-serif" font-size="8" fill="#6ee7b7" text-anchor="middle">Trust: 94%</text>
  </g>

  <!-- Interactive Inspector overlay box -->
  <rect x="50" y="325" width="740" height="50" rx="8" fill="#1e293b" stroke="#334155"/>
  <text x="70" y="355" font-family="sans-serif" font-size="12" fill="#cbd5e1"><tspan font-weight="700" fill="#f8fafc">Triangulation Consensus:</tspan> 3 High-Authority sources refute footage authenticity. Synthetic video keyframes correlate directly with simulated flight dynamics.</text>
</svg>`;

// ----------------------------------------------------------------------------
// 4. MEDIA VISUALIZER & KEYFRAME SCRUBBER (840 x 420)
// ----------------------------------------------------------------------------
const visualizerSvg = `<svg width="840" height="420" viewBox="0 0 840 420" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="visBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0a0f1d"/>
      <stop offset="100%" stop-color="#111827"/>
    </linearGradient>
  </defs>

  <rect width="840" height="420" fill="url(#visBg)"/>
  <rect x="25" y="25" width="790" height="370" rx="16" fill="#0b1120" stroke="#334155" stroke-width="1.5"/>

  <!-- Title & Mode -->
  <text x="50" y="60" font-family="sans-serif" font-size="15" font-weight="700" fill="#f8fafc">TEMPORAL MEDIA SCRUBBER &amp; SPLICED SCENE INSPECTOR</text>
  <rect x="630" y="44" width="160" height="24" rx="6" fill="#4c0519" stroke="#f43f5e"/>
  <text x="710" y="60" font-family="sans-serif" font-size="11" font-weight="700" fill="#fca5a5" text-anchor="middle">HYBRID AI DETECTED</text>

  <!-- Main Viewport + Split Lens ELA simulation -->
  <rect x="50" y="85" width="460" height="200" rx="12" fill="#020617" stroke="#1e293b" stroke-width="2"/>
  
  <!-- Left half: Original RGB -->
  <rect x="52" y="87" width="228" height="196" fill="#0f172a"/>
  <text x="75" y="115" font-family="monospace" font-size="11" fill="#38bdf8">RAW RGB FRAME</text>
  
  <!-- Center Split Line -->
  <line x1="280" y1="85" x2="280" y2="285" stroke="#f43f5e" stroke-width="2" stroke-dasharray="4,4"/>
  
  <!-- Right half: Error Level Analysis ELA -->
  <rect x="282" y="87" width="226" height="196" fill="#180b1f"/>
  <text x="300" y="115" font-family="monospace" font-size="11" fill="#e879f9">ELA FORENSIC LENS</text>
  <!-- DCT noise points -->
  <circle cx="340" cy="180" r="16" fill="#ec4899" fill-opacity="0.4"/>
  <circle cx="410" cy="160" r="22" fill="#f43f5e" fill-opacity="0.5"/>
  <text x="375" y="240" font-family="monospace" font-size="10" fill="#fca5a5">INPAINTING ANOMALY</text>

  <!-- Right side panel: Telemetry stats -->
  <rect x="530" y="85" width="260" height="200" rx="12" fill="#1e293b" stroke="#334155"/>
  <text x="550" y="115" font-family="sans-serif" font-size="12" font-weight="700" fill="#f8fafc">SENSOR TELEMETRY</text>
  
  <text x="550" y="145" font-family="sans-serif" font-size="11" fill="#94a3b8">Peak Synthetic Probability:</text>
  <text x="745" y="145" font-family="sans-serif" font-size="13" font-weight="800" fill="#f43f5e">99%</text>

  <text x="550" y="175" font-family="sans-serif" font-size="11" fill="#94a3b8">Flagged Timestamps:</text>
  <text x="735" y="175" font-family="monospace" font-size="11" font-weight="700" fill="#f59e0b">10.0s, 15.0s</text>

  <text x="550" y="205" font-family="sans-serif" font-size="11" fill="#94a3b8">Deepfake Mask Probability:</text>
  <text x="755" y="205" font-family="sans-serif" font-size="12" font-weight="700" fill="#10b981">0.1%</text>

  <text x="550" y="235" font-family="sans-serif" font-size="11" fill="#94a3b8">Acoustic Clone Score:</text>
  <text x="755" y="235" font-family="sans-serif" font-size="12" font-weight="700" fill="#f43f5e">94%</text>

  <rect x="550" y="250" width="220" height="24" rx="4" fill="#020617"/>
  <text x="560" y="266" font-family="monospace" font-size="10" fill="#38bdf8">FFmpeg 5-Point Temporal Scan: PASS</text>

  <!-- Keyframe Timeline Strips below -->
  <g transform="translate(50, 300)">
    <!-- 05.0s -->
    <rect x="0" y="0" width="170" height="75" rx="8" fill="#1e293b" stroke="#334155"/>
    <text x="15" y="22" font-family="monospace" font-size="11" fill="#94a3b8">05.0s Frame</text>
    <text x="15" y="42" font-family="sans-serif" font-size="12" font-weight="700" fill="#38bdf8">AI Score: 19%</text>
    <text x="15" y="60" font-family="sans-serif" font-size="10" fill="#64748b">Ambient non-spliced</text>

    <!-- 10.0s [FLAGGED] -->
    <rect x="190" y="0" width="170" height="75" rx="8" fill="#4c0519" stroke="#f43f5e" stroke-width="1.5"/>
    <text x="205" y="22" font-family="monospace" font-size="11" fill="#fca5a5">10.0s Frame [FLAG]</text>
    <text x="205" y="42" font-family="sans-serif" font-size="12" font-weight="700" fill="#f43f5e">AI Score: 99%</text>
    <text x="205" y="60" font-family="sans-serif" font-size="10" fill="#fca5a5">Synthetic CGI Strike</text>

    <!-- 15.0s [FLAGGED] -->
    <rect x="380" y="0" width="170" height="75" rx="8" fill="#4c0519" stroke="#f43f5e" stroke-width="1.5"/>
    <text x="395" y="22" font-family="monospace" font-size="11" fill="#fca5a5">15.0s Frame [FLAG]</text>
    <text x="395" y="42" font-family="sans-serif" font-size="12" font-weight="700" fill="#f43f5e">AI Score: 99%</text>
    <text x="395" y="60" font-family="sans-serif" font-size="10" fill="#fca5a5">Synthetic Explosion</text>

    <!-- 57.0s [AUTHENTIC] -->
    <rect x="570" y="0" width="170" height="75" rx="8" fill="#064e3b" stroke="#10b981"/>
    <text x="585" y="22" font-family="monospace" font-size="11" fill="#6ee7b7">57.0s Frame</text>
    <text x="585" y="42" font-family="sans-serif" font-size="12" font-weight="700" fill="#10b981">AI Score: 0%</text>
    <text x="585" y="60" font-family="sans-serif" font-size="10" fill="#a7f3d0">Authentic Ground Scene</text>
  </g>
</svg>`;

// ----------------------------------------------------------------------------
// 5. STANCE MATRIX (840 x 420)
// ----------------------------------------------------------------------------
const stanceMatrixSvg = `<svg width="840" height="420" viewBox="0 0 840 420" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="matrixBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#080c16"/>
      <stop offset="100%" stop-color="#0f172a"/>
    </linearGradient>
  </defs>

  <rect width="840" height="420" fill="url(#matrixBg)"/>
  <rect x="25" y="25" width="790" height="370" rx="16" fill="#0b1120" stroke="#334155" stroke-width="1.5"/>

  <!-- Title -->
  <text x="50" y="60" font-family="sans-serif" font-size="15" font-weight="700" fill="#f8fafc">CLAIM-BY-SOURCE STANCE &amp; CREDIBILITY MATRIX</text>
  <text x="50" y="80" font-family="sans-serif" font-size="11" fill="#94a3b8">Multi-agent OSINT corroboration mapping reported findings against factual ground truth</text>

  <!-- Table Header -->
  <rect x="50" y="100" width="740" height="36" rx="6" fill="#1e293b"/>
  <text x="70" y="123" font-family="sans-serif" font-size="11" font-weight="700" fill="#94a3b8">SOURCE AUTHORITY</text>
  <text x="270" y="123" font-family="sans-serif" font-size="11" font-weight="700" fill="#94a3b8">DOMAIN TRUST</text>
  <text x="400" y="123" font-family="sans-serif" font-size="11" font-weight="700" fill="#94a3b8">STANCE</text>
  <text x="530" y="123" font-family="sans-serif" font-size="11" font-weight="700" fill="#94a3b8">FINDINGS &amp; CITATION</text>

  <!-- Row 1: Reuters -->
  <g transform="translate(50, 145)">
    <rect x="0" y="0" width="740" height="50" rx="6" fill="#0f172a" stroke="#1e293b"/>
    <text x="20" y="25" font-family="sans-serif" font-size="12" font-weight="700" fill="#f8fafc">Reuters Fact Check</text>
    <text x="20" y="40" font-family="sans-serif" font-size="10" fill="#64748b">reuters.com/fact-check</text>

    <!-- Trust Badge -->
    <rect x="220" y="14" width="75" height="22" rx="4" fill="#064e3b"/>
    <text x="257" y="29" font-family="sans-serif" font-size="11" font-weight="700" fill="#34d399" text-anchor="middle">96% HIGH</text>

    <!-- Stance Badge -->
    <rect x="350" y="14" width="85" height="22" rx="4" fill="#4c0519"/>
    <text x="392" y="29" font-family="sans-serif" font-size="11" font-weight="700" fill="#f43f5e" text-anchor="middle">REFUTING</text>

    <!-- Findings -->
    <text x="480" y="30" font-family="sans-serif" font-size="11" fill="#cbd5e1">Viral clip originates from 2022 DCS flight simulator gameplay.</text>
  </g>

  <!-- Row 2: Bellingcat -->
  <g transform="translate(50, 205)">
    <rect x="0" y="0" width="740" height="50" rx="6" fill="#0f172a" stroke="#1e293b"/>
    <text x="20" y="25" font-family="sans-serif" font-size="12" font-weight="700" fill="#f8fafc">Bellingcat OSINT</text>
    <text x="20" y="40" font-family="sans-serif" font-size="10" fill="#64748b">bellingcat.com/news</text>

    <!-- Trust Badge -->
    <rect x="220" y="14" width="75" height="22" rx="4" fill="#064e3b"/>
    <text x="257" y="29" font-family="sans-serif" font-size="11" font-weight="700" fill="#34d399" text-anchor="middle">94% HIGH</text>

    <!-- Stance Badge -->
    <rect x="350" y="14" width="85" height="22" rx="4" fill="#4c0519"/>
    <text x="392" y="29" font-family="sans-serif" font-size="11" font-weight="700" fill="#f43f5e" text-anchor="middle">REFUTING</text>

    <!-- Findings -->
    <text x="480" y="30" font-family="sans-serif" font-size="11" fill="#cbd5e1">Topography does not match claimed coordinates; visual artifacts.</text>
  </g>

  <!-- Row 3: Associated Press -->
  <g transform="translate(50, 265)">
    <rect x="0" y="0" width="740" height="50" rx="6" fill="#0f172a" stroke="#1e293b"/>
    <text x="20" y="25" font-family="sans-serif" font-size="12" font-weight="700" fill="#f8fafc">Associated Press</text>
    <text x="20" y="40" font-family="sans-serif" font-size="10" fill="#64748b">apnews.com/hub/ap-fact-check</text>

    <!-- Trust Badge -->
    <rect x="220" y="14" width="75" height="22" rx="4" fill="#064e3b"/>
    <text x="257" y="29" font-family="sans-serif" font-size="11" font-weight="700" fill="#34d399" text-anchor="middle">95% HIGH</text>

    <!-- Stance Badge -->
    <rect x="350" y="14" width="85" height="22" rx="4" fill="#451a03"/>
    <text x="392" y="29" font-family="sans-serif" font-size="10" font-weight="700" fill="#f59e0b" text-anchor="middle">CONTEXT</text>

    <!-- Findings -->
    <text x="480" y="30" font-family="sans-serif" font-size="11" fill="#cbd5e1">Official military report describes separate real strike 400km away.</text>
  </g>

  <!-- Row 4: UN Security Council Observer -->
  <g transform="translate(50, 325)">
    <rect x="0" y="0" width="740" height="50" rx="6" fill="#0f172a" stroke="#1e293b"/>
    <text x="20" y="25" font-family="sans-serif" font-size="12" font-weight="700" fill="#f8fafc">UN Disarmament Registry</text>
    <text x="20" y="40" font-family="sans-serif" font-size="10" fill="#64748b">un.org/disarmament</text>

    <!-- Trust Badge -->
    <rect x="220" y="14" width="75" height="22" rx="4" fill="#064e3b"/>
    <text x="257" y="29" font-family="sans-serif" font-size="11" font-weight="700" fill="#34d399" text-anchor="middle">98% HIGH</text>

    <!-- Stance Badge -->
    <rect x="350" y="14" width="85" height="22" rx="4" fill="#4c0519"/>
    <text x="392" y="29" font-family="sans-serif" font-size="11" font-weight="700" fill="#f43f5e" text-anchor="middle">REFUTING</text>

    <!-- Findings -->
    <text x="480" y="30" font-family="sans-serif" font-size="11" fill="#cbd5e1">No deployment sorties registered for aircraft type on specified date.</text>
  </g>
</svg>`;

const assets = [
  { name: "hero-banner", svg: heroSvg },
  { name: "omni-bar", svg: omniBarSvg },
  { name: "node-graph", svg: nodeGraphSvg },
  { name: "media-visualizer", svg: visualizerSvg },
  { name: "stance-matrix", svg: stanceMatrixSvg },
];

async function generateAssets() {
  console.log("Generating visual assets in .github/assets/ ...");
  for (const item of assets) {
    const svgPath = path.join(outputDir, `${item.name}.svg`);
    const pngPath = path.join(outputDir, `${item.name}.png`);

    // Write SVG
    fs.writeFileSync(svgPath, item.svg, "utf8");
    console.log(`Saved SVG: ${svgPath}`);

    // Render to PNG via FFmpeg (librsvg)
    try {
      await execFileAsync("/usr/bin/ffmpeg", [
        "-i", svgPath,
        pngPath,
        "-y"
      ]);
      console.log(`Rendered PNG: ${pngPath}`);
    } catch (err) {
      console.error(`Error rendering ${pngPath}:`, err.message);
    }
  }
  console.log("All assets generated successfully!");
}

generateAssets();
