---
marp: true
paginate: true
size: 16:9
html: true
lang: en
title: Todoke — A disaster aid pass that works offline (4-minute pitch)
transition: fade 0.4s
style: |
  /* @theme excel
     Excel Theme for Marp — Clean, professional presentation design
     Supports Japanese and English content
  */

  /* =========================================
     Base
     ========================================= */
  section {
    --accent:      #3b82f6;
    --accent-warm: #f59e0b;
    --dark:        #0f172a;
    --dark-2:      #1e293b;
    --muted:       #64748b;
    --border:      #e2e8f0;
    --bg-subtle:   #f8fafc;

    width: 1280px;
    height: 720px;
    box-sizing: border-box;
    font-family: 'Hiragino Sans', 'BIZ UDGothic', 'Yu Gothic Medium',
                 'Noto Sans JP', 'Segoe UI', -apple-system, sans-serif;
    background: #ffffff;
    color: #1e293b;
    padding: 48px 72px 58px;
    font-size: 24px;
    line-height: 1.65;
    display: flex;
    flex-direction: column;
    position: relative;
  }

  /* Gradient top bar on all slides */
  section::before {
    content: '';
    position: absolute;
    top: 0; left: 0; right: 0;
    height: 4px;
    background: linear-gradient(90deg, var(--accent), var(--accent-warm));
  }

  /* Page number */
  section::after {
    font-size: 0.5em;
    color: var(--muted);
    bottom: 20px;
    right: 40px;
    letter-spacing: 0.04em;
  }

  /* =========================================
     Typography
     ========================================= */
  h1 {
    font-size: 2.0em;
    font-weight: 800;
    color: #0f172a;
    margin: 0 0 14px;
    line-height: 1.2;
    letter-spacing: -0.02em;
  }

  h2 {
    font-size: 1.45em;
    font-weight: 700;
    color: #0f172a;
    margin: 0 0 18px;
    padding-bottom: 10px;
    border-bottom: 3px solid var(--accent);
    line-height: 1.3;
  }

  h3 {
    font-size: 1.05em;
    font-weight: 600;
    color: var(--accent);
    margin: 14px 0 8px;
  }

  p { margin: 8px 0; }

  /* Lists */
  ul, ol { margin: 8px 0; padding-left: 1.4em; }
  li { margin: 5px 0; }
  ul > li::marker { color: var(--accent); font-size: 1.1em; }
  ol > li::marker { color: var(--accent); font-weight: 700; }

  /* Emphasis — use to draw attention to key terms */
  strong { color: var(--accent); font-weight: 700; }
  em     { color: var(--accent-warm); font-style: normal; font-weight: 600; }

  /* =========================================
     Code
     ========================================= */
  code {
    font-family: 'JetBrains Mono', 'Fira Code', 'Source Code Pro', monospace;
    background: var(--bg-subtle);
    border: 1px solid var(--border);
    border-radius: 4px;
    padding: 1px 6px;
    font-size: 0.82em;
    color: #be123c;
  }

  pre {
    background: #0f172a;
    border-radius: 10px;
    padding: 18px 22px;
    margin: 10px 0;
    flex-shrink: 0;
  }

  pre code {
    background: none;
    border: none;
    color: #e2e8f0;
    padding: 0;
    font-size: 0.75em;
    line-height: 1.6;
  }

  /* =========================================
     Table
     ========================================= */
  table {
    border-collapse: collapse;
    width: 100%;
    margin: 10px 0;
    font-size: 0.88em;
  }

  th {
    background: var(--accent);
    color: white;
    padding: 8px 14px;
    text-align: left;
    font-weight: 600;
  }

  td {
    padding: 7px 14px;
    border-bottom: 1px solid var(--border);
  }

  tr:nth-child(even) td { background: var(--bg-subtle); }

  /* =========================================
     Blockquote
     ========================================= */
  blockquote {
    border-left: 4px solid var(--accent);
    background: var(--bg-subtle);
    margin: 10px 0;
    padding: 10px 18px;
    border-radius: 0 6px 6px 0;
    color: var(--muted);
    font-size: 0.95em;
  }

  hr {
    border: none;
    border-top: 2px solid var(--border);
    margin: 16px 0;
  }

  /* =========================================
     Slide Class Variants
     ========================================= */

  /* --- title: Cover slide --- */
  section.title {
    background: linear-gradient(145deg, #0f172a 0%, #1e3a5f 55%, #0f2944 100%);
    color: white;
    justify-content: flex-end;
    padding-bottom: 64px;
  }

  section.title::before { height: 6px; }

  section.title h1 {
    color: white;
    font-size: 2.4em;
    letter-spacing: -0.03em;
    max-width: 86%;
    border-bottom: none;
    margin-bottom: 0;
  }

  section.title h2 {
    color: rgba(255,255,255,0.65);
    font-size: 1.0em;
    font-weight: 400;
    border-bottom: none;
    margin-top: 12px;
  }

  section.title p {
    color: rgba(255,255,255,0.5);
    font-size: 0.8em;
    margin-top: 28px;
  }

  /* --- section: Chapter break slide --- */
  section.section {
    background: var(--accent);
    color: white;
    justify-content: center;
  }

  section.section::before {
    background: rgba(255,255,255,0.25);
  }

  section.section h2 {
    color: white;
    font-size: 2.0em;
    border-bottom: 2px solid rgba(255,255,255,0.4);
    padding-bottom: 12px;
  }

  section.section p {
    color: rgba(255,255,255,0.8);
    font-size: 0.9em;
  }

  /* --- lead: Centered key message --- */
  section.lead {
    justify-content: center;
    align-items: center;
    text-align: center;
  }

  section.lead h1 {
    font-size: 2.5em;
    border-bottom: none;
  }

  section.lead h2 {
    border-bottom: none;
    color: var(--muted);
    font-weight: 400;
  }

  /* --- dark: Dark background slide --- */
  section.dark {
    background: #0f172a;
    color: #e2e8f0;
  }

  section.dark h1 { color: white; }

  section.dark h2 {
    color: white;
    border-color: var(--accent);
  }

  section.dark code {
    background: #1e293b;
    border-color: #334155;
    color: #94a3b8;
  }

  section.dark td { border-color: #334155; }
  section.dark tr:nth-child(even) td { background: #1e293b; }
  section.dark blockquote { background: #1e293b; }

  /* --- ending: Thank you / closing slide --- */
  section.ending {
    background: linear-gradient(145deg, #0f172a 0%, #1e3a5f 100%);
    color: white;
    justify-content: center;
    align-items: center;
    text-align: center;
  }

  section.ending::before { height: 6px; }

  section.ending h1 {
    color: white;
    font-size: 2.8em;
    border-bottom: none;
    margin-bottom: 12px;
  }

  section.ending h2 {
    color: rgba(255,255,255,0.65);
    border-bottom: none;
    font-weight: 400;
    font-size: 1.0em;
  }

  section.ending p {
    color: rgba(255,255,255,0.5);
    font-size: 0.82em;
    margin-top: 20px;
  }

  /* =========================================
     Layout Components
     (use inside HTML <div> elements)
     ========================================= */

  /* Two-column grid */
  .columns {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 36px;
    align-items: start;
  }

  .columns.col-3    { grid-template-columns: 1fr 1fr 1fr; gap: 24px; }
  .columns.col-6-4  { grid-template-columns: 3fr 2fr; }
  .columns.col-4-6  { grid-template-columns: 2fr 3fr; }
  .columns.middle   { align-items: center; }

  /* Card */
  .card {
    background: var(--bg-subtle);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 14px 18px;
    margin: 6px 0;
  }

  .card.accent  { border-left: 4px solid var(--accent);      background: rgba(59,130,246,0.04); }
  .card.warn    { border-left: 4px solid var(--accent-warm); background: rgba(245,158,11,0.04); }
  .card.success { border-left: 4px solid #22c55e;            background: rgba(34,197,94,0.04); }
  .card.danger  { border-left: 4px solid #ef4444;            background: rgba(239,68,68,0.04); }

  /* Highlight box — key messages */
  .highlight {
    background: linear-gradient(135deg, rgba(59,130,246,0.08), rgba(245,158,11,0.08));
    border: 1px solid rgba(59,130,246,0.2);
    border-radius: 10px;
    padding: 14px 22px;
    font-size: 1.05em;
    font-weight: 600;
    text-align: center;
    margin: 10px 0;
  }

  /* Big number / metric */
  .number {
    font-size: 2.8em;
    font-weight: 800;
    color: var(--accent);
    line-height: 1.0;
    display: block;
    letter-spacing: -0.03em;
  }

  .number.warm { color: var(--accent-warm); }

  /* Tag / badge */
  .tag {
    display: inline-block;
    background: var(--accent);
    color: white;
    font-size: 0.6em;
    font-weight: 600;
    padding: 3px 10px;
    border-radius: 999px;
    vertical-align: middle;
    letter-spacing: 0.03em;
    margin: 0 3px;
  }

  .tag.warm    { background: var(--accent-warm); }
  .tag.success { background: #22c55e; }
  .tag.danger  { background: #ef4444; }
  .tag.outline { background: none; border: 1.5px solid var(--accent); color: var(--accent); }

  /* Icon row — emoji + label */
  .icons {
    display: flex;
    gap: 20px;
    justify-content: center;
    align-items: flex-start;
    margin: 16px 0;
  }

  .icon-item { text-align: center; flex: 1; }
  .icon-item .icon  { font-size: 2.2em; display: block; margin-bottom: 6px; }
  .icon-item .label { font-size: 0.75em; font-weight: 600; color: var(--muted); }

  /* Progress bar */
  .progress {
    height: 8px;
    background: var(--border);
    border-radius: 4px;
    overflow: hidden;
    margin: 6px 0 12px;
  }

  .progress-bar {
    height: 100%;
    background: linear-gradient(90deg, var(--accent), var(--accent-warm));
    border-radius: 4px;
  }

  /* Step list — numbered steps with visual treatment */
  .steps { counter-reset: step; }
  .step {
    display: flex;
    align-items: flex-start;
    gap: 16px;
    margin: 10px 0;
  }
  .step::before {
    counter-increment: step;
    content: counter(step);
    background: var(--accent);
    color: white;
    font-weight: 700;
    font-size: 0.85em;
    width: 28px;
    height: 28px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    margin-top: 2px;
  }

  /* =========================================
     Todoke overrides (green / cream / ochre)
     ========================================= */
  section {
    --accent: #2f7a55;
    --accent-warm: #b9832a;
    --dark: #15302a;
    --muted: #5f6f68;
    --border: #dcd9cb;
    --bg-subtle: #efede3;
    --g: #1f4a3a;
    --g2: #2f7a55;
    --mint: #e4f0e7;
    --sand: #f4ebd7;
    --ken: #34418c;
    --ngo: #c08a2e;
    --ink: #1d2b26;
    background: #f6f4ec;
    color: var(--ink);
    padding: 44px 64px 46px;
    justify-content: flex-start;
  }
  section::before {
    height: 6px;
    background: linear-gradient(90deg, var(--g2), var(--ngo));
  }
  section h2 {
    border: none;
    padding: 0;
    margin: 0 0 4px;
    font-size: 1.7em;
    font-weight: 800;
    color: var(--dark);
    letter-spacing: -0.01em;
  }
  section h3 {
    color: var(--dark);
    margin: 0;
  }
  section strong,
  section b {
    color: var(--g2);
    font-weight: 800;
  }
  section .sub {
    color: var(--muted);
    font-size: 0.8em;
    margin: 0 0 18px;
  }
  section code {
    color: var(--g);
    background: var(--mint);
    border-color: #cfe3d6;
  }
  section img {
    background: transparent;
  }

  section.night {
    background: radial-gradient(1100px 680px at 72% 46%, #2e5c4a 0%, #19372d 55%, #10251f 100%);
    color: #f3f1e6;
  }
  section.night::after {
    color: #93ad9f;
  }
  section.night h1,
  section.night h2 {
    color: #f6f3e6;
  }
  section.night b,
  section.night strong {
    color: #f0c46a;
  }

  /* ---------- Animation utilities ----------
     Marp bespoke replays CSS animations each time a slide becomes active.
     Base styles are the FINAL state, so PDF export (no animation) shows everything. */
  .fx {
    animation: fx-up 0.7s cubic-bezier(0.2, 0.7, 0.2, 1) both;
    animation-delay: var(--d, 0s);
  }
  .pop {
    animation: fx-pop 0.55s cubic-bezier(0.3, 1.5, 0.5, 1) both;
    animation-delay: var(--d, 0s);
  }
  .fade {
    animation: fx-fade 0.8s ease both;
    animation-delay: var(--d, 0s);
  }
  .grow-x {
    transform-origin: left center;
    animation: fx-growx 0.7s ease both;
    animation-delay: var(--d, 0s);
  }
  .float {
    animation: fx-float 3.2s ease-in-out infinite;
    animation-delay: var(--d, 0s);
  }
  .shake {
    animation: fx-shake 0.9s ease both;
    animation-delay: var(--d, 0.2s);
  }
  @keyframes fx-up {
    from {
      opacity: 0;
      transform: translateY(26px);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }
  @keyframes fx-pop {
    from {
      opacity: 0;
      transform: scale(0.6);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }
  @keyframes fx-fade {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }
  @keyframes fx-growx {
    from {
      transform: scaleX(0);
    }
    to {
      transform: scaleX(1);
    }
  }
  @keyframes fx-float {
    0%,
    100% {
      transform: translateY(0) rotate(-4deg);
    }
    50% {
      transform: translateY(-14px) rotate(3deg);
    }
  }
  @keyframes fx-shake {
    0%,
    100% {
      transform: none;
    }
    10% {
      transform: translate(-9px, 3px) rotate(-1deg);
    }
    25% {
      transform: translate(8px, -3px) rotate(1deg);
    }
    40% {
      transform: translate(-7px, 2px);
    }
    55% {
      transform: translate(6px, -2px);
    }
    70% {
      transform: translate(-4px, 1px);
    }
    85% {
      transform: translate(2px, 0);
    }
  }
  @media print {
    section *,
    section *::before,
    section *::after {
      animation: none !important;
    }
  }

  /* ---------- 1. Cover ---------- */
  .cover {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 100%;
  }
  .cover .kana {
    color: #a9d3bb;
    font-size: 1.05em;
    margin: 0;
    letter-spacing: 0.1em;
  }
  .cover h1 {
    font-size: 5.2em;
    line-height: 1;
    margin: 6px 0 26px;
    color: #f6f3e6;
    letter-spacing: -0.04em;
    font-family: "Helvetica Neue", "Hiragino Sans", sans-serif;
  }
  .cover .lead {
    font-size: 1.35em;
    line-height: 1.55;
    margin: 0 0 40px;
    font-weight: 700;
  }
  .cover .lead span {
    color: #f0c46a;
  }
  .cover .event {
    color: #a8c0b4;
    font-size: 0.72em;
    margin: 0;
  }
  .cover-art {
    position: relative;
    width: 380px;
    height: 380px;
    border-radius: 50%;
    background: #efeadb;
    flex: none;
    margin-right: 20px;
  }
  .cover-art .grandma {
    position: absolute;
    left: 92px;
    top: 62px;
    width: 180px;
  }
  .cover-art .water {
    position: absolute;
    right: -20px;
    bottom: -10px;
    width: 92px;
  }

  /* ---------- 2. Hook ---------- */
  .hook {
    display: grid;
    grid-template-columns: 1fr 520px;
    align-items: center;
    gap: 20px;
    height: 100%;
  }
  .hook .kicker {
    color: #a9d3bb;
    font-size: 0.95em;
    margin: 0 0 8px;
  }
  .hook h1 {
    font-size: 3.1em;
    line-height: 1.2;
    margin: 0;
    color: #f6f3e6;
  }
  .hook h1.ochre {
    color: #f0c46a;
  }
  .hook ul {
    list-style: none;
    padding: 0;
    margin: 30px 0 0;
    font-size: 0.92em;
  }
  .hook li {
    margin: 8px 0;
    padding-left: 1.1em;
    position: relative;
    color: #dfe7e1;
  }
  .hook li::before {
    content: "";
    position: absolute;
    left: 0;
    top: 0.62em;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: #f0c46a;
  }
  .scene {
    position: relative;
    height: 380px;
    background: #f4efe0;
    border-radius: 28px;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    padding: 0 26px 26px;
  }
  .scene .p-left {
    width: 150px;
  }
  .scene .p-right {
    width: 220px;
  }
  .scene-mid {
    position: relative;
    width: 110px;
    display: flex;
    flex-direction: column;
    align-items: center;
    margin-bottom: 30px;
  }
  .scene-mid .w {
    width: 54px;
  }
  .scene .cross {
    position: absolute;
    top: 72px;
    font-size: 76px;
    font-weight: 900;
    color: #d2452f;
    line-height: 1;
  }
  .signal {
    position: absolute;
    top: 22px;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    align-items: flex-end;
    gap: 5px;
    height: 40px;
  }
  .signal i {
    display: block;
    width: 10px;
    background: var(--ink);
    border-radius: 2px;
    opacity: 0.18;
    animation: bar-out 0.35s ease both;
  }
  .signal i:nth-child(1) {
    height: 10px;
    animation-delay: 1.15s;
  }
  .signal i:nth-child(2) {
    height: 18px;
    animation-delay: 0.95s;
  }
  .signal i:nth-child(3) {
    height: 27px;
    animation-delay: 0.75s;
  }
  .signal i:nth-child(4) {
    height: 36px;
    animation-delay: 0.55s;
  }
  .signal span {
    margin-left: 8px;
    font-weight: 900;
    color: #d2452f;
    font-size: 26px;
    line-height: 1;
    animation: fx-pop 0.5s cubic-bezier(0.3, 1.5, 0.5, 1) both;
    animation-delay: 1.3s;
  }
  @keyframes bar-out {
    from {
      opacity: 1;
    }
    to {
      opacity: 0.18;
    }
  }

  /* ---------- 3. Pains ---------- */
  .pains {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 18px;
    margin-top: 8px;
  }
  .pains article {
    background: #fff;
    border: 1px solid var(--border);
    border-radius: 20px;
    padding: 22px 20px 18px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    height: 380px;
    box-sizing: border-box;
  }
  .pains .ic {
    height: 92px;
    display: flex;
    align-items: flex-end;
    margin-bottom: 14px;
  }
  .pains .ic img {
    max-height: 92px;
    max-width: 110px;
  }
  .pains .no {
    font-size: 0.6em;
    color: var(--muted);
    font-weight: 700;
    letter-spacing: 0.1em;
  }
  .pains h3 {
    font-size: 1.6em;
    margin: 2px 0 8px;
  }
  .pains p {
    font-size: 0.76em;
    line-height: 1.6;
    margin: 0;
    color: #3b4a44;
    flex: 1;
  }
  .pains .tag2 {
    font-size: 0.6em;
    font-weight: 700;
    color: var(--g2);
    background: var(--mint);
    border-radius: 999px;
    padding: 3px 12px;
  }
  .bottom-line {
    margin-top: 18px;
    text-align: center;
    font-size: 1.05em;
    font-weight: 800;
    color: #fff;
    background: var(--g);
    border-radius: 14px;
    padding: 12px;
  }
  .bottom-line span {
    color: #f0c46a;
  }

  /* ---------- 4. Solution ---------- */
  .sol {
    display: flex;
    align-items: stretch;
    gap: 0;
    margin-top: 6px;
  }
  .sol .phase {
    flex: 1;
    background: #fff;
    border: 1px solid var(--border);
    border-radius: 18px;
    padding: 14px 20px;
  }
  .sol .phase.hot {
    background: var(--sand);
    border-color: #e7d3a8;
  }
  .sol .when {
    display: inline-block;
    font-size: 0.6em;
    font-weight: 800;
    color: #fff;
    background: var(--g2);
    padding: 2px 12px;
    border-radius: 999px;
  }
  .sol .hot .when {
    background: var(--ngo);
  }
  .sol h3 {
    font-size: 1.15em;
    margin: 6px 0 2px;
  }
  .sol p {
    font-size: 0.7em;
    margin: 0;
    line-height: 1.55;
    color: #3b4a44;
  }
  .sol .arrow {
    width: 44px;
    align-self: center;
    height: 4px;
    background: var(--g2);
    position: relative;
    margin: 0 6px;
  }
  .sol .arrow::after {
    content: "";
    position: absolute;
    right: -2px;
    top: -7px;
    border: 9px solid transparent;
    border-left: 12px solid var(--g2);
    border-right: 0;
  }
  .sol-scene {
    position: relative;
    margin-top: 18px;
    height: 300px;
    background: linear-gradient(180deg, #f1ecdc, #ece5d0);
    border-radius: 22px;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    padding: 0 60px 18px;
  }
  .sol-scene .p-left {
    width: 150px;
  }
  .sol-scene .p-right {
    width: 230px;
  }
  .sol-scene .handover {
    position: absolute;
    left: 50%;
    bottom: 40px;
    transform: translateX(-50%);
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .sol-scene .handover img {
    width: 52px;
    animation: hand 1.1s cubic-bezier(0.3, 0.8, 0.3, 1) both;
    animation-delay: 2.6s;
  }
  .sol-scene .handover span {
    font-weight: 800;
    color: var(--g);
    font-size: 0.8em;
    margin-top: 4px;
  }
  @keyframes hand {
    from {
      opacity: 0;
      transform: translateX(170px);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }
  .pass {
    position: absolute;
    left: 230px;
    top: 26px;
    width: 270px;
    background: #fff;
    border-radius: 16px;
    box-shadow: 0 10px 28px rgba(20, 40, 30, 0.16);
    padding: 12px 16px;
    border-top: 7px solid var(--g2);
  }
  .pass .ttl {
    font-size: 0.58em;
    font-weight: 800;
    color: var(--muted);
    letter-spacing: 0.05em;
  }
  .pass .amt {
    font-size: 1.6em;
    font-weight: 900;
    line-height: 1.1;
    color: var(--dark);
  }
  .pass .amt small {
    font-size: 0.45em;
    margin-left: 4px;
  }
  .pass .split {
    font-size: 0.55em;
    color: var(--muted);
  }
  .pass .split i {
    display: inline-block;
    width: 10px;
    height: 10px;
    margin: 0 4px 0 0;
    vertical-align: -1px;
  }
  .pass .qr {
    position: absolute;
    right: 14px;
    top: 16px;
    width: 58px;
    height: 58px;
    background: repeating-conic-gradient(#1d2b26 0 25%, #fff 0 50%) 0 0 / 14.5px 14.5px;
    border: 3px solid #1d2b26;
  }
  .offline-badge {
    position: absolute;
    right: 270px;
    top: 30px;
    background: #d2452f;
    color: #fff;
    font-weight: 900;
    font-size: 0.7em;
    padding: 6px 14px;
    border-radius: 999px;
  }
  .offline-badge::before {
    content: "";
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: #fff;
    margin-right: 8px;
    vertical-align: 1px;
  }

  /* ---------- 5. Layers ---------- */
  .layers {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 16px;
    margin-top: 6px;
  }
  .layers article {
    background: #fff;
    border: 1px solid var(--border);
    border-radius: 18px;
    padding: 18px 18px 16px;
    display: flex;
    flex-direction: column;
    height: 400px;
    box-sizing: border-box;
    position: relative;
  }
  .layers .ln {
    font-size: 0.6em;
    font-weight: 800;
    color: #fff;
    background: var(--g);
    border-radius: 8px;
    padding: 2px 10px;
    align-self: flex-start;
  }
  .layers .fix {
    font-size: 0.6em;
    font-weight: 700;
    color: var(--ngo);
    margin-top: 10px;
  }
  .layers h3 {
    font-size: 1.12em;
    margin: 2px 0 10px;
    line-height: 1.35;
  }
  .layers p {
    font-size: 0.7em;
    line-height: 1.6;
    margin: 0;
    color: #3b4a44;
    flex: 1;
  }
  .layers .ic {
    height: 70px;
    margin-bottom: 8px;
  }
  .layers .ic img {
    height: 70px;
  }
  .layers code {
    font-size: 0.58em;
    align-self: flex-start;
  }
  .xrpl-base {
    margin-top: 14px;
    background: var(--g);
    color: #fff;
    border-radius: 14px;
    text-align: center;
    font-weight: 800;
    padding: 10px;
    font-size: 0.95em;
    letter-spacing: 0.02em;
  }

  /* ---------- 6. AI / ZKP ---------- */
  .pipe {
    display: flex;
    align-items: stretch;
    gap: 0;
    margin-top: 4px;
  }
  .pipe .st {
    flex: 1;
    background: #fff;
    border: 1px solid var(--border);
    border-radius: 14px;
    padding: 16px 14px;
    font-size: 0.74em;
    line-height: 1.45;
    position: relative;
  }
  .pipe .st b {
    display: block;
    font-size: 1.12em;
    color: var(--dark);
    margin-bottom: 2px;
  }
  .pipe .st.key {
    background: var(--sand);
    border-color: #e7d3a8;
  }
  .pipe .st.chain {
    background: var(--g);
    color: #e9f1ec;
    border-color: var(--g);
  }
  .pipe .st.chain b {
    color: #fff;
  }
  .pipe .ar {
    width: 26px;
    align-self: center;
    text-align: center;
    color: var(--g2);
    font-weight: 900;
    font-size: 1.1em;
  }
  .stamp {
    position: absolute;
    right: -10px;
    top: -16px;
    background: #d2452f;
    color: #fff;
    font-size: 0.78em;
    font-weight: 900;
    border-radius: 999px;
    padding: 2px 10px;
    rotate: 8deg;
  }
  .zk {
    display: grid;
    grid-template-columns: 170px 1fr;
    gap: 26px;
    align-items: center;
    margin-top: 34px;
    background: var(--mint);
    border-radius: 20px;
    padding: 20px 30px;
  }
  .zk img {
    width: 140px;
  }
  .zk h3 {
    font-size: 1.3em;
    margin-bottom: 8px;
  }
  .zk ul {
    margin: 0;
    padding-left: 1.1em;
    font-size: 0.86em;
  }
  .zk li {
    margin: 5px 0;
  }
  .mini-label {
    font-size: 0.62em;
    font-weight: 800;
    color: var(--muted);
    letter-spacing: 0.08em;
    margin: 0 0 6px;
  }

  /* ---------- 7. Ledger grid ---------- */
  .ledger {
    background: #fff;
    border: 1px solid var(--border);
    border-radius: 20px;
    padding: 28px 30px;
    margin-top: 10px;
  }
  .ledger .row {
    display: flex;
    align-items: center;
    gap: 18px;
    margin: 14px 0;
  }
  .ledger .who {
    width: 150px;
    font-weight: 800;
    font-size: 0.9em;
  }
  .ledger .who small {
    display: block;
    font-size: 0.62em;
    color: var(--muted);
    font-weight: 600;
  }
  .cells {
    display: flex;
    gap: 10px;
  }
  .c {
    position: relative;
    width: 74px;
    height: 74px;
    border-radius: 10px;
    display: inline-block;
    animation: fx-pop 0.45s cubic-bezier(0.3, 1.5, 0.5, 1) both;
    animation-delay: var(--d, 0s);
  }
  .c.ken {
    background: var(--ken);
  }
  .c.ngo {
    background: var(--ngo);
    border-radius: 50%;
  }
  .c > b {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 900;
    font-size: 30px;
    animation: fx-flip 0.5s ease both;
    animation-delay: var(--r, 5.6s);
  }
  .c.paid > b::before { content: "✓"; }
  .c.ret > b::before { content: "↩"; }
  .c.paid > b {
    background: #2f9a62;
    color: #fff;
    --r: 3.2s;
  }
  .c.ret > b {
    background: #e7e3d4;
    color: #6b6656;
    border: 3px dashed currentColor;
    box-sizing: border-box;
  }
  .c.ken.ret > b {
    color: var(--ken);
  }
  .c.ngo.ret > b {
    color: var(--ngo);
  }
  @keyframes fx-flip {
    from {
      opacity: 0;
      transform: rotateY(90deg);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }
  .legend {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 16px;
    margin-top: 26px;
  }
  .legend > div {
    background: #fff;
    border: 1px solid var(--border);
    border-radius: 16px;
    padding: 12px 18px;
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .legend .c {
    width: 40px;
    height: 40px;
    flex: none;
    animation: none;
  }
  .legend .c > b {
    animation: none;
    font-size: 20px;
  }
  .legend .num {
    font-size: 1.7em;
    font-weight: 900;
    line-height: 1;
    color: var(--dark);
  }
  .legend .lbl {
    font-size: 0.7em;
    line-height: 1.35;
  }
  .legend code {
    font-size: 0.78em;
  }

  /* ---------- 8. Key sentence ---------- */
  .key-q {
    color: #a9d3bb;
    font-size: 0.85em;
    margin: 30px 0 10px;
  }
  .key-a {
    font-size: 2.75em;
    line-height: 1.3;
    margin: 0;
    color: #f6f3e6;
  }
  .key-a span {
    color: #f0c46a;
  }
  .tl {
    position: relative;
    margin: 50px 20px 0;
    height: 120px;
  }
  .tl .bar {
    position: absolute;
    left: 0;
    right: 0;
    top: 30px;
    height: 8px;
    background: #3e6a58;
    border-radius: 4px;
  }
  .tl .prog {
    position: absolute;
    left: 0;
    right: 0;
    top: 30px;
    height: 8px;
    background: linear-gradient(90deg, #8fd3ad, #f0c46a);
    border-radius: 4px;
    transform-origin: left;
    animation: fx-growx 3s linear both;
    animation-delay: 1s;
  }
  .tl .pt {
    position: absolute;
    top: 18px;
    translate: -50% 0;
    text-align: center;
    width: 220px;
    animation: fx-pop 0.5s cubic-bezier(0.3, 1.5, 0.5, 1) both;
    animation-delay: var(--d, 0s);
  }
  .tl .pt i {
    display: block;
    width: 32px;
    height: 32px;
    margin: 0 auto 8px;
    border-radius: 50%;
    background: #f6f3e6;
    border: 6px solid #8fd3ad;
    box-sizing: border-box;
  }
  .tl .pt.last i {
    border-color: #f0c46a;
    background: #f0c46a;
  }
  .tl .pt b {
    display: block;
    font-size: 0.78em;
    color: #f6f3e6;
  }
  .tl .pt code {
    font-size: 0.55em;
    background: rgba(255, 255, 255, 0.1);
    color: #cfe7d8;
    border: none;
  }
  .vs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 20px;
    margin-top: 18px;
  }
  .vs > div {
    border-radius: 16px;
    padding: 14px 22px;
    font-size: 0.82em;
  }
  .vs .db {
    background: rgba(255, 255, 255, 0.07);
    color: #c9d6cf;
  }
  .vs .xr {
    background: #f6f3e6;
    color: var(--ink);
  }
  .vs .xr b {
    color: var(--g2);
  }
  .vs small {
    display: block;
    font-size: 0.72em;
    font-weight: 800;
    letter-spacing: 0.06em;
    opacity: 0.75;
  }

  /* ---------- 9. Architecture ---------- */
  .arch {
    display: block;
    width: 100%;
    max-height: 500px;
    object-fit: contain;
    margin-top: 4px;
    border-radius: 12px;
  }

  /* ---------- 10. Proof ---------- */
  .stats {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 20px;
    margin-top: 14px;
  }
  .stat {
    background: #fff;
    border: 1px solid var(--border);
    border-radius: 20px;
    padding: 24px 26px;
  }
  .stat.hot {
    background: var(--g);
    color: #e9f1ec;
    border-color: var(--g);
  }
  .stat .n {
    font-size: 3.4em;
    font-weight: 900;
    line-height: 1;
    color: var(--dark);
    letter-spacing: -0.03em;
  }
  .stat.hot .n {
    color: #f0c46a;
  }
  .stat .n small {
    font-size: 0.38em;
    margin-left: 4px;
    letter-spacing: 0;
  }
  .stat h3 {
    font-size: 0.95em;
    margin: 14px 0 4px;
  }
  .stat.hot h3 {
    color: #fff;
  }
  .stat p {
    font-size: 0.7em;
    margin: 0;
    line-height: 1.55;
    color: inherit;
    opacity: 0.85;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 26px;
  }
  .chips span {
    background: var(--mint);
    color: var(--g);
    font-weight: 700;
    font-size: 0.72em;
    border-radius: 999px;
    padding: 6px 16px;
    animation: fx-pop 0.45s cubic-bezier(0.3, 1.5, 0.5, 1) both;
    animation-delay: var(--d, 0s);
  }
  .chips span.strong {
    background: var(--g2);
    color: #fff;
  }

  /* ---------- 11. Ending ---------- */
  .end {
    display: grid;
    grid-template-columns: 1fr 400px;
    align-items: center;
    height: 100%;
  }
  .end h1 {
    font-size: 2.3em;
    line-height: 1.3;
    margin: 0 0 30px;
    color: #f6f3e6;
  }
  .end h1 span {
    color: #f0c46a;
  }
  .end .links {
    font-size: 0.85em;
    line-height: 2;
    color: #dfe7e1;
  }
  .end .links b {
    display: inline-block;
    width: 120px;
    color: #a9d3bb;
    font-weight: 700;
  }
  .end-art {
    position: relative;
    height: 380px;
  }
  .end-art .grandma {
    position: absolute;
    left: 0;
    bottom: 0;
    width: 160px;
  }
  .end-art .clerk {
    position: absolute;
    right: 0;
    bottom: 0;
    width: 210px;
  }
  .end-art .water {
    position: absolute;
    left: 150px;
    bottom: 120px;
    width: 50px;
  }
  /* CSS clock for the "遅い" card */
  .clock { position: relative; width: 84px; height: 84px; border-radius: 50%; background: #fff; border: 7px solid var(--ink); box-sizing: border-box; }
  .clock i { position: absolute; left: 50%; bottom: 50%; width: 6px; margin-left: -3px; background: var(--ink); border-radius: 3px; transform-origin: 50% 100%; }
  .clock i:nth-child(1) { height: 22px; transform: rotate(60deg); }
  .clock i:nth-child(2) { height: 30px; background: #d2452f; animation: spin 2.4s linear infinite; }
  @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
---

<!-- _class: night -->
<!-- _paginate: false -->

<div class="cover">
  <div>
    <p class="kana fx">Disaster aid pass</p>
    <h1 class="fx" style="--d:.15s">Todoke</h1>
    <p class="lead fx" style="--d:.45s">No signal? You can still buy water.<br><span>The shop gets paid once you're back online.</span></p>
    <p class="event fx" style="--d:.8s">XRPL Hackathon at Blockchain Kaigi 2026 ・ Track 1 Urban Earthquake</p>
  </div>
  <div class="cover-art pop" style="--d:.3s">
    <img class="grandma" src="img/obaasan-smartphone.png" alt="An elderly woman holding a smartphone">
    <img class="water float" src="img/water.png" alt="Bottled water">
  </div>
</div>

<!--
[0:00–0:10]
This is Todoke. After an earthquake, even with no signal, you can still buy water. The shop is paid later, when the network is back. We built that kind of aid payment on XRPL.

Assets: Irasutoya "Elderly woman using a smartphone" https://www.irasutoya.com/2014/12/blog-post_730.html (checked 2026-11-29)
Assets: Irasutoya "Bottled mineral water" https://www.irasutoya.com/2013/04/blog-post_7904.html (checked 2026-11-29)
-->

---

<!-- _class: night -->

<div class="hook">
  <div>
    <p class="kicker fx">After the earthquake, the shop down the street reopened.</p>
    <h1 class="fx" style="--d:.3s">There is water.</h1>
    <h1 class="ochre fx" style="--d:1.5s">But no way to pay.</h1>
    <ul>
      <li class="fx" style="--d:2.2s"><b>The network is down</b>, so cards and QR payments fail</li>
      <li class="fx" style="--d:2.5s">You have <b>no cash</b> on hand</li>
      <li class="fx" style="--d:2.8s">The <b>aid money</b> won't reach your account for a while</li>
    </ul>
  </div>
  <div class="scene shake">
    <img class="p-left" src="img/obaasan-smartphone.png" alt="A household with a smartphone">
    <div class="scene-mid">
      <img class="w" src="img/water.png" alt="Water at the shop">
      <div class="cross pop" style="--d:1.5s">✕</div>
    </div>
    <img class="p-right" src="img/clerk.png" alt="A cashier">
    <div class="signal"><i></i><i></i><i></i><i></i><span>No signal</span></div>
  </div>
</div>

<!--
[0:10–0:35]
Think of an urban earthquake like the Noto Peninsula one. Shops have reopened and there is water. But the network is down, so cards and QR payments fail, and people have no cash. The aid money won't reach their accounts for a while.
The water is right there, and the checkout stops them. That is what we solve.

Asset: Irasutoya "Cashier putting change on a tray" https://www.irasutoya.com/2020/05/blog-post_78.html (checked 2026-11-29)
-->

---

<h2 class="fx">Aid money gets stuck in four places</h2>
<p class="sub fx" style="--d:.1s">The four problems the hackathon names. All get worse when the disaster area loses signal.</p>

<div class="pains">
  <article class="pop" style="--d:.3s">
    <div class="ic"><div class="clock" aria-hidden="true"><i></i><i></i></div></div>
    <span class="no">01</span><h3>Slow</h3>
    <p>Applications and reviews come first. Help is needed in the first days.</p>
    <span class="tag2">Speed</span>
  </article>
  <article class="pop" style="--d:.7s">
    <div class="ic"><img src="img/tech-eligibility.png" alt=""></div>
    <span class="no">02</span><h3>Leaky</h3>
    <p>You can't tell on the spot who is ineligible or claiming twice.</p>
    <span class="tag2">Accuracy</span>
  </article>
  <article class="pop" style="--d:1.1s">
    <div class="ic"><img src="img/tech-magnifier.png" alt=""></div>
    <span class="no">03</span><h3>Opaque</h3>
    <p>Donors can't trace who received how much.</p>
    <span class="tag2">Donor transparency</span>
  </article>
  <article class="pop" style="--d:1.5s">
    <div class="ic"><img src="img/tech-safe.png" alt=""></div>
    <span class="no">04</span><h3>Idle</h3>
    <p>Unused money stays put and never returns to the donor.</p>
    <span class="tag2">Idle funds</span>
  </article>
</div>

<div class="bottom-line fx" style="--d:2.1s">Todoke solves all four with the <span>XRPL ledger</span></div>

<!--
[0:35–1:00]
The hackathon brief names four problems. Aid arrives too late. It leaks to people who aren't eligible. Donors can't see who got their money. And unused money sits idle.
Todoke solves these four with the XRPL ledger.

Asset: Irasutoya "Pass and fail documents" (pass) https://www.irasutoya.com/2018/08/blog-post_710.html
Asset: Irasutoya "Magnifying glass (stationery)" https://www.irasutoya.com/2013/03/blog-post_385.html
Asset: Irasutoya "Safe" https://www.irasutoya.com/2014/04/blog-post_2393.html (all checked 2026-11-29)
-->

---

<h2 class="fx">Todoke: an aid pass that works offline</h2>

<div class="sol">
  <div class="phase pop" style="--d:.2s"><span class="when">Before</span><h3>Hand out in advance</h3><p>Households register on their phone.<br>Donors <b>lock RLUSD</b> (Escrow)</p></div>
  <div class="arrow grow-x" style="--d:.6s"></div>
  <div class="phase hot pop" style="--d:.9s"><span class="when">Disaster, no signal</span><h3>Redeem at the shop</h3><p>The register checks the pass's<br>signature and expiry <b>with no network</b></p></div>
  <div class="arrow grow-x" style="--d:1.3s"></div>
  <div class="phase pop" style="--d:1.6s"><span class="when">After recovery</span><h3>Settle and return</h3><p>What was spent <b>reaches the shop</b>.<br>The rest goes <b>back to donors</b> after expiry</p></div>
</div>

<div class="sol-scene fade" style="--d:1.9s">
  <img class="p-left" src="img/obaasan-smartphone.png" alt="A household showing the aid pass">
  <div class="pass pop" style="--d:2.1s">
    <div class="ttl">Aid pass</div>
    <div class="amt">15<small>RLUSD</small></div>
    <div class="split"><i style="background:#34418c"></i>Prefecture 10 ・ <i style="background:#c08a2e;border-radius:50%"></i>NGO 5</div>
    <div class="qr"></div>
  </div>
  <div class="offline-badge pop" style="--d:2.3s">Accepted offline</div>
  <div class="handover"><img src="img/water.png" alt="Water"><span>Hand over water</span></div>
  <img class="p-right" src="img/clerk.png" alt="A participating shop's register">
</div>

<!--
[1:00–1:25]
Todoke turns aid money into an "aid pass" and hands it out in peacetime. The donors' RLUSD is locked in XRPL Escrow.
After the quake, the household shows the pass at a shop. The register checks the pass's signature and expiry even without a network, and hands over the water on the spot.
When the network returns, what was spent reaches the shop, and the rest goes back to the donors once the pass expires.
-->

---

<h2 class="fx">Four problems, four XRPL features</h2>
<p class="sub fx" style="--d:.1s">Off-chain decisions are kept to a minimum</p>

<div class="layers">
  <article class="pop" style="--d:.3s">
    <span class="ln">Layer 1 Eligibility</span>
    <span class="fix">→ solves Leaky</span>
    <h3>Verify damage and eligibility first</h3>
    <p>Score damage from public reports and record it in an <b>Oracle</b>. Households prove eligibility, and only that, with a <b>ZKP</b></p>
    <code>OracleSet</code>
  </article>
  <article class="pop" style="--d:.8s">
    <span class="ln">Layer 2 Payout</span>
    <span class="fix">→ solves Slow</span>
    <h3>Spend it at the shop, right away</h3>
    <p>Face value is secured as a <b>Token Escrow</b>, 1 unit = 1 RLUSD. Accept offline, settle after recovery</p>
    <code>EscrowCreate / Finish</code>
  </article>
  <article class="pop" style="--d:1.3s">
    <span class="ln">Layer 3 Donors</span>
    <span class="fix">→ solves Opaque</span>
    <h3>Trace whose money it is, unit by unit</h3>
    <p>The <b>prefecture</b> funds the base 10 and an <b>NGO</b> the extra 5, each in a separate Escrow</p>
    <code>One Escrow per donor</code>
  </article>
  <article class="pop" style="--d:1.8s">
    <span class="ln">Layer 4 Return</span>
    <span class="fix">→ solves Idle</span>
    <h3>When time is up, it always returns</h3>
    <p>Every Escrow has a <b>CancelAfter</b>. After expiry, unused funds go back to the donor's account</p>
    <code>EscrowCancel</code>
  </article>
</div>

<div class="xrpl-base grow-x" style="--d:2.3s">XRPL Testnet ・ RLUSD ・ Token Escrow ・ Oracle (OracleSet)</div>

<!--
[1:25–1:55]
The design has four layers.
Layer 1, eligibility. We score the damage and record it in an XRPL Oracle, and households prove eligibility with a zero-knowledge proof.
Layer 2, payout. The face value is secured in Token Escrow, one RLUSD per unit. Shops accept offline and settle after recovery.
Layer 3, donors. The prefecture and an NGO fund separate Escrows, so you can trace whose money it is, one unit at a time.
Layer 4, return. Every Escrow has an expiry, and unused funds go back to the donors.
-->

---

<h2 class="fx">We never use the AI's number as is</h2>
<p class="sub fx" style="--d:.1s">Layer 1: confirming damage, and household eligibility</p>

<p class="mini-label fx" style="--d:.2s">Confirming damage ・ about 10 s</p>
<div class="pipe">
  <div class="st pop" style="--d:.3s"><b>Public report</b>Cabinet Office damage report</div>
  <div class="ar fade" style="--d:.5s">→</div>
  <div class="st pop" style="--d:.6s"><b>AI extracts</b>Bedrock reads households without water</div>
  <div class="ar fade" style="--d:.8s">→</div>
  <div class="st key pop" style="--d:.9s"><b>Match the source</b>No match with the quote, no use<span class="stamp pop" style="--d:1.6s">Matches only</span></div>
  <div class="ar fade" style="--d:1.1s">→</div>
  <div class="st pop" style="--d:1.2s"><b>Fixed-formula score</b>A score per zone</div>
  <div class="ar fade" style="--d:1.4s">→</div>
  <div class="st chain pop" style="--d:1.5s"><b>XRPL Oracle</b>Record and read back. Issuance relies on this value alone</div>
</div>

<div class="zk fx" style="--d:2.2s">
  <img src="img/tech-eligibility.png" alt="A document meeting the eligibility conditions">
  <div>
    <h3>A household's secret never leaves the device</h3>
    <ul>
      <li>A <b>Noir</b> circuit lets the browser prove eligibility</li>
      <li>Shows "an eligible household" without name or address</li>
      <li>A <b>nullifier</b> limits it to one pass per household and zone</li>
    </ul>
  </div>
</div>

<!--
[1:55–2:20]
A closer look at layer 1. We let AI read the damage figures, but we never use its output as is. We check it against the quote in the original report, score only what matches, and record it in an XRPL Oracle. Issuance relies on that confirmed value alone.
On the household side, the browser builds a Noir zero-knowledge proof. It shows eligibility without a name or address, and a nullifier limits each household to one pass.
-->

---

<h2 class="fx">1 RLUSD = 1 cell. Every flow of money is visible</h2>
<p class="sub fx" style="--d:.1s">Layers 2–4. Example: a 15 RLUSD upper-tier pass (prefecture 10 + NGO 5), used twice at a shop</p>

<div class="ledger">
  <div class="row">
    <span class="who">Prefecture<small>Base payout</small></span>
    <div class="cells">
      <span class="c ken paid" style="--d:.30s"><b></b></span><span class="c ken paid" style="--d:.38s;--r:3.5s"><b></b></span><span class="c ken ret" style="--d:.46s;--r:5.6s"><b></b></span><span class="c ken ret" style="--d:.54s;--r:5.7s"><b></b></span><span class="c ken ret" style="--d:.62s;--r:5.8s"><b></b></span><span class="c ken ret" style="--d:.70s;--r:5.9s"><b></b></span><span class="c ken ret" style="--d:.78s;--r:6.0s"><b></b></span><span class="c ken ret" style="--d:.86s;--r:6.1s"><b></b></span><span class="c ken ret" style="--d:.94s;--r:6.2s"><b></b></span><span class="c ken ret" style="--d:1.02s;--r:6.3s"><b></b></span>
    </div>
  </div>
  <div class="row">
    <span class="who">NGO<small>Top-up</small></span>
    <div class="cells">
      <span class="c ngo ret" style="--d:1.2s;--r:6.4s"><b></b></span><span class="c ngo ret" style="--d:1.28s;--r:6.5s"><b></b></span><span class="c ngo ret" style="--d:1.36s;--r:6.6s"><b></b></span><span class="c ngo ret" style="--d:1.44s;--r:6.7s"><b></b></span><span class="c ngo ret" style="--d:1.52s;--r:6.8s"><b></b></span>
    </div>
  </div>
</div>

<div class="legend">
  <div class="pop" style="--d:1.7s"><span class="c ken"></span><div><div class="num">15</div><div class="lbl">Locked in Escrow per donor <code>EscrowCreate</code></div></div></div>
  <div class="pop" style="--d:3.4s"><span class="c ken paid"><b></b></span><div><div class="num">2</div><div class="lbl">Paid to the shop after recovery <code>EscrowFinish</code></div></div></div>
  <div class="pop" style="--d:6.0s"><span class="c ken ret"><b></b></span><div><div class="num">13</div><div class="lbl">Returned to donors after expiry <code>EscrowCancel</code></div></div></div>
</div>

<!--
[2:20–2:50]
The dashboard shows the flow of money with 1 RLUSD as one cell.
Squares are the prefecture's money, circles the NGO's. All 15 cells are locked in their Escrows.
Use the pass twice at a shop, and when the network is back, 2 cells are paid to the shop.
At expiry, the remaining 13 cells go back to the donors' accounts: 8 to the prefecture and 5 to the NGO. Where each unit went and which came back stays on the ledger.
-->

---

<!-- _class: night -->

<p class="key-q fx">The judging question: which XRPL feature does what a conventional payment can't?</p>
<h1 class="key-a fx" style="--d:.3s">Even if the operator stops,<br><span>the money returns to donors.</span></h1>

<div class="tl">
  <div class="bar"></div>
  <div class="prog"></div>
  <div class="pt" style="left:4%;--d:1s"><i></i><b>Fund</b><code>EscrowCreate</code></div>
  <div class="pt" style="left:36%;--d:2s"><i></i><b>Settlement opens</b><code>FinishAfter</code></div>
  <div class="pt" style="left:68%;--d:3s"><i></i><b>Expiry</b><code>CancelAfter</code></div>
  <div class="pt last" style="left:96%;--d:4s"><i></i><b>Return</b><code>EscrowCancel</code></div>
</div>

<div class="vs">
  <div class="db fx" style="--d:4.4s"><small>A database</small>Whether to return it is up to the operator</div>
  <div class="xr fx" style="--d:4.8s"><small>XRPL Token Escrow</small>The <b>ledger enforces</b> expiry and return. Funds never pass through the operator's account</div>
</div>

<!--
[2:50–3:15]
Here is our answer to the judging question: which XRPL feature does what a conventional payment can't?
Token Escrow's FinishAfter and CancelAfter set when settlement opens and when it expires, on the ledger. Unused funds after expiry return to the donors through EscrowCancel.
With a database, whether to return the money is up to the operator. With Todoke, even if the operator stops, the money goes back to the donors. The funds never pass through the operator's account.
-->

---

<h2 class="fx">The architecture that is actually running</h2>
<p class="sub fx" style="--d:.1s">Vercel (PWA) + AWS (API Gateway, Lambda, DynamoDB, Scheduler, Bedrock) + XRPL Testnet / deployed with AWS CDK</p>

<img class="arch fade" style="--d:.3s" src="../architecture/todoke-aws-architecture.en.png" alt="System architecture: the operator, household and shop screens in the browser reach Lambda through API Gateway, then DynamoDB and Bedrock, then the XRPL Testnet Oracle and RLUSD Escrows. A Scheduler starts the Lambda Worker every minute to return expired, unused funds to the prefecture and the NGO.">

<!--
[3:15–3:25]
The architecture. The screens are a Vercel PWA, the API runs on AWS Lambda, and state lives in DynamoDB. EventBridge Scheduler runs the Keeper every minute and cancels expired Escrows. All the money is on XRPL Testnet.
-->

---

<h2 class="fx">We ran it through to the return on Testnet</h2>
<p class="sub fx" style="--d:.1s">Measured in the live setup (Vercel + AWS Lambda + XRPL Testnet) ・ 2026-12-11</p>

<div class="stats">
  <div class="stat pop" style="--d:.3s"><div class="n">~10<small>s</small></div><h3>Confirming damage</h3><p>AI extraction → source match → score → record and read back on the Oracle</p></div>
  <div class="stat pop" style="--d:.7s"><div class="n">~10<small>s</small></div><h3>Proof → pass issued</h3><p>The ZKP is built on the device. The server only verifies and signs</p></div>
  <div class="stat hot pop" style="--d:1.1s"><div class="n">~7<small>min</small></div><h3>Issue → expiry → return</h3><p>A 10 RLUSD pass: 1 paid out, 9 returned (expiry set short for the demo)</p></div>
</div>

<div class="chips">
  <span class="strong" style="--d:1.6s">Token Escrow (RLUSD)</span>
  <span class="strong" style="--d:1.7s">XRPL Oracle</span>
  <span style="--d:1.8s">Noir ZKP (proved in the browser)</span>
  <span style="--d:1.9s">Ed25519-signed pass</span>
  <span style="--d:2.0s">Offline PWA ・ IndexedDB</span>
  <span style="--d:2.1s">Policy rules proved in Lean 4</span>
  <span style="--d:2.2s">Bedrock (Nova 2 Lite)</span>
  <span style="--d:2.3s">AWS CDK</span>
</div>

<!--
[3:25–3:45]
This is not just a description. We ran it on Testnet. Confirming damage takes about 10 seconds, and so does going from the eligibility proof to an issued pass.
We also ran expiry and return for real. With the expiry set short for the demo, a 10 RLUSD pass used for 1 RLUSD saw the remaining 9 RLUSD go back to the donors in about 7 minutes.
We proved the policy rules in Lean 4 and checked them against the TypeScript implementation with the same test vectors.
-->

---

<!-- _class: night -->
<!-- _paginate: false -->

<div class="end">
  <div>
    <h1 class="fx">No signal? Water first.<br><span>The ledger keeps the promise.</span></h1>
    <div class="links fx" style="--d:.6s">
      <div><b>Live demo</b>todoke-gold.vercel.app</div>
      <div><b>GitHub</b>github.com/mashharuki/todoke</div>
      <div><b>Demo video</b>youtu.be/uQqgUMx5NNw</div>
    </div>
  </div>
  <div class="end-art">
    <img class="grandma fx" style="--d:.3s" src="img/obaasan-smartphone.png" alt="A woman who received her water">
    <img class="water pop" style="--d:1.0s" src="img/water.png" alt="Water">
    <img class="clerk fx" style="--d:.5s" src="img/clerk.png" alt="A participating shop's cashier">
  </div>
</div>

<!--
[3:45–3:55]
No signal? Water first. The ledger keeps the promise. That was Todoke. Thank you.
-->
