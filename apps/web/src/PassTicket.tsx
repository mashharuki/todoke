import type { TicketPayload } from "@todoke/shared";
import { useEffect, useState } from "react";

const TIER_LABEL: Record<TicketPayload["tier"], string> = { basic: "基本", upper: "上乗せ" };

/** Seconds left until `expiresAt` (unix seconds), updated every second. */
function useSecondsLeft(expiresAt: number): number {
  const [left, setLeft] = useState(() => Math.max(0, expiresAt - Math.floor(Date.now() / 1000)));
  useEffect(() => {
    const tick = () => setLeft(Math.max(0, expiresAt - Math.floor(Date.now() / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [expiresAt]);
  return left;
}

function clock(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** The issued pass, shown as a perforated ration ticket with a live countdown to its expiry. */
export function PassTicket({ token, payload }: { token: string; payload: TicketPayload }) {
  const left = useSecondsLeft(payload.expiresAt);
  const expired = left === 0;
  const low = !expired && left <= 30;
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(token);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  return (
    <div className="stack">
      <div className="ticket" data-tier={payload.tier} data-expired={expired}>
        <div className="ticket__main">
          <div className="ticket__kicker">配給券 ／ TODOKE PASS</div>
          <div className="ticket__amount">
            <b>{payload.amount}</b>
            <span>RLUSD</span>
          </div>
          <dl>
            <dt>ゾーン</dt>
            <dd>{payload.zoneId}</dd>
            <dt>使える店</dt>
            <dd>{payload.shop}</dd>
            <dt>有効期限</dt>
            <dd>{new Date(payload.expiresAt * 1000).toLocaleString("ja-JP")}</dd>
          </dl>
        </div>
        <div className="ticket__stub">
          <div>
            <small>{expired ? "期限切れ" : low ? "あとわずか" : "残り"}</small>
            <span className="ticket__clock" data-low={low}>
              {clock(left)}
            </span>
          </div>
        </div>
        <div className="stamp" aria-hidden="true">
          {expired ? (
            <>
              失効
              <br />
              返還へ
            </>
          ) : (
            <>
              {TIER_LABEL[payload.tier]}
              <br />
              給付
            </>
          )}
        </div>
      </div>
      <p className="hint">
        発行しました: {payload.amount} RLUSD（{payload.tier}）／有効期限{" "}
        {new Date(payload.expiresAt * 1000).toLocaleString("ja-JP")}
      </p>
      <div className="ticket-actions">
        <button type="button" className="ghost" onClick={copy}>
          コピー
        </button>
        <span className="hint">→ 弐のレジの「支援パス」欄に貼り付けます。</span>
        {copied && (
          <span className="copied" role="status">
            コピーしました
          </span>
        )}
      </div>
      <details>
        <summary>QR の中身（文字列）を見る</summary>
        <p className="hint">QR 画像は未実装です。この文字列が、QR の中身にあたります。</p>
        <textarea readOnly rows={4} value={token} spellCheck={false} />
      </details>
    </div>
  );
}
