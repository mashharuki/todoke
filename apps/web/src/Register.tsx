import { useCallback, useEffect, useRef, useState } from "react";
import { ApiRequestError, getReceiptStatus, settleReceipts } from "./api-client";
import { apiBase, SHOP_STORAGE_KEY as SHOP_KEY } from "./config";
import { msg, useI18n } from "./i18n";
import { acceptPurchase, type PurchaseOutcome } from "./offline/accept-purchase";
import { fromMicro } from "./offline/amount";
import { loadPublicKey } from "./offline/key-cache";
import { type Receipt, RegisterStore } from "./offline/register-store";
import { syncReceipts } from "./offline/sync";
import { QrScanner } from "./QrScanner";

/** How often the register retries sending receipts that are not settled yet. */
const SYNC_INTERVAL_MS = 15_000;

const REASONS: Record<string, string> = {
  malformed: msg("パスの形式が正しくありません"),
  "bad-signature": msg("署名が正しくありません（偽造または別の発行元）"),
  "wrong-shop": msg("このパスは別の店舗向けです"),
  expired: msg("パスの有効期限が切れています"),
  "insufficient-balance": msg("残高が足りません"),
  "receipt-conflict": msg("同じ受付IDで内容が違います"),
  "invalid-amount": msg("金額が正しくありません"),
  "not-whole-unit": msg("1 RLUSD 単位の金額だけ受け付けられます（精算の最小単位）"),
};

type KeyState = { publicKey: string; source: "network" | "cache" } | "missing" | "loading";

