import type {
  Dashboard as DashboardData,
  DashboardEscrow,
  DashboardSource,
  UnitCounts,
} from "@todoke/shared";
import { useCallback, useEffect, useState } from "react";
import { ApiRequestError, getDashboard, runExpiry } from "./api-client";
import { apiBase } from "./config";
import { accountUrl, txUrl } from "./explorer";
import { msg, useI18n } from "./i18n";

const SOURCE_LABEL: Record<DashboardSource, string> = {
  prefecture: msg("県"),
  ngo: msg("支援団体"),
};
const STATE_LABEL: Record<DashboardEscrow["status"], string> = {
  creating: msg("作成中"),
  locked: msg("ロック済み（未使用）"),
  assigned: msg("精算中"),
  finished: msg("給付（店へ精算）"),
  cancelled: msg("返還済み"),
};
const KIND_LABEL: Record<keyof UnitCounts, string> = {
  locked: msg("未使用"),
  settled: msg("給付"),
  expired: msg("失効"),
  returned: msg("返還済み"),
};

function Hash({ label, hash }: { label: string; hash: string | undefined }) {
  if (!hash) return null;
  return (
    <>
      {label}{" "}
      <a href={txUrl(hash)} target="_blank" rel="noreferrer" title={hash}>
        {hash.slice(0, 10)}…
      </a>{" "}
    </>
  );
}

function Count({ n, kind }: { n: number; kind: keyof UnitCounts }) {
  const { t } = useI18n();
  return (
    <td data-kind={kind} data-zero={n === 0} data-label={t(KIND_LABEL[kind])}>
      {n}
    </td>
  );
}

function CountsRow({ source, c }: { source: DashboardSource; c: UnitCounts }) {
  const { t } = useI18n();
  return (
    <tr>
      <th scope="row">
        <span className="dot" data-source={source} />
        {t(SOURCE_LABEL[source])}
      </th>
      <Count n={c.locked} kind="locked" />
      <Count n={c.settled} kind="settled" />
      <Count n={c.expired} kind="expired" />
      <Count n={c.returned} kind="returned" />
    </tr>
  );
}

/** One square per settlement unit (1 RLUSD): its colour is the donor, its mark is what happened. */
function Units({ escrows }: { escrows: DashboardEscrow[] }) {
  const { t } = useI18n();
  const n = (f: (e: DashboardEscrow) => boolean) => escrows.filter(f).length;
  const summary = t("{total} 単位（県 {pref}、支援団体 {ngo}、給付 {paid}、返還 {back}）", {
    total: escrows.length,
    pref: n((e) => e.source === "prefecture"),
    ngo: n((e) => e.source === "ngo"),
    paid: n((e) => e.status === "finished"),
    back: n((e) => e.status === "cancelled"),
  });
  return (
    <div className="units" role="img" aria-label={summary}>
      {escrows.map((e) => (
        <span
          key={e.createTxHash}
          className="unit"
          data-source={e.source}
          data-state={e.status}
          title={`${t(SOURCE_LABEL[e.source])} / ${t(STATE_LABEL[e.status])}`}
        />
      ))}
    </div>
  );
}

