"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import "./home.css";

gsap.registerPlugin(ScrollTrigger, useGSAP);

const GITHUB = "https://github.com/Agentfield247/SecSheet";
const CLONE_CMD = "git clone https://github.com/Agentfield247/SecSheet.git && cd SecSheet && npm install";

const ROWS = [
  {
    q: "Is customer data encrypted at rest using AES-256?",
    a: "Yes. All RDS and S3 volumes enforce AES-256 encryption via AWS KMS.",
    cite: "SOC2_Type2.pdf · p.18",
    flagged: false,
  },
  {
    q: "Do you enforce MFA across production infrastructure?",
    a: "Yes. Hardware/TOTP MFA is mandatory for all IAM and GitHub org accounts.",
    cite: "Access_Policy.md · §2.1",
    flagged: false,
  },
  {
    q: "What is your RTO for critical production outages?",
    a: "4 hours, tested semi-annually via automated failover drills.",
    cite: "BCP_DR_Plan.pdf · p.9",
    flagged: false,
  },
  {
    q: "Are physical biometric scanners installed at your corporate HQ?",
    a: "[FLAGGED — VERIFY MANUALLY]",
    cite: "No physical biometric policy found in ./security-docs",
    flagged: true,
  },
];

function CopyTerminal() {
  const [copied, setCopied] = useState(false);
  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(CLONE_CMD);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = CLONE_CMD;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2200);
  }, []);
  return (
    <div className="terminal">
      <span className="prompt mono" aria-hidden="true">$</span>
      <code tabIndex={0} aria-label="Quickstart command">{CLONE_CMD}</code>
      <button type="button" className="copy-btn" onClick={copy} aria-label="Copy quickstart command">
        {copied ? "Copied ✓" : "Copy"}
      </button>
      <span aria-live="polite" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>
        {copied ? "Quickstart command copied to clipboard" : ""}
      </span>
    </div>
  );
}

