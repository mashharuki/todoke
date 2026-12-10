import type { Dashboard as DashboardData, DashboardSource, UnitCounts } from "@todoke/shared";
import { Lism, Stack, Text } from "lism-css/react";
import { useCallback, useEffect, useState } from "react";
import { ApiRequestError, getDashboard, runExpiry } from "./api-client";
import { apiBase } from "./config";

const SOURCE_LABEL: Record<DashboardSource, string> = { prefecture: "県", ngo: "支援団体" };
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

function CountsRow({ label, c }: { label: string; c: UnitCounts }) {
  return (
    <tr>
      <th scope="row">{label}</th>
      <td>{c.locked}</td>
      <td>{c.settled}</td>
      <td>{c.expired}</td>
      <td>{c.returned}</td>
    </tr>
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
    <Stack g="20">
      <Lism as="h2" fz="2xl">
        ダッシュボード（拠出元別、1 単位 = 1 RLUSD）
      </Lism>
      <button type="button" onClick={expire}>
        期限切れの未使用分を返還する
      </button>
      {message && <Text role="status">{message}</Text>}

      {data && (
        <>
          <table>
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
                <CountsRow key={s} label={SOURCE_LABEL[s]} c={data.totals[s]} />
              ))}
            </tbody>
          </table>

          {data.tickets.length === 0 && <Text>まだ支援パスは発行されていません。</Text>}
          {data.tickets.map((t) => (
            <Stack key={t.ticketId} g="10">
              <Text>
                {t.zoneId}／{t.amount} RLUSD（{t.tier}）／裏付け: {t.funding}／Oracle{" "}
                {t.oracleSnapshotId}
              </Text>
              <Text>
                県 給付 {t.bySource.prefecture.settled}・返還 {t.bySource.prefecture.returned}
                ／支援団体 給付 {t.bySource.ngo.settled}・返還 {t.bySource.ngo.returned}
              </Text>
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
            </Stack>
          ))}
        </>
      )}
    </Stack>
  );
}