export function Register() {
  const { t, lang } = useI18n();
  const [store, setStore] = useState<RegisterStore>();
  const [key, setKey] = useState<KeyState>("loading");
  const [shop, setShop] = useState(() => localStorage.getItem(SHOP_KEY) ?? "");
  const [token, setToken] = useState("");
  const [amount, setAmount] = useState("");
  const [outcome, setOutcome] = useState<PurchaseOutcome>();
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanned, setScanned] = useState(false);
  const [settleMessage, setSettleMessage] = useState<string>();
  // The same purchase (pass + amount) keeps one receipt ID until it succeeds, so a retry is safe.
  const pending = useRef<{ fingerprint: string; receiptId: string }>(undefined);
  const locale = lang === "ja" ? "ja-JP" : "en-GB";

  useEffect(() => {
    RegisterStore.open().then((s) => {
      setStore(s);
      s.receipts().then(setReceipts);
    });
    loadPublicKey(apiBase).then((k) => setKey(k ?? "missing"));
  }, []);

  const ready = store !== undefined && typeof key === "object" && shop !== "" && !busy;

  async function submit() {
    if (!store || typeof key !== "object") return;
    const fingerprint = `${token.trim()}|${amount}`;
    if (pending.current?.fingerprint !== fingerprint) {
      pending.current = { fingerprint, receiptId: crypto.randomUUID() };
    }
    setBusy(true);
    try {
      const result = await acceptPurchase(store, token, key.publicKey, {
        shop,
        amount,
        receiptId: pending.current.receiptId,
        now: Math.floor(Date.now() / 1000),
      });
      setOutcome(result);
      if (result.ok) {
        pending.current = undefined;
        setAmount("");
        setReceipts(await store.receipts());
      }
    } finally {
      setBusy(false);
    }
  }

  const syncing = useRef(false);

  /**
   * Sends the receipts that are not settled yet and marks the ones the ledger shows as complete.
   * Safe to run at any time and repeatedly: the server pays a receipt ID once.
   */
  // biome-ignore lint/correctness/useExhaustiveDependencies: the timer must not restart when the language changes
  const sync = useCallback(async () => {
    if (!store || syncing.current) return;
    syncing.current = true;
    try {
      const r = await syncReceipts(
        store,
        {
          settle: (list) => settleReceipts(apiBase, list),
          status: (id) => getReceiptStatus(apiBase, id),
        },
        Math.floor(Date.now() / 1000),
      );
      setReceipts(await store.receipts());
      if (r.pending === 0) return setSettleMessage(undefined);
      const waiting = r.pending - r.settled;
      const head = t("精算: {done} 件が完了、{waiting} 件が待機中", { done: r.settled, waiting });
      setSettleMessage(
        r.rejected.length > 0
          ? head +
              t("（却下 {n} 件: {list}。あとで自動で再送します）", {
                n: r.rejected.length,
                list: r.rejected.map((x) => `${x.receiptId.slice(0, 8)} ${x.reason}`).join(", "),
              })
          : head + t("。完了するまで自動で再送します"),
      );
    } catch (e) {
      setSettleMessage(
        e instanceof ApiRequestError && e.code === "unauthorized"
          ? e.message
          : t("精算拠点につながりません。つながり次第、自動で送ります"),
      );
    } finally {
      syncing.current = false;
    }
  }, [store]);

  // Send right away, whenever the browser comes back online, and then on a timer.
  useEffect(() => {
    if (!store) return;
    void sync();
    const timer = setInterval(() => void sync(), SYNC_INTERVAL_MS);
    window.addEventListener("online", sync);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", sync);
    };
  }, [store, sync]);

  const keyLabel =
    key === "loading"
      ? t("確認中")
      : key === "missing"
        ? t("未取得（一度オンラインで開いてください）")
        : key.source === "network"
          ? t("取得して端末に保存しました")
          : t("端末に保存した鍵を使用中（圏外）");
  const balance = outcome?.ok ? fromMicro(outcome.remainingMicro) : undefined;
  const reason = (code: string) => (REASONS[code] ? t(REASONS[code] as string) : code);

  return (
    <section className="sheet">
      <div className="sheet__head">
        <span className="sheet__no" aria-hidden="true">
          1
        </span>
        <h2>{t("レジ")}</h2>
        <span className="sheet__where">{t("圏外でも可")}</span>
      </div>
      <p className="sheet__sub">
        {t("パスの署名と期限は、端末の中だけで確かめる。通信がなくても、受け付けて残高を減らす。")}
      </p>

      <div className="stack">
        <div className="till">
          <div>
            <small>{t("残高（RLUSD）")}</small>
            <b>{balance ?? "—"}</b>
          </div>
          <div className="till__key">
            {t("公開鍵: {state}", { state: keyLabel })}
            <br />
            {t("受付記録 {n} 件", { n: receipts.length })}
          </div>
        </div>

        <label>
          {t("店舗のアドレス")}
          <input
            value={shop}
            onChange={(e) => {
              setShop(e.target.value.trim());
              localStorage.setItem(SHOP_KEY, e.target.value.trim());
            }}
            placeholder="r..."
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        {scanning ? (
          <QrScanner
            onScan={(text) => {
              setToken(text.trim());
              setOutcome(undefined);
              setScanned(true);
              setScanning(false);
            }}
            onClose={() => setScanning(false)}
          />
        ) : (
          <button
            type="button"
            className="block"
            onClick={() => {
              setScanned(false);
              setScanning(true);
            }}
          >
            {t("カメラで QR を読み取る")}
          </button>
        )}
        {scanned && (
          <p className="note" role="status">
            {t("QR を読み取りました。金額を入れて、受け付けてください。")}
          </p>
        )}
        <label>
          {t("支援パス（QR の文字列）")}
          <textarea
            value={token}
            onChange={(e) => setToken(e.target.value)}
            rows={3}
            placeholder={t("世帯の画面で発行したパスの文字列を、ここに貼り付けます")}
            spellCheck={false}
          />
        </label>
        <label>
          {t("支払い金額（RLUSD）")}
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal"
            placeholder={t("例: 1")}
          />
        </label>
        <button
          type="button"
          className="block"
          disabled={!ready || token.trim() === "" || amount === ""}
          onClick={submit}
        >
          {t("受け付ける")}
        </button>

        {outcome && (
          <p className="note" role="status">
            {outcome.ok
              ? (outcome.duplicate
                  ? t("受付済みです（二重には引き落としません）。")
                  : t("受け付けました。")) +
                t("残高 {balance} RLUSD", { balance: fromMicro(outcome.remainingMicro) })
              : t("受け付けできません: {reason}", { reason: reason(outcome.reason) })}
          </p>
        )}

        <h3 className="slips-title">{t("受付記録（{n} 件）", { n: receipts.length })}</h3>
        <p className="hint">
          {t(
            "受付記録は、通信できるようになると自動で精算拠点へ送られます（15 秒ごとに、完了するまで再送）。",
          )}
        </p>
        <div className="ticket-actions">
          <button
            type="button"
            className="ghost"
            disabled={receipts.length === 0}
            onClick={() => void sync()}
          >
            {t("今すぐ送る")}
          </button>
        </div>
        {settleMessage && (
          <p className="note" role="status">
            {settleMessage}
          </p>
        )}
        <ul className="slips">
          {receipts.map((r) => (
            <li key={r.receiptId} className="slip" data-settled={r.settledAt !== undefined}>
              <span>{new Date(r.acceptedAt * 1000).toLocaleString(locale)}</span>
              <span>
                <b>{fromMicro(r.amountMicro)}</b>{" "}
                {t("RLUSD （残高 {balance}）", { balance: fromMicro(r.balanceAfterMicro) })}
              </span>
              <span className="slip__state">
                {r.settledAt === undefined ? t("精算待ち") : t("✓ 精算済み")}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
