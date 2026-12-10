import { Lism, Stack, Text } from "lism-css/react";
import { useEffect, useRef, useState } from "react";
import { settleReceipts } from "./api-client";
import { apiBase, SHOP_STORAGE_KEY as SHOP_KEY } from "./config";
import { acceptPurchase, type PurchaseOutcome } from "./offline/accept-purchase";
import { fromMicro } from "./offline/amount";
import { loadPublicKey } from "./offline/key-cache";
import { type Receipt, RegisterStore } from "./offline/register-store";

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

  /** Recovery: send every receipt to the settlement site. Safe to repeat (one payment per receipt). */
  async function settle() {
    try {
      const r = await settleReceipts(
        apiBase,
        receipts.map((x) => ({
          receiptId: x.receiptId,
          ticketId: x.ticketId,
          amount: fromMicro(x.amountMicro),
        })),
      );
      setSettleMessage(
        `精算を受け付けました: 新規 ${r.accepted.length} 件／再開 ${r.resumed.length} 件／` +
          `精算済み ${r.alreadySettled.length} 件／却下 ${r.rejected.length} 件` +
          (r.rejected.length > 0
            ? `（${r.rejected.map((x) => `${x.receiptId.slice(0, 8)}: ${x.reason}`).join(", ")}）`
            : ""),
      );
    } catch {
      setSettleMessage("精算拠点に接続できません。つながる場所でもう一度送ってください");
    }
  }

  return (
    <Stack g="20">
      <Lism as="h2" fz="2xl">
        レジ（圏外でも受付できます）
      </Lism>
      <Text>
        公開鍵:{" "}
        {key === "loading"
          ? "確認中"
          : key === "missing"
            ? "未取得（一度オンラインで開いてください）"
            : key.source === "network"
              ? "取得して端末に保存しました"
              : "端末に保存した鍵を使用中（圏外）"}
      </Text>
      <label>
        店舗のアドレス
        <input
          value={shop}
          onChange={(e) => {
            setShop(e.target.value.trim());
            localStorage.setItem(SHOP_KEY, e.target.value.trim());
          }}
          placeholder="r..."
          style={{ display: "block", width: "100%" }}
        />
      </label>
      <label>
        支援パス（QR の文字列）
        <textarea
          value={token}
          onChange={(e) => setToken(e.target.value)}
          rows={3}
          style={{ display: "block", width: "100%" }}
        />
      </label>
      <label>
        支払い金額（RLUSD）
        <input
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          inputMode="decimal"
          style={{ display: "block", width: "100%" }}
        />
      </label>
      <button
        type="button"
        disabled={!ready || token.trim() === "" || amount === ""}
        onClick={submit}
      >
        受け付ける
      </button>

      {outcome && (
        <Text role="status">
          {outcome.ok
            ? `${outcome.duplicate ? "受付済みです（二重には引き落としません）。" : "受け付けました。"}` +
              `残高 ${fromMicro(outcome.remainingMicro)} RLUSD`
            : `受け付けできません: ${REASONS[outcome.reason] ?? outcome.reason}`}
        </Text>
      )}

      <Lism as="h3" fz="xl">
        受付記録（{receipts.length} 件）
      </Lism>
      <button type="button" disabled={receipts.length === 0} onClick={settle}>
        受付記録を精算拠点へ送る（復旧後）
      </button>
      {settleMessage && <Text role="status">{settleMessage}</Text>}
      <Stack as="ul" g="10">
        {receipts.map((r) => (
          <li key={r.receiptId}>
            {new Date(r.acceptedAt * 1000).toLocaleString("ja-JP")}　{fromMicro(r.amountMicro)}{" "}
            RLUSD （残高 {fromMicro(r.balanceAfterMicro)}）
          </li>
        ))}
      </Stack>
    </Stack>
  );
}
