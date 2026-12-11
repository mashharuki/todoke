import { useCallback, useEffect, useRef, useState } from "react";
import { ApiRequestError, getReceiptStatus, settleReceipts } from "./api-client";
import { apiBase, SHOP_STORAGE_KEY as SHOP_KEY } from "./config";
import { acceptPurchase, type PurchaseOutcome } from "./offline/accept-purchase";
import { fromMicro } from "./offline/amount";
import { loadPublicKey } from "./offline/key-cache";
import { type Receipt, RegisterStore } from "./offline/register-store";
import { syncReceipts } from "./offline/sync";

/** How often the register retries sending receipts that are not settled yet. */
const SYNC_INTERVAL_MS = 15_000;

const REASONS: Record<string, string> = {
  malformed: "パスの形式が正しくありません",
  "bad-signature": "署名が正しくありません（偽造または別の発行元）",
  "wrong-shop": "このパスは別の店舗向けです",
  expired: "パスの有効期限が切れています",
  "insufficient-balance": "残高が足りません",
  "receipt-conflict": "同じ受付IDで内容が違います",
  "invalid-amount": "金額が正しくありません",
  "not-whole-unit": "1 RLUSD 単位の金額だけ受け付けられます（精算の最小単位）",
};

type KeyState = { publicKey: string; source: "network" | "cache" } | "missing" | "loading";

export function Register() {
  const [store, setStore] = useState<RegisterStore>();
  const [key, setKey] = useState<KeyState>("loading");
  const [shop, setShop] = useState(() => localStorage.getItem(SHOP_KEY) ?? "");
  const [token, setToken] = useState("");
  const [amount, setAmount] = useState("");
  const [outcome, setOutcome] = useState<PurchaseOutcome>();
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [busy, setBusy] = useState(false);
  const [settleMessage, setSettleMessage] = useState<string>();
  // The same purchase (pass + amount) keeps one receipt ID until it succeeds, so a retry is safe.
  const pending = useRef<{ fingerprint: string; receiptId: string }>(undefined);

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
      setSettleMessage(
        `精算: ${r.settled} 件が完了、${waiting} 件が待機中` +
          (r.rejected.length > 0
            ? `（却下 ${r.rejected.length} 件: ${r.rejected.map((x) => `${x.receiptId.slice(0, 8)} ${x.reason}`).join(", ")}。あとで自動で再送します）`
            : "。完了するまで自動で再送します"),
      );
    } catch (e) {
      setSettleMessage(
        e instanceof ApiRequestError && e.code === "unauthorized"
          ? e.message
          : "精算拠点につながりません。つながり次第、自動で送ります",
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
      ? "確認中"
      : key === "missing"
        ? "未取得（一度オンラインで開いてください）"
        : key.source === "network"
          ? "取得して端末に保存しました"
          : "端末に保存した鍵を使用中（圏外）";
  const balance = outcome?.ok ? fromMicro(outcome.remainingMicro) : undefined;

  return (
    <section className="sheet" id="p2">
      <div className="sheet__head">
        <span className="sheet__no" aria-hidden="true">
          弐
        </span>
        <h2>レジ</h2>
        <span className="sheet__where">圏外でも可</span>
      </div>
      <p className="sheet__sub">
        パスの署名と期限は、端末の中だけで確かめる。通信がなくても、受け付けて残高を減らす。
      </p>

      <div className="stack">
        <div className="till">
          <div>
            <small>残高（RLUSD）</small>
            <b>{balance ?? "—"}</b>
          </div>
          <div className="till__key">
            公開鍵: {keyLabel}
            <br />
            受付記録 {receipts.length} 件
          </div>
        </div>

        <label>
          店舗のアドレス
          <input
            value={shop}
            onChange={(e) => {
              setShop(e.target.value.trim());
              localStorage.setItem(SHOP_KEY, e.target.value.trim());
            }}
            placeholder="r..."
          />
        </label>
        <label>
          支援パス（QR の文字列）
          <textarea
            value={token}
            onChange={(e) => setToken(e.target.value)}
            rows={3}
            placeholder="壱で発行したパスの文字列を、ここに貼り付けます"
            spellCheck={false}
          />
        </label>
        <label>
          支払い金額（RLUSD）
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal"
            placeholder="例: 1"
          />
        </label>
        <button
          type="button"
          className="block"
          disabled={!ready || token.trim() === "" || amount === ""}
          onClick={submit}
        >
          受け付ける
        </button>

        {outcome && (
          <p className="note" role="status">
            {outcome.ok
              ? `${outcome.duplicate ? "受付済みです（二重には引き落としません）。" : "受け付けました。"}` +
                `残高 ${fromMicro(outcome.remainingMicro)} RLUSD`
              : `受け付けできません: ${REASONS[outcome.reason] ?? outcome.reason}`}
          </p>
        )}

        <h3 className="slips-title">受付記録（{receipts.length} 件）</h3>
        <p className="hint">
          受付記録は、通信できるようになると自動で精算拠点へ送られます（15
          秒ごとに、完了するまで再送）。
        </p>
        <div className="ticket-actions">
          <button
            type="button"
            className="ghost"
            disabled={receipts.length === 0}
            onClick={() => void sync()}
          >
            今すぐ送る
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
              <span>{new Date(r.acceptedAt * 1000).toLocaleString("ja-JP")}</span>
              <span>
                <b>{fromMicro(r.amountMicro)}</b> RLUSD （残高 {fromMicro(r.balanceAfterMicro)}）
              </span>
              <span className="slip__state">
                {r.settledAt === undefined ? "精算待ち" : "✓ 精算済み"}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
