import type { TicketPayload } from "@todoke/shared";
import { useEffect, useState } from "react";
import { getWalletSupport } from "./api-client";
import { apiBase } from "./config";
import { accountUrl } from "./explorer";
import { msg, useI18n } from "./i18n";
import { QrCode } from "./QrCode";

const TIER_LABEL: Record<TicketPayload["tier"], string> = {
  basic: msg("基本"),
  upper: msg("上乗せ"),
};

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
  const { t, lang } = useI18n();
  const left = useSecondsLeft(payload.expiresAt);
  const expired = left === 0;
  const low = !expired && left <= 30;
  const [copied, setCopied] = useState(false);
  const [wallet, setWallet] = useState(false);
  const locale = lang === "ja" ? "ja-JP" : "en-GB";
  const expiry = new Date(payload.expiresAt * 1000).toLocaleString(locale);

  useEffect(() => {
    let cancelled = false;
    getWalletSupport(apiBase).then((apple) => !cancelled && setWallet(apple));
    return () => {
      cancelled = true;
    };
  }, []);

  async function copy() {
    await navigator.clipboard.writeText(token);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  return (
    <div className="stack">
      <div className="ticket" data-tier={payload.tier} data-expired={expired}>
        <div className="ticket__main">
          <div className="ticket__kicker">{t("配給券 ／ TODOKE PASS")}</div>
          <div className="ticket__amount">
            <b>{payload.amount}</b>
            <span>RLUSD</span>
          </div>
          <dl>
            <dt>{t("ゾーン")}</dt>
            <dd>{payload.zoneId}</dd>
            <dt>{t("使える店")}</dt>
            <dd>
              <a href={accountUrl(payload.shop)} target="_blank" rel="noreferrer">
                {payload.shop}
              </a>
            </dd>
            <dt>{t("有効期限")}</dt>
            <dd>{expiry}</dd>
          </dl>
        </div>
        <div className="ticket__stub">
          <div>
            <small>{expired ? t("期限切れ") : low ? t("あとわずか") : t("残り")}</small>
            <span className="ticket__clock" data-low={low}>
              {clock(left)}
            </span>
          </div>
        </div>
        <div className="stamp" aria-hidden="true">
          {expired ? (
            <>
              {t("失効")}
              <br />
              {t("返還へ")}
            </>
          ) : (
            <>
              {t(TIER_LABEL[payload.tier])}
              <br />
              {t("給付")}
            </>
          )}
        </div>
      </div>
      <p className="hint">
        {t("発行しました: {amount} RLUSD（{tier}）／有効期限 {expiry}", {
          amount: payload.amount,
          tier: payload.tier,
          expiry,
        })}
      </p>
      <div className="qrcard" data-expired={expired}>
        <QrCode value={token} label={t("店のレジで読み取るための、支援パスの QR コード")} />
        <p className="hint">
          {t("店のレジで、この QR を読み取ってもらいます。圏外でも使えます。")}
        </p>
      </div>
      <div className="ticket-actions">
        <button type="button" className="ghost" onClick={copy}>
          {t("コピー")}
        </button>
        {wallet && (
          // A plain form post: the browser itself opens the response, which is what makes
          // iPhone Safari offer "Add to Apple Wallet" (a fetched blob does not).
          <form method="post" action={`${apiBase}/api/demo/passes/apple`}>
            <input type="hidden" name="token" value={token} />
            <button type="submit" className="ghost" disabled={expired}>
              {t("Apple ウォレットに追加")}
            </button>
          </form>
        )}
        {copied && (
          <span className="copied" role="status">
            {t("コピーしました")}
          </span>
        )}
      </div>
      {wallet && (
        <p className="hint">{t("ウォレットへの追加は、iPhone の Safari で開いてください。")}</p>
      )}
      <details>
        <summary>{t("QR の中身（文字列）を見る")}</summary>
        <textarea readOnly rows={4} value={token} spellCheck={false} />
      </details>
    </div>
  );
}
