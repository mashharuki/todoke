import type { DemoRun } from "@todoke/shared";

const STAGE_LABEL: Record<string, string> = {
  received: "受信",
  scored: "採点",
  "oracle-submitted": "Oracle 送信",
  "oracle-confirmed": "Oracle 確定・読み戻し",
};

/**
 * What a confirmed observation says: progress, each zone's score and the source quote that backs
 * the outage count, and the Oracle transaction. `compact` is for households: just the zones.
 */
export function RunResult({ run, compact = false }: { run: DemoRun; compact?: boolean }) {
  return (
    <div className="stack">
      {!compact && (
        <ol className="steps" aria-label="進捗">
          {run.stages.map((s) => (
            <li key={s.stage} data-done={s.status === "done"}>
              {STAGE_LABEL[s.stage] ?? s.stage}
              {s.status === "done" && <span className="visually-hidden"> ✓</span>}
            </li>
          ))}
        </ol>
      )}
      <div className="zones">
        {run.scores.map((s) => {
          const ex = run.extraction?.find((e) => e.zoneId === s.zoneId);
          return (
            <div className="zone" key={s.zoneId}>
              <div className="zone__name">
                <span>{s.zoneId}</span>
                {s.decision.status === "granted" ? (
                  <span className={`chip chip--${s.decision.tier}`}>給付 {s.decision.tier}</span>
                ) : (
                  <span className="chip chip--held">
                    {s.decision.status === "held"
                      ? `保留（${s.decision.missing.join(", ")}）`
                      : "対象外"}
                  </span>
                )}
              </div>
              <div className="zone__score">
                <b>{s.priority ?? "—"}</b>
                <span>優先度</span>
              </div>
              {ex && (
                <p>
                  {s.zoneId} 断水:{" "}
                  {ex.status === "verified" ? (
                    <>
                      <b>{ex.outageHouseholds} 戸</b>{" "}
                      <span className="verified">
                        （原文 p.{ex.source?.page}「{ex.source?.quote}」と一致）
                      </span>
                    </>
                  ) : (
                    `保留（${ex.reason}）`
                  )}
                </p>
              )}
            </div>
          );
        })}
      </div>
      {!compact && run.oracle && (
        <p className="mono">
          Oracle 取引: {run.oracle.txHash}
          {run.oracle.ledgerIndex !== undefined && `（台帳 ${run.oracle.ledgerIndex}）`}
        </p>
      )}
      {run.error && (
        <p className="note" role="alert">
          失敗: {run.error.message}
        </p>
      )}
    </div>
  );
}
