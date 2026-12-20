"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

interface Answered {
  id: string;
  sheet: string;
  row: number;
  text: string;
  allowedValues?: string[];
  result: {
    answer: string;
    confidence: "high" | "medium" | "low";
    citation: string;
    evidence_quote: string;
    needs_human_review: boolean;
    review_reason?: string;
    answered_by?: "evidence" | "ai";
    ai_provider?: string;
    suggestion?: {
      text: string;
      draft_answer?: string;
      kind: "no-evidence" | "future-plans" | "legal" | "ambiguous";
      provider: string;
      verify_checklist: string[];
    };
    suggestion_decision?: "accepted" | "edited" | "rejected";
  };
}

type Filter = "all" | "review" | "answered";

export default function Studio() {
  const [items, setItems] = useState<Answered[]>([]);
  const [filename, setFilename] = useState("");
  const [sources, setSources] = useState<string[]>([]);
  const [workbookBase64, setWorkbookBase64] = useState<string | undefined>();
  const [loading, setLoading] = useState("Loading the sample questionnaire and answering it from the sample documents…");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [dark, setDark] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [verified, setVerified] = useState<Record<string, boolean>>({});
  const [editingSuggestion, setEditingSuggestion] = useState<Record<string, boolean>>({});
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/sample");
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Sample failed to load.");
        setItems(data.answered);
        setFilename(data.filename);
        setSources(data.sources);
        setNotice("Showing the built-in sample. Upload your own questionnaire to fill it against your indexed documents.");
      } catch (e) {
        setError(e instanceof Error ? e.message : "Something went wrong loading the sample.");
      } finally {
        setLoading("");
      }
    })();
  }, []);

  const stats = useMemo(
    () => ({
      total: items.length,
      high: items.filter((i) => i.result.confidence === "high" && !i.result.needs_human_review).length,
      review: items.filter(
        (i) =>
          i.result.needs_human_review &&
          (!i.result.answer.trim() || (!!i.result.suggestion && !i.result.suggestion_decision)),
      ).length,
    }),
    [items],
  );

  // A flagged card stays in the review list until its AI suggestion is
  // decided, even after a dropdown value is chosen — otherwise the card
  // would vanish before Accept could be clicked.
  const needsReview = (i: Answered) =>
    i.result.needs_human_review &&
    (!i.result.answer.trim() || (!!i.result.suggestion && !i.result.suggestion_decision));
  const visible = items.filter((i) =>
    filter === "all" ? true : filter === "review" ? needsReview(i) : !needsReview(i),
  );

  const edit = useCallback((id: string, answer: string) => {
    setItems((prev) =>
      prev.map((i) => (i.id === id ? { ...i, result: { ...i.result, answer } } : i)),
    );
  }, []);

  const patchResult = useCallback((id: string, patch: Partial<Answered["result"]>) => {
    setItems((prev) =>
      prev.map((i) => (i.id === id ? { ...i, result: { ...i.result, ...patch } } : i)),
    );
  }, []);

  function acceptSuggestion(item: Answered) {
    const sug = item.result.suggestion;
    if (!sug || !verified[item.id]) return;
    if (item.allowedValues?.length) {
      // Dropdown: the person must have chosen a valid value themselves.
      if (!item.allowedValues.includes(item.result.answer)) return;
      patchResult(item.id, { suggestion_decision: "accepted" });
      setNotice("AI suggestion accepted and verified by you. It will be recorded in the export.");
    } else {
      patchResult(item.id, {
        answer: sug.draft_answer ?? sug.text,
        suggestion_decision: "accepted",
      });
      setNotice("AI suggestion accepted and verified by you. It will be recorded in the export.");
    }
  }

  function editSuggestion(item: Answered) {
    const sug = item.result.suggestion;
    if (!sug) return;
    setEditingSuggestion((prev) => ({ ...prev, [item.id]: true }));
    if (!item.allowedValues?.length) {
      patchResult(item.id, { answer: sug.draft_answer ?? sug.text });
    } else if (sug.draft_answer && item.allowedValues.includes(sug.draft_answer)) {
      patchResult(item.id, { answer: sug.draft_answer });
    }
    document.getElementById(`ans-${item.id}`)?.focus();
  }

  function saveEditedSuggestion(item: Answered) {
    if (!verified[item.id]) return;
    if (item.allowedValues?.length && !item.allowedValues.includes(item.result.answer)) return;
    if (!item.result.answer.trim()) return;
    patchResult(item.id, { suggestion_decision: "edited" });
    setNotice("Your edited answer is saved. The export records it began as an AI suggestion.");
    setEditingSuggestion((prev) => ({ ...prev, [item.id]: false }));
  }

  function rejectSuggestion(item: Answered) {
    const sug = item.result.suggestion;
    const fromSuggestion =
      sug && (item.result.answer === sug.draft_answer || item.result.answer === sug.text);
    patchResult(item.id, {
      suggestion_decision: "rejected",
      ...(fromSuggestion ? { answer: "" } : {}),
    });
    setEditingSuggestion((prev) => ({ ...prev, [item.id]: false }));
    setNotice("AI suggestion rejected. That answer stays blank for you to write.");
  }

  async function upload(file: File) {
    setError("");
    setNotice("");
    setLoading(`Reading ${file.name} and answering each question from your local documents…`);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Upload failed.");
      setItems(data.answered);
      setFilename(data.filename);
      setSources(data.sources);
      setWorkbookBase64(data.workbookBase64);
      setFilter("all");
      setNotice(
        data.usingSampleDocs
          ? "Answered from the sample documents, because no local index exists yet. Run `secsheet index ./security-docs` to use your own."
          : "Answered from your local document index. Nothing left this machine.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setLoading("");
    }
  }

  async function exportXlsx() {
    setExporting(true);
    setError("");
    try {
      const res = await fetch("/api/export", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ answered: items, workbookBase64, filename }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "Export failed.");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename.replace(/\.(xlsx|csv)$/i, "") + "-completed.xlsx";
      a.click();
      URL.revokeObjectURL(url);
      setNotice("Downloaded. The original layout, formulas, dropdowns, and tabs are preserved; amber cells still need your answer.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <main className="wrap">
      <header className="top">
        <div className="brand">
          {/* Citation Brackets logo: brackets frame sheet lines + check —
              every answer cited, every claim checked. */}
          <img
            className="logo"
            src={dark ? "/logo-dark.svg" : "/logo.svg"}
            alt="SecSheet logo"
            width={44}
            height={44}
          />
          <div>
          <h1>SecSheet Review Studio</h1>
          <p className="sub">
            Every answer below comes from your own documents on this machine, with the exact
            page or section it came from. Check the amber ones, edit anything, then export —
            the buyer&apos;s spreadsheet layout stays exactly as they sent it.
          </p>
          </div>
        </div>
        <div className="actions">
          <button type="button" onClick={() => setDark((d) => !d)} aria-label="Toggle dark mode">
            {dark ? "Light mode" : "Dark mode"}
          </button>
          <button type="button" onClick={() => fileRef.current?.click()} disabled={!!loading}>
            Upload questionnaire
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.csv"
            hidden
            aria-label="Upload questionnaire file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void upload(f);
              e.target.value = "";
            }}
          />
          <button type="button" className="primary" onClick={exportXlsx} disabled={!items.length || exporting || !!loading}>
            {exporting ? "Preparing download…" : "Export final .xlsx"}
          </button>
        </div>
      </header>

      {loading && <p className="status" role="status">⏳ {loading}</p>}
      {error && <p className="status error" role="alert">{error}</p>}
      {notice && !loading && <p className="status">{notice}</p>}

      {!!items.length && (
        <>
          <section className="stats" aria-label="Summary">
            <div className="stat"><b>{stats.total}</b><span>questions found</span></div>
            <div className="stat"><b>{stats.high}</b><span>answered with high confidence</span></div>
            <div className="stat"><b>{stats.review}</b><span>need your review (amber)</span></div>
            <div className="stat"><b>{sources.length}</b><span>source documents used</span></div>
          </section>

          <nav className="filters" aria-label="Filter questions">
            {(
              [
                ["all", `All questions (${stats.total})`],
                ["review", `Needs my review (${stats.review})`],
                ["answered", "Answered"],
              ] as [Filter, string][]
            ).map(([key, label]) => (
              <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
                {label}
              </button>
            ))}
          </nav>

          {visible.map((item) => {
            const needsReviewCard = needsReview(item);
            return (
              <article key={item.id} className={`card${needsReviewCard ? " review" : ""}`}>
                <div className="meta">
                  <span className={`badge ${needsReviewCard ? "review" : item.result.confidence}`}>
                    {needsReviewCard ? "Review needed" : item.result.confidence === "high" ? "High confidence" : "Medium confidence"}
                  </span>
                  {item.result.answered_by === "ai" && (
                    <span className="badge ai" title="An AI model wrote this answer from your documents. Please check it before sending.">
                      AI answered{item.result.ai_provider ? ` (${item.result.ai_provider})` : ""} — please check
                    </span>
                  )}
                  <span className="where mono">{item.sheet} · row {item.row}</span>
                </div>
                <p className="q">{item.text}</p>
                <label className="ans" htmlFor={`ans-${item.id}`}>Answer that will go into the spreadsheet</label>
                {item.allowedValues?.length ? (
                  <select
                    id={`ans-${item.id}`}
                    value={item.result.answer}
                    onChange={(e) => edit(item.id, e.target.value)}
                  >
                    <option value="">— choose —</option>
                    {item.allowedValues.map((v) => (
                      <option key={v} value={v}>{v}</option>
                    ))}
                  </select>
                ) : (
                  <textarea
                    id={`ans-${item.id}`}
                    value={item.result.answer}
                    onChange={(e) => edit(item.id, e.target.value)}
                  />
                )}
                {needsReviewCard && item.result.review_reason && (
                  <p className="why">Why this needs you: {item.result.review_reason}</p>
                )}
                {item.result.suggestion && item.result.suggestion_decision === "rejected" && (
                  <p className="suggestion-note">
                    AI suggestion rejected — this answer stays blank for you to write.{" "}
                    <button type="button" onClick={() => patchResult(item.id, { suggestion_decision: undefined })}>
                      Undo
                    </button>
                  </p>
                )}
                {item.result.suggestion &&
                  (item.result.suggestion_decision === "accepted" ||
                    item.result.suggestion_decision === "edited") && (
                    <p className="suggestion-note">
                      AI suggestion {item.result.suggestion_decision} and verified by you. The
                      export will record that it began as an AI suggestion.
                    </p>
                  )}
                {item.result.suggestion && !item.result.suggestion_decision && (
                  <section className="suggestion" aria-label="AI suggestion">
                    <p className="suggestion-title">
                      AI suggestion ({item.result.suggestion.provider}) — not from your documents
                    </p>
                    <p>{item.result.suggestion.text}</p>
                    {item.result.suggestion.draft_answer && (
                      <p>
                        <strong>Suggested draft wording:</strong> “{item.result.suggestion.draft_answer}”
                      </p>
                    )}
                    <p className="suggestion-check-title">Check these before using it:</p>
                    <ul>
                      {item.result.suggestion.verify_checklist.map((c) => (
                        <li key={c}>{c}</li>
                      ))}
                    </ul>
                    <label className="verify">
                      <input
                        type="checkbox"
                        checked={!!verified[item.id]}
                        onChange={(e) =>
                          setVerified((prev) => ({ ...prev, [item.id]: e.target.checked }))
                        }
                      />{" "}
                      I verified this is true
                    </label>
                    <div className="suggestion-actions">
                      {editingSuggestion[item.id] ? (
                        <button
                          type="button"
                          className="primary"
                          disabled={
                            !verified[item.id] ||
                            !item.result.answer.trim() ||
                            (!!item.allowedValues?.length &&
                              !item.allowedValues.includes(item.result.answer))
                          }
                          onClick={() => saveEditedSuggestion(item)}
                        >
                          Save my edited answer
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="primary"
                          disabled={
                            !verified[item.id] ||
                            (!!item.allowedValues?.length &&
                              !item.allowedValues.includes(item.result.answer))
                          }
                          onClick={() => acceptSuggestion(item)}
                        >
                          Accept suggestion
                        </button>
                      )}
                      <button type="button" onClick={() => editSuggestion(item)}>
                        Edit it first
                      </button>
                      <button type="button" onClick={() => rejectSuggestion(item)}>
                        Reject
                      </button>
                    </div>
                    <p className="suggestion-hint">
                      {!verified[item.id]
                        ? "Tick “I verified this is true” above to enable Accept — the suggestion is not from your documents, so only you can confirm it."
                        : item.allowedValues?.length && !item.allowedValues.includes(item.result.answer)
                          ? "Choose one of the dropdown answers above first — the suggestion wording itself can't go into a dropdown cell."
                          : editingSuggestion[item.id]
                            ? "Correct the wording in the answer box above, then save. The export records it began as an AI suggestion."
                            : "Accepting puts this into the spreadsheet and records that it began as an AI suggestion verified by you."}
                    </p>
                  </section>
                )}
                {item.result.citation && (
                  <div className="evidence">
                    <span className="cite mono">{item.result.citation}</span>
                    {item.result.evidence_quote && <blockquote>“{item.result.evidence_quote}”</blockquote>}
                  </div>
                )}
              </article>
            );
          })}
          {!visible.length && <p className="status">Nothing in this view. Try “All questions”.</p>}
        </>
      )}

      <footer>
        SecSheet is Fair-Source / Source-Available software (FSL-1.1-Apache-2.0): free for
        internal use at any company; hosting it as a competing service needs a commercial
        licence. This studio runs locally — your documents are not uploaded anywhere.
      </footer>
    </main>
  );
}
