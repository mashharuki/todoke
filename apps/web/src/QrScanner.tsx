import { useEffect, useRef, useState } from "react";
import { useI18n } from "./i18n";
import { decodeQr } from "./offline/qr";

/** The browser's built-in detector (Chrome, Android, recent Safari). jsQR covers the rest. */
type NativeDetector = { detect: (image: CanvasImageSource) => Promise<{ rawValue: string }[]> };
declare global {
  interface Window {
    BarcodeDetector?: new (options: { formats: string[] }) => NativeDetector;
  }
}

const FRAME_INTERVAL_MS = 120;

type Phase = "starting" | "scanning" | "denied" | "unavailable";

/**
 * The register's camera: reads a pass QR and hands the text to `onScan` (then stops the camera).
 * Needs a secure page (HTTPS or localhost). Everything stays on the device: frames are decoded
 * here and never uploaded, and this works with no network once the page is loaded.
 */
export function QrScanner({
  onScan,
  onClose,
}: {
  onScan: (text: string) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const video = useRef<HTMLVideoElement>(null);
  const [phase, setPhase] = useState<Phase>("starting");

  // biome-ignore lint/correctness/useExhaustiveDependencies: start the camera once; the callbacks are read at scan time
  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const canvas = document.createElement("canvas");
    const native = window.BarcodeDetector && new window.BarcodeDetector({ formats: ["qr_code"] });

    async function read(el: HTMLVideoElement): Promise<string | undefined> {
      if (native) {
        const found = await native.detect(el).catch(() => []);
        if (found[0]) return found[0].rawValue;
      }
      // jsQR on a downscaled frame: fast enough on a phone, and plenty for a screen QR.
      const scale = Math.min(1, 720 / el.videoWidth);
      canvas.width = Math.round(el.videoWidth * scale);
      canvas.height = Math.round(el.videoHeight * scale);
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return undefined;
      ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
      const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
      return decodeQr(frame.data, frame.width, frame.height);
    }

    async function tick(el: HTMLVideoElement) {
      if (stopped) return;
      if (el.readyState >= el.HAVE_CURRENT_DATA && el.videoWidth > 0) {
        const text = await read(el);
        if (text && !stopped) {
          stopped = true;
          onScan(text);
          return;
        }
      }
      timer = setTimeout(() => void tick(el), FRAME_INTERVAL_MS);
    }

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) return setPhase("unavailable");
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
      } catch (e) {
        return setPhase(
          e instanceof DOMException && e.name === "NotAllowedError" ? "denied" : "unavailable",
        );
      }
      const el = video.current;
      if (stopped || !el) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      el.srcObject = stream;
      await el.play().catch(() => undefined);
      setPhase("scanning");
      void tick(el);
    }

    void start();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      for (const track of stream?.getTracks() ?? []) track.stop();
    };
  }, []);

  return (
    <div className="scanner">
      <video ref={video} className="scanner__video" playsInline muted />
      {phase === "scanning" && <div className="scanner__frame" aria-hidden="true" />}
      <p className="hint" role="status">
        {phase === "starting" && t("カメラを起動しています…")}
        {phase === "scanning" && t("世帯の画面の QR を、枠の中に映してください")}
        {phase === "denied" &&
          t(
            "カメラの使用が許可されていません。ブラウザの設定で許可するか、文字列を貼り付けてください",
          )}
        {phase === "unavailable" &&
          t(
            "この端末ではカメラを使えません（HTTPS のページが必要です）。文字列を貼り付けてください",
          )}
      </p>
      <button type="button" className="ghost" onClick={onClose}>
        {t("カメラを閉じる")}
      </button>
    </div>
  );
}
