import type { DemoRun } from "@todoke/shared";
import { txUrl } from "./explorer";
import { msg, useI18n } from "./i18n";

const STAGE_LABEL: Record<string, string> = {
  received: msg("受信"),
  scored: msg("採点"),
  "oracle-submitted": msg("Oracle 送信"),
  "oracle-confirmed": msg("Oracle 確定・読み戻し"),
};

/**
 * What a confirmed observation says: progress, each zone's score and the source quote that backs
 * the outage count, and the Oracle transaction. `compact` is for households: just the zones.
 */
export function RunResult({ run, compact = false }: { run: DemoRun; compact?: boolean }) {
  const { t } = useI18n();
  return (
    <div className="stack">
      {!compact && (
        <ol className="steps" aria-label={t("進捗")}>
          {run.stages.map((s) => (
            <li key={s.stage} data-done={s.status === "done"}>
              {STAGE_LABEL[s.stage] ? t(STAGE_LABEL[s.stage] as string) : s.stage}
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
                  <span className={`chip chip--${s.decision.tier}`}>
                    {t("給付 {tier}", { tier: s.decision.tier })}
                  </span>
                ) : (
                  <span className="chip chip--held">
                    {s.decision.status === "held"
                      ? t("保留（{missing}）", { missing: s.decision.missing.join(", ") })
                      : t("対象外")}
                  </span>
                )}
              </div>
              <div className="zone__score">
                <b>{s.priority ?? "—"}</b>
                <span>{t("優先度")}</span>
              </div>
              {ex && (
                <p>
                  {t("{zone} 断水:", { zone: s.zoneId })}{" "}
                  {ex.status === "verified" ? (
                    <>
                      <b>{t("{n} 戸", { n: ex.outageHouseholds ?? 0 })}</b>{" "}
                      <span className="verified">
                        {t("（原文 p.{page}「{quote}」と一致）", {
                          page: ex.source?.page ?? "",
                          quote: ex.source?.quote ?? "",
                        })}
                      </span>
                    </>
                  ) : (
                    t("保留（{reason}）", { reason: ex.reason ?? "" })
                  )}
                </p>
              )}
            </div>
          );
        })}
      </div>
      {!compact && run.oracle && (
        <p className="mono">
          {t("Oracle 取引:")}{" "}
          <a href={txUrl(run.oracle.txHash)} target="_blank" rel="noreferrer">
            {run.oracle.txHash}
          </a>
          {run.oracle.ledgerIndex !== undefined &&
            t("（台帳 {ledger}）", { ledger: run.oracle.ledgerIndex })}
        </p>
      )}
      {run.error && (
        <p className="note" role="alert">
          {t("失敗: {message}", { message: run.error.message })}
        </p>
      )}
    </div>
  );
}