export function Dashboard() {
  const { t } = useI18n();
  const [data, setData] = useState<DashboardData>();
  const [message, setMessage] = useState<string>();

  // biome-ignore lint/correctness/useExhaustiveDependencies: the poll must not restart when the language changes
  const refresh = useCallback(async () => {
    try {
      setData(await getDashboard(apiBase));
      setMessage(undefined);
    } catch (e) {
      setMessage(
        e instanceof ApiRequestError && e.status === 503
          ? t("API に XRPL のウォレットが設定されていないため、資金の追跡は無効です")
          : t("ダッシュボードを取得できません"),
      );
    }
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 5000);
    return () => clearInterval(timer);
  }, [refresh]);

  async function expire() {
    try {
      const { due } = await runExpiry(apiBase);
      setMessage(t("期限切れの {due} 単位の返還を開始しました", { due }));
      setTimeout(refresh, 3000);
    } catch {
      setMessage(t("返還を開始できません"));
    }
  }

  return (
    <section className="sheet sheet--wide">
      <div className="sheet__head">
        <span className="sheet__no" aria-hidden="true">
          2
        </span>
        <h2>{t("台帳（拠出元別、1 単位 = 1 RLUSD）")}</h2>
        <span className="sheet__where">{t("台帳（XRPL）")}</span>
      </div>
      <p className="sheet__sub">
        {t(
          "県と支援団体の拠出が、誰の分として、いつ給付され、いつ戻ったか。取引ハッシュから、台帳で確かめられる。",
        )}
      </p>

      <div className="stack">
        <div className="ticket-actions">
          <button type="button" className="ghost danger" onClick={expire}>
            {t("期限切れの未使用分を返還する")}
          </button>
          <span className="hint">{t("毎分、自動でも返還されます。")}</span>
          <ul className="legend" aria-label={t("凡例")}>
            <li>
              <span className="dot" data-source="prefecture" />
              {t("県")}
            </li>
            <li>
              <span className="dot" data-source="ngo" />
              {t("支援団体")}
            </li>
            <li>
              <span className="unit" data-source="prefecture" data-state="locked" />
              {t("ロック済み")}
            </li>
            <li>
              <span className="unit" data-source="prefecture" data-state="finished" />
              {t("給付")}
            </li>
            <li>
              <span className="unit" data-source="prefecture" data-state="cancelled" />
              {t("返還")}
            </li>
          </ul>
        </div>
        {message && (
          <p className="note" role="status">
            {message}
          </p>
        )}

        {data && (
          <>
            <table className="ledger">
              <thead>
                <tr>
                  <th>{t("拠出元")}</th>
                  <th>{t("配分済み（未使用）")}</th>
                  <th>{t("給付（店へ精算）")}</th>
                  <th>{t("失効（返還待ち）")}</th>
                  <th>{t("返還済み")}</th>
                </tr>
              </thead>
              <tbody>
                {(Object.keys(SOURCE_LABEL) as DashboardSource[]).map((s) => (
                  <CountsRow key={s} source={s} c={data.totals[s]} />
                ))}
              </tbody>
            </table>

            {data.tickets.length === 0 && (
              <p className="empty">{t("まだ支援パスは発行されていません。")}</p>
            )}
            <div className="tickets">
              {data.tickets.map((x) => (
                <article key={x.ticketId} className="entry">
                  <div className="entry__head">
                    <b>
                      {x.zoneId} / {x.amount} RLUSD ({x.tier})
                    </b>
                    <span className="entry__funding" data-funding={x.funding}>
                      {t("裏付け: {state}", { state: x.funding })}
                    </span>
                  </div>
                  <Units escrows={x.escrows} />
                  <p className="entry__split">
                    {t("県 給付 {a}・返還 {b}／支援団体 給付 {c}・返還 {d}", {
                      a: x.bySource.prefecture.settled,
                      b: x.bySource.prefecture.returned,
                      c: x.bySource.ngo.settled,
                      d: x.bySource.ngo.returned,
                    })}
                  </p>
                  <p className="mono">
                    Oracle{" "}
                    <a
                      href={txUrl(x.oracleSnapshotId.split("@")[0] ?? "")}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {x.oracleSnapshotId}
                    </a>
                  </p>
                  <p className="mono">
                    {t("店舗の口座")}:{" "}
                    <a href={accountUrl(x.shop)} target="_blank" rel="noreferrer">
                      {x.shop}
                    </a>
                  </p>
                  <details>
                    <summary>{t("確定した取引（{n} 単位）", { n: x.escrows.length })}</summary>
                    <ul>
                      {x.escrows.map((e) => (
                        <li key={e.createTxHash}>
                          {t(SOURCE_LABEL[e.source])}:{" "}
                          <Hash label={t("拠出")} hash={e.createTxHash} />
                          <Hash label={t("精算")} hash={e.finishTxHash} />
                          <Hash label={t("返還")} hash={e.cancelTxHash} />
                        </li>
                      ))}
                    </ul>
                  </details>
                </article>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
