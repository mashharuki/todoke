import { DATASET_IDS, type DatasetId, type DemoRun } from "@todoke/shared";
import { useState } from "react";
import { ApiRequestError, getRun, startRun, waitForRun } from "./api-client";
import { apiBase, RUN_STORAGE_KEY } from "./config";
import { Dashboard } from "./Dashboard";
import { RunResult } from "./RunResult";
import { pageHref } from "./router";

function describeError(e: unknown): string {
  return e instanceof ApiRequestError ? `${e.message}（${e.code}）` : "API に接続できません";
}

/** The operator's screen: confirm an observation on the ledger, then follow the donors' funds. */
export function Admin() {
  const [datasetId, setDatasetId] = useState<DatasetId>("noto-full-v1");
  const [run, setRun] = useState<DemoRun>();
  const [waiting, setWaiting] = useState<"idle" | "waiting" | "confirmed" | "failed" | "timeout">(
    "idle",
  );
  const [message, setMessage] = useState<string>();
  const [copied, setCopied] = useState(false);

  async function start() {
    setMessage(undefined);
    setRun(undefined);
    setWaiting("waiting");
    try {
      const first = await startRun(apiBase, datasetId);
      localStorage.setItem(RUN_STORAGE_KEY, first.runId);
      setRun(first);
      const result = await waitForRun(() => getRun(apiBase, first.runId), {
        intervalMs: 2000,
        timeoutMs: 90_000,
        onUpdate: setRun,
      });
      setWaiting(result.outcome);
    } catch (e) {
      setWaiting("failed");
      setMessage(describeError(e));
    }
  }

  const confirmed = waiting === "confirmed" && run?.oracle;
  const link = run
    ? `${window.location.origin}${window.location.pathname}${pageHref("household", { run: run.runId })}`
    : "";

  async function copyLink() {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  return (
    <>
      <section className="sheet">
        <div className="sheet__head">
          <span className="sheet__no" aria-hidden="true">
            壱
          </span>
          <h2>被害の観測を確定する</h2>
          <span className="sheet__where">運営の操作</span>
        </div>
        <p className="sheet__sub">
          公開の報告から断水戸数を AI で抽出し、原文の引用と照合して採点。結果を XRPL の Oracle
          に記録して、読み戻す。
        </p>

        <div className="stack">
          <label>
            観測データ
            <select value={datasetId} onChange={(e) => setDatasetId(e.target.value as DatasetId)}>
              {DATASET_IDS.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className={confirmed ? "ghost block" : "block"}
            disabled={waiting === "waiting"}
            onClick={start}
          >
            採点して Oracle に確定する
          </button>

          {run && <RunResult run={run} />}
          {waiting === "timeout" && (
            <p className="note" role="alert">
              Oracle が確定しませんでした。API に XRPL_ORACLE_SEED
              が未設定だと、採点までで止まり発券できません。
            </p>
          )}
          {message && (
            <p className="note" role="alert">
              {message}
            </p>
          )}

          {confirmed && (
            <div className="handoff">
              <p className="stepcap">次は、世帯に渡す</p>
              <p className="hint">
                確定した観測は、世帯の画面から使えます。同じ端末なら、そのまま開くだけです。別の端末には、リンクを渡します。
              </p>
              <div className="ticket-actions">
                <a className="btn" href={pageHref("household", { run: run.runId })}>
                  世帯の画面を開く
                </a>
                <button type="button" className="ghost" onClick={copyLink}>
                  世帯向けリンクをコピー
                </button>
                {copied && (
                  <span className="copied" role="status">
                    コピーしました
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      <Dashboard />
    </>
  );
}
