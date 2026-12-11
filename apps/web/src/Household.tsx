import type { DemoRun, TicketPayload, ZoneId } from "@todoke/shared";
import { useEffect, useState } from "react";
import {
  ApiRequestError,
  type EligibilityProofRequest,
  getRegistry,
  getRun,
  issueTicket,
  registerHousehold,
  toBase64,
  waitForRun,
} from "./api-client";
import { apiBase, SHOP_STORAGE_KEY } from "./config";
import { useI18n } from "./i18n";
import { PassTicket } from "./PassTicket";
import { RunResult } from "./RunResult";
import { pageHref } from "./router";
import { getHouseholdSecret } from "./zk/household-secret";

type RunState = "none" | "loading" | "confirmed" | "failed" | "timeout";

/** `proof`: working on it; `ok`: done; `error`: refused or failed (read out as an alert). */
type Notice = { text: string; kind: "proof" | "ok" | "error" };

/**
 * The household's screen: pick the zone, register this device's household once, prove eligibility
 * on this device, and get a pass. `runId` is the observation the operator confirmed.
 */
export function Household({ runId }: { runId: string | undefined }) {
  const { t } = useI18n();
  const [run, setRun] = useState<DemoRun>();
  const [runState, setRunState] = useState<RunState>(runId ? "loading" : "none");
  const [zoneId, setZoneId] = useState<ZoneId>("NOTO-SUZU");
  const [shop, setShop] = useState(() => localStorage.getItem(SHOP_STORAGE_KEY) ?? "");
  const [ttl, setTtl] = useState("86400");
  const [ticket, setTicket] = useState<{ token: string; payload: TicketPayload }>();
  const [notice, setNotice] = useState<Notice>();

  const describeError = (e: unknown): string =>
    e instanceof ApiRequestError
      ? t("{message}（{code}）", { message: e.message, code: e.code })
      : t("API に接続できません");

  // Load the confirmed observation (wait for it when the operator has just started it).
  // biome-ignore lint/correctness/useExhaustiveDependencies: reload only when the observation changes, not when the language does
  useEffect(() => {
    if (!runId) {
      setRun(undefined);
      setRunState("none");
      return;
    }
    let cancelled = false;
    setRun(undefined);
    setTicket(undefined);
    setRunState("loading");
    waitForRun(() => getRun(apiBase, runId), {
      intervalMs: 2000,
      timeoutMs: 90_000,
      onUpdate: (r) => {
        if (cancelled) return;
        setRun(r);
        const first = r.scores[0];
        if (first) setZoneId((z) => (r.scores.some((s) => s.zoneId === z) ? z : first.zoneId));
      },
    })
      .then((result) => !cancelled && setRunState(result.outcome))
      .catch((e) => {
        if (cancelled) return;
        setRunState("failed");
        setNotice({
          kind: "error",
          text:
            e instanceof ApiRequestError && e.status === 404
              ? t("この観測は見つかりません。運営の画面で確定し直してください")
              : describeError(e),
        });
      });
    return () => {
      cancelled = true;
    };
  }, [runId]);

  /** Peacetime: register this device's household (only its public commitment is sent). */
  async function register() {
    setNotice(undefined);
    try {
      const { commitmentFor } = await import("./zk/prover");
      const commitment = await commitmentFor(getHouseholdSecret());
      await registerHousehold(apiBase, {
        commitment: `0x${commitment.toString(16).padStart(64, "0")}`,
        zoneId,
      });
      setNotice({
        kind: "ok",
        text: t("この端末の世帯を {zone} に登録しました", { zone: zoneId }),
      });
    } catch (e) {
      setNotice({
        kind: "error",
        text:
          e instanceof ApiRequestError && e.status === 401
            ? t(
                "この環境では、世帯の登録は登録機関（運用者）だけが行えます。登録を依頼してください",
              )
            : t("登録できません: {error}", { error: describeError(e) }),
      });
    }
  }

  /**
   * When the server requires eligibility proofs (it serves the registry), prove on this device
   * that the household is registered for the zone. The secret never leaves the device.
   */
  async function proofIfRequired(id: string): Promise<EligibilityProofRequest | undefined> {
    let registry: Awaited<ReturnType<typeof getRegistry>>;
    try {
      registry = await getRegistry(apiBase);
    } catch (e) {
      if (e instanceof ApiRequestError && e.status === 503) return undefined; // proofs are off
      throw e;
    }
    setNotice({ kind: "proof", text: t("資格の証明を、この端末で生成しています…") });
    const { proveEligibility } = await import("./zk/prover");
    const proved = await proveEligibility({
      secret: getHouseholdSecret(),
      zoneId,
      runId: id,
      shop,
      leaves: registry.leaves.map((l) => BigInt(l)),
    });
    return { proof: toBase64(proved.proof), publicInputs: proved.publicInputs };
  }

  async function issue() {
    if (!run) return;
    setNotice(undefined);
    try {
      localStorage.setItem(SHOP_STORAGE_KEY, shop);
      const eligibility = await proofIfRequired(run.runId);
      setTicket(
        await issueTicket(apiBase, run.runId, {
          zoneId,
          shop,
          ttlSeconds: Number(ttl),
          ...(eligibility && { eligibility }),
        }),
      );
      setNotice(undefined);
    } catch (e) {
      setTicket(undefined);
      setNotice({
        kind: "error",
        text:
          e instanceof Error && e.name === "NotRegisteredError"
            ? t("この端末の世帯は、このゾーンに登録されていません（先に登録してください）")
            : t("発券できません: {error}", { error: describeError(e) }),
      });
    }
  }

  const confirmed = runState === "confirmed" && run?.oracle;

  return (
    <section className="sheet">
      <div className="sheet__head">
        <span className="sheet__no" aria-hidden="true">
          1
        </span>
        <h2>{t("支援パスを受け取る")}</h2>
        <span className="sheet__where">{t("つながる場所で")}</span>
      </div>
      <p className="sheet__sub">
        {t("資格の証明は、この端末の中で作る。世帯の秘密は、端末の外に出ない。")}
      </p>

      <div className="stack">
        {runState === "none" && (
          <div className="empty">
            <p>{t("まだ、運営が被害の観測を確定していません。")}</p>
            <a className="btn" href={pageHref("admin")}>
              {t("運営の画面で観測を確定する")}
            </a>
          </div>
        )}
        {runState === "loading" && (
          <p className="note note--proof" role="status">
            {t("運営が確定した観測を、読み込んでいます…")}
          </p>
        )}
        {runState === "timeout" && (
          <p className="note" role="alert">
            {t("観測がまだ確定していません。運営の画面で確定してから、開き直してください。")}
          </p>
        )}

        {run && runState !== "none" && (
          <>
            <p className="stepcap">{t("1. あなたのゾーンを選ぶ")}</p>
            <RunResult run={run} compact />
          </>
        )}

        {confirmed && (
          <div className="stack">
            <label>
              {t("対象ゾーン")}
              <select value={zoneId} onChange={(e) => setZoneId(e.target.value as ZoneId)}>
                {run.scores.map((s) => (
                  <option key={s.zoneId} value={s.zoneId}>
                    {s.zoneId}
                  </option>
                ))}
              </select>
            </label>

            <p className="stepcap">{t("2. この端末の世帯を登録する")}</p>
            <div className="prereq">
              <button type="button" className="quiet" onClick={register}>
                {t("この端末の世帯を選んだゾーンに登録する（平時の操作）")}
              </button>
              <p className="hint">{t("初回だけ。登録済みの端末では不要です。")}</p>
            </div>

            <p className="stepcap">{t("3. 使う店を決めて、パスを出す")}</p>
            <div className="row row--2">
              <label>
                {t("使う店舗のアドレス")}
                <input
                  value={shop}
                  onChange={(e) => setShop(e.target.value.trim())}
                  placeholder="r..."
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <label>
                {t("有効期間（秒。60〜2592000、既定は 1 日）")}
                <input
                  value={ttl}
                  onChange={(e) => setTtl(e.target.value.trim())}
                  inputMode="numeric"
                />
              </label>
            </div>
            <button
              type="button"
              className="block"
              disabled={shop === "" || !/^\d+$/.test(ttl) || Number(ttl) < 60}
              onClick={issue}
            >
              {t("支援パスを発行する")}
            </button>
          </div>
        )}

        {notice && (
          <p
            className={notice.kind === "proof" ? "note note--proof" : "note"}
            role={notice.kind === "error" ? "alert" : "status"}
          >
            {notice.text}
          </p>
        )}

        {ticket && (
          <>
            <PassTicket token={ticket.token} payload={ticket.payload} />
            <p className="hint">
              {t("次は、店で使います。")}{" "}
              <a className="plain" href={pageHref("shop")}>
                {t("店舗のレジの画面へ")}
              </a>
            </p>
          </>
        )}
      </div>
    </section>
  );
}