function Simulator() {
  // SSR / no-JS state: fully filled, so content is never hidden without JS.
  const [revealed, setRevealed] = useState(ROWS.length);
  const [typing, setTyping] = useState(-1);
  const [running, setRunning] = useState(false);
  const [hasRun, setHasRun] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const scanRef = useRef<HTMLDivElement>(null);
  const tlRef = useRef<gsap.core.Timeline | null>(null);

  const reduced = () =>
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const run = useCallback(() => {
    tlRef.current?.kill();
    if (reduced()) {
      setRevealed(ROWS.length);
      setTyping(-1);
      setRunning(false);
      setHasRun(true);
      return;
    }
    setRunning(true);
    setHasRun(true);
    setRevealed(0);
    setTyping(-1);
    const height = scrollRef.current?.scrollHeight ?? 420;
    const tl = gsap.timeline({
      onComplete: () => { setRunning(false); setTyping(-1); },
    });
    tlRef.current = tl;
    tl.fromTo(scanRef.current, { y: 0, opacity: 0 }, { opacity: 1, duration: 0.15 })
      .to(scanRef.current, { y: height, duration: 3.1, ease: "none" }, 0)
      .to(scanRef.current, { opacity: 0, duration: 0.25 }, 3.1);
    ROWS.forEach((_, i) => {
      const at = 0.35 + i * 0.72;
      tl.call(() => setTyping(i), undefined, at);
      tl.call(() => { setRevealed(i + 1); setTyping(-1); }, undefined, at + 0.52);
      tl.fromTo(
        `.hp .sim-row-${i} .cite-tag`,
        { x: 14, opacity: 0 },
        { x: 0, opacity: 1, duration: 0.35, ease: "power2.out" },
        at + 0.52,
      );
    });
  }, []);

  const reset = useCallback(() => {
    tlRef.current?.kill();
    setRunning(false);
    setTyping(-1);
    setRevealed(0);
    if (scanRef.current) gsap.set(scanRef.current, { opacity: 0, y: 0 });
  }, []);

  useEffect(() => {
    // Auto-run once on load when motion is allowed; content already visible.
    if (reduced()) return;
    const t = window.setTimeout(run, 500);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cited = ROWS.slice(0, revealed).filter((r) => !r.flagged).length;
  const flagged = ROWS.slice(0, revealed).filter((r) => r.flagged).length;

  return (
    <div className="sim">
      <div className="sim-toolbar">
        <span className="sim-file mono">
          Vendor_Security_Assessment.xlsx <span className="tab">/ Security Controls</span>
        </span>
        <div className="sim-actions">
          <button type="button" className="run-btn" onClick={run} disabled={running}>
            {running ? "Filling locally…" : hasRun ? "Replay Local Fill" : "Run Local Fill"}
          </button>
          <button type="button" className="reset-btn" onClick={reset} disabled={running}>
            Reset Sheet
          </button>
        </div>
        <span className="sim-status mono" aria-live="polite">
          4 Controls · <b>{cited} High-Confidence Cited</b> ·{" "}
          <span className="flag">{flagged} Flagged for Review</span>
        </span>
      </div>
      <div className="sim-scroll" ref={scrollRef} tabIndex={0} role="region" aria-label="Spreadsheet preview, scrollable">
        <div className="scanline" ref={scanRef} aria-hidden="true" />
        <table className="sheet" aria-label="Illustrative spreadsheet fill preview">
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">Enterprise Buyer Question</th>
              <th scope="col">Generated Cell Value</th>
              <th scope="col">Verified Source Citation</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row, i) => {
              const shown = i < revealed;
              return (
                <tr key={row.q} className={`sim-row-${i}${row.flagged && shown ? " flagged" : ""}`}>
                  <td className="rownum mono">{i + 1}</td>
                  <td className="question">{row.q}</td>
                  <td className="cell">
                    {shown ? (
                      row.a
                    ) : typing === i ? (
                      <span className="pending mono">
                        reading local evidence<span className="cursor" aria-hidden="true" />
                      </span>
                    ) : (
                      <span className="pending mono">—</span>
                    )}
                  </td>
                  <td>
                    {shown ? (
                      <span className={`cite-tag mono${row.flagged ? " amber" : ""}`}>[{row.cite}]</span>
                    ) : (
                      <span className="pending mono" style={{ color: "#5d6879" }}>—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="sim-foot mono">
        <span>Illustrative sample data</span>
        <span>Engine: deterministic evidence match · Ollama / BYOK optional</span>
        <span>Workbook layout, formulas &amp; dropdowns preserved</span>
      </div>
    </div>
  );
}

function AirGap() {
  return (
    <figure className="airgap" aria-label="Local architecture schematic: your SOC 2 and policy documents feed the SecSheet engine on localhost, which writes the filled questionnaire. Outbound cloud telemetry is blocked.">
      <div className="airgap-boundary">
        <p className="airgap-label mono">YOUR MACHINE — LOCALHOST</p>
        <div className="airgap-flow">
          <div className="airgap-box">
            <h3>security-docs/</h3>
            <p className="mono">SOC2_Type2.pdf</p>
            <p className="mono">policies · pentest</p>
          </div>
          <div className="airgap-arrow" aria-hidden="true"><span /></div>
          <div className="airgap-box engine">
            <h3>SecSheet engine</h3>
            <p className="mono">evidence match + citations</p>
            <p className="mono">Ollama local / BYOK key</p>
            <p className="mono">amber flags, never guesses</p>
          </div>
          <div className="airgap-arrow" aria-hidden="true"><span /></div>
          <div className="airgap-box">
            <h3>Filled .xlsx</h3>
            <p className="mono">exact buyer cells</p>
            <p className="mono">+ audit trail</p>
          </div>
        </div>
        <p className="airgap-blocked mono">✕ cloud telemetry — blocked, none sent</p>
      </div>
      <figcaption className="airgap-note">
        Documents, questionnaires, and answers stay inside the dashed line. The only optional
        outbound call is to an AI provider you configure yourself — local Ollama needs no network at all.
      </figcaption>
    </figure>
  );
}

export default function Home() {
  const root = useRef<HTMLDivElement>(null);
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.utils.toArray<HTMLElement>(".reveal").forEach((el) => {
          gsap.from(el, {
            y: 14,
            opacity: 0,
            duration: 0.55,
            ease: "power2.out",
            scrollTrigger: { trigger: el, start: "top 88%", once: true },
          });
        });
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <div className="hp" ref={root}>
      <nav className="top" aria-label="Main">
        <div className="shell nav-in">
          <a className="brand" href="#top">
            {/* Citation Brackets logo, dark variant */}
            <img src="/logo-dark.svg" alt="" width={32} height={32} />
            <span className="wordmark">SecSheet</span>
            <span className="fsl-label mono">FSL-1.1</span>
          </a>
          <div className="nav-links">
            <a href="#how-it-works">How It Works</a>
            <a href="#local-privacy">Local Privacy</a>
            <a href="#license">Fair-Source License</a>
            <a href="#pro">SecSheet Pro</a>
          </div>
          <div className="nav-cta">
            <a className="btn" href={GITHUB}>GitHub Repo</a>
            <a className="btn solid" href="#quickstart">Quickstart</a>
          </div>
        </div>
      </nav>

      <main id="top" className="shell">
        <div className="meta-bar mono" aria-hidden="true">
          <span>LOCAL-FIRST SECURITY QUESTIONNAIRE ENGINE</span>
          <span>//</span>
          <span>OLLAMA + BYOK</span>
          <span>//</span>
          <b>ZERO CLOUD UPLOADS</b>
        </div>

        <header className="hero">
          <h1>Fill 300-row security questionnaires locally from your SOC 2.</h1>
          <p className="lede">
            Enterprise buyers send brutal Excel sheets. Cloud questionnaire tools want you to
            upload your confidential SOC 2 report. <strong>SecSheet parses your docs on your own
            machine</strong>, writes cited answers into the buyer&apos;s exact .xlsx cells, and
            flags missing controls in amber.
          </p>
          <div className="action-row" id="quickstart">
            <CopyTerminal />
            <a className="btn" href={GITHUB} style={{ minHeight: 56 }}>View on GitHub</a>
          </div>
          <p className="copy-note">
            Runs entirely on your machine — Node.js 20+. The GitHub repository opens to the
            public at launch; until then the link requires access.
          </p>
          <Simulator />
        </header>

        <section className="block reveal" id="local-privacy" aria-labelledby="why-local">
          <div className="sec-head">
            <span className="sec-index mono">01 // LOCAL PRIVACY</span>
            <h2 id="why-local">Why local-first matters</h2>
          </div>
          <div className="precision-grid">
            <div>
              <span className="k mono">ZERO CLOUD EXPOSURE</span>
              <h3>Your SOC 2 never leaves</h3>
              <p>
                SOC 2 reports, pentests, and buyer spreadsheets never leave your machine.
                Works offline with <strong>Ollama</strong>, or with your own OpenAI, Anthropic,
                Groq, or Gemini API key. No telemetry, no hosted copy of your evidence.
              </p>
            </div>
            <div>
              <span className="k mono">FORMAT-PRESERVING ENGINE</span>
              <h3>The buyer&apos;s exact workbook</h3>
              <p>
                Built on <code className="mono">exceljs</code> to preserve every tab, formula,
                dropdown validation (Yes/No/N/A), and merged cell in the original workbook.
                Answers land in the exact cells; citations ride in the Comments column and cell notes.
              </p>
            </div>
            <div>
              <span className="k mono">CITATION GUARDRAILS</span>
              <h3>Proof, or an amber flag</h3>
              <p>
                Every answer carries a verbatim policy quote with its page or section.
                Unsupported, legal, or roadmap questions are highlighted in amber for a human —
                never guessed. AI-assisted answers are labelled, and AI suggestions only enter
                the workbook after you verify them.
              </p>
            </div>
          </div>
          <div style={{ marginTop: 28 }}>
            <AirGap />
          </div>
        </section>

        <section className="block reveal" id="how-it-works" aria-labelledby="workflow">
          <div className="sec-head">
            <span className="sec-index mono">02 // WORKFLOW</span>
            <h2 id="workflow">Three commands, start to sent</h2>
          </div>
          <div className="steps">
            <div>
              <span className="step-k mono">01 // INDEX DOCS</span>
              <h3>Point it at your evidence</h3>
              <p>
                SecSheet reads your SOC 2 PDF and policy documents locally, keeping exact
                page numbers and section headings for citations.
              </p>
              <code className="cmd mono" tabIndex={0}><span className="prompt">$</span> npm run cli -- index ./security-docs</code>
            </div>
            <div>
              <span className="step-k mono">02 // FILL WORKBOOK</span>
              <h3>Fill the buyer&apos;s sheet</h3>
              <p>
                Cited answers are written into the exact answer cells. Anything unsupported
                is flagged amber instead of invented, with an audit trail beside the output.
              </p>
              <code className="cmd mono" tabIndex={0}><span className="prompt">$</span> npm run cli -- fill questionnaire.xlsx</code>
            </div>
            <div>
              <span className="step-k mono">03 // REVIEW IN LOCAL STUDIO</span>
              <h3>Check flags, then export</h3>
              <p>
                Review every answer with its evidence quote in the local studio, accept or
                correct AI suggestions, and export the final workbook.
              </p>
              <code className="cmd mono" tabIndex={0}><span className="prompt">$</span> npm run cli -- studio # localhost:3000/studio</code>
            </div>
          </div>
        </section>

        <section className="block reveal" id="license" aria-labelledby="license-h">
          <div className="sec-head">
            <span className="sec-index mono">03 // FAIR-SOURCE LICENSE</span>
            <h2 id="license-h">Free to run. Not free to clone.</h2>
          </div>
          <p className="sec-sub">
            SecSheet is Fair-Source under <strong style={{ color: "#f4f6fa" }}>FSL-1.1-Apache-2.0</strong>:
            100% free for any company or founder to run internally for their own security reviews,
            while commercial SaaS clones are prohibited. Each release converts to Apache-2.0
            after two years. The source is auditable — read exactly what runs on your machine.
          </p>
          <div className="license-grid">
            <div>
              <h3>What the license means</h3>
              <p>
                Use it inside your company, modify it for your own reviews, and verify the
                local-first claims in the code yourself. What you may not do is rehost it as a
                competing hosted product.
              </p>
              <p className="mono" style={{ fontSize: 13, color: "#8b95a7" }}>
                Copyright © 2026 Muhammed Bamidele (Agentfield247)
              </p>
            </div>
            <div>
              <h3>SecSheet Local</h3>
              <p className="price">$0 <span>free forever</span></p>
              <ul>
                <li>CLI + local review studio</li>
                <li>Format-preserving .xlsx / .csv fill</li>
                <li>Page-level citations + amber flags</li>
                <li>Ollama local or BYOK AI providers</li>
                <li>Starter policy templates</li>
              </ul>
            </div>
            <div id="pro">
              <span className="planned mono">PLANNED — NOT YET AVAILABLE</span>
              <h3 style={{ marginTop: 8 }}>SecSheet Pro</h3>
              <p className="price">$199<span>/mo planned</span></p>
              <ul>
                <li>Live Vanta / Drata evidence sync</li>
                <li>Multi-seat review approvals</li>
                <li>NDA-gated Trust Center</li>
                <li>Answer freshness alerts</li>
              </ul>
            </div>
          </div>
        </section>
      </main>

      <footer className="site">
        <div className="shell foot-in mono">
          <a href={`${GITHUB}#readme`}>Documentation</a>
          <a href={`${GITHUB}/blob/main/LICENSE`}>FSL-1.1 License</a>
          <a href={GITHUB}>GitHub</a>
          <a href="https://ayofe.space">Built by Ayofe</a>
          <span className="foot-legal">
            SecSheet · Fair-Source FSL-1.1-Apache-2.0 · Runs locally, zero cloud uploads
          </span>
        </div>
      </footer>
    </div>
  );
}
