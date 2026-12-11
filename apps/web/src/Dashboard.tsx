import type {
  Dashboard as DashboardData,
  DashboardEscrow,
  DashboardSource,
  UnitCounts,
} from "@todoke/shared";
import { useCallback, useEffect, useState } from "react";
import { ApiRequestError, getDashboard, runExpiry } from "./api-client";
import { apiBase } from "./config";

const SOURCE_LABEL: Record<DashboardSource, string> = { prefecture: "県", ngo: "支援団体" };
const STATE_LABEL: Record<DashboardEscrow["status"], string> = {
  creating: "作成中",
  locked: "ロック済み（未使用）",
  assigned: "精算中",
  finished: "給付（店へ精算）",
  cancelled: "返還済み",
};
const EXPLORER = "https://testnet.xrpl.org/transactions/";

function Hash({ label, hash }: { label: string; hash: string | undefined }) {
  if (!hash) return null;
  return (
    <>
      {label}{" "}
      <a href={`${EXPLORER}${hash}`} target="_blank" rel="noreferrer" title={hash}>
        {hash.slice(0, 10)}…
      </a>{" "}
    </>
  );
}

const KIND_LABEL: Record<keyof UnitCounts, string> = {
  locked: "未使用",
  settled: "給付",
  expired: "失効",
  returned: "返還済み",
};

function Count({ n, kind }: { n: number; kind: keyof UnitCounts }) {
  return (
    <td data-kind={kind} data-zero={n === 0} data-label={KIND_LABEL[kind]}>
      {n}
    </td>
  );
}

function CountsRow({ source, c }: { source: DashboardSource; c: UnitCounts }) {
  return (
    <tr>
      <th scope="row">
        <span className="dot" data-source={source} />
        {SOURCE_LABEL[source]}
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
  const n = (f: (e: DashboardEscrow) => boolean) => escrows.filter(f).length;
  const summary =
    `${escrows.length} 単位（県 ${n((e) => e.source === "prefecture")}、` +
    `支援団体 ${n((e) => e.source === "ngo")}、給付 ${n((e) => e.status === "finished")}、` +
    `返還 ${n((e) => e.status === "cancelled")}）`;
  return (
    <div className="units" role="img" aria-label={summary}>
      {escrows.map((e) => (
        <span
          key={e.createTxHash}
          className="unit"
          data-source={e.source}
          data-state={e.status}
          title={`${SOURCE_LABEL[e.source]}／${STATE_LABEL[e.status]}`}
        />
      ))}
    </div>
  );
}

export function Dashboard() {
  const [data, setData] = useState<DashboardData>();
  const [message, setMessage] = useState<string>();

  const refresh = useCallback(async () => {
    try {
      setData(await getDashboard(apiBase));
      setMessage(undefined);
    } catch (e) {
      setMessage(
        e instanceof ApiRequestError && e.status === 503
          ? "API に XRPL のウォレットが設定されていないため、資金の追跡は無効です"
          : "ダッシュボードを取得できません",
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
      setMessage(`期限切れの ${due} 単位の返還を開始しました`);
      setTimeout(refresh, 3000);
    } catch {
      setMessage("返還を開始できません");
    }
  }

  return (
    <section className="sheet sheet--wide" id="p3">
      <div className="sheet__head">
        <span className="sheet__no" aria-hidden="true">
          参
        </span>
        <h2>ダッシュボード（拠出元別、1 単位 = 1 RLUSD）</h2>
        <span className="sheet__where">台帳（XRPL）</span>
      </div>
      <p className="sheet__sub">
        県と支援団体の拠出が、誰の分として、いつ給付され、いつ戻ったか。取引ハッシュから、台帳で確かめられる。
      </p>

      <div className="stack">
        <div className="ticket-actions">
          <button type="button" className="ghost danger" onClick={expire}>
            期限切れの未使用分を返還する
          </button>
          <span className="hint">毎分、自動でも返還されます。</span>
          <ul className="legend" aria-label="凡例">
            <li>
              <span className="dot" data-source="prefecture" />県
            </li>
            <li>
              <span className="dot" data-source="ngo" />
              支援団体
            </li>
            <li>
              <span className="unit" data-source="prefecture" data-state="locked" />
              ロック済み
            </li>
            <li>
              <span className="unit" data-source="prefecture" data-state="finished" />
              給付
            </li>
            <li>
              <span className="unit" data-source="prefecture" data-state="cancelled" />
              返還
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
                  <th>拠出元</th>
                  <th>配分済み（未使用）</th>
                  <th>給付（店へ精算）</th>
                  <th>失効（返還待ち）</th>
                  <th>返還済み</th>
                </tr>
              </thead>
              <tbody>
                {(Object.keys(SOURCE_LABEL) as DashboardSource[]).map((s) => (
                  <CountsRow key={s} source={s} c={data.totals[s]} />
                ))}
              </tbody>
            </table>

            {data.tickets.length === 0 && (
              <p className="empty">まだ支援パスは発行されていません。</p>
            )}
            <div className="tickets">
              {data.tickets.map((t) => (
                <article key={t.ticketId} className="entry">
                  <div className="entry__head">
                    <b>
                      {t.zoneId}／{t.amount} RLUSD（{t.tier}）
                    </b>
                    <span className="entry__funding" data-funding={t.funding}>
                      裏付け: {t.funding}
                    </span>
                  </div>
                  <Units escrows={t.escrows} />
                  <p className="entry__split">
                    県 給付 {t.bySource.prefecture.settled}・返還 {t.bySource.prefecture.returned}
                    ／支援団体 給付 {t.bySource.ngo.settled}・返還 {t.bySource.ngo.returned}
                  </p>
                  <p className="mono">Oracle {t.oracleSnapshotId}</p>
                  <details>
                    <summary>確定した取引（{t.escrows.length} 単位）</summary>
                    <ul>
                      {t.escrows.map((e) => (
                        <li key={e.createTxHash}>
                          {SOURCE_LABEL[e.source]}: <Hash label="拠出" hash={e.createTxHash} />
                          <Hash label="精算" hash={e.finishTxHash} />
                          <Hash label="返還" hash={e.cancelTxHash} />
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
