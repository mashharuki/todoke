import type { TicketPayload } from "@todoke/shared";
import { PKPass } from "passkit-generator";
import { PASS_IMAGES } from "./images";

/**
 * Apple Wallet needs a pass signed with the developer's own Pass Type ID certificate (Apple
 * Developer Program). Everything here is configuration the operator supplies; nothing is bundled.
 */
export type ApplePassConfig = {
  passTypeIdentifier: string;
  teamIdentifier: string;
  organizationName: string;
  certificates: {
    /** Apple's WWDR intermediate certificate (PEM). */
    wwdr: string;
    /** The Pass Type ID certificate (PEM). */
    signerCert: string;
    /** Its private key (PEM). */
    signerKey: string;
    signerKeyPassphrase?: string;
  };
};

type Env = Record<string, string | undefined>;

/** PEM text as is, or base64 of PEM text (a single-line value fits an environment variable). */
const pem = (value: string): string =>
  value.includes("-----BEGIN") ? value : Buffer.from(value, "base64").toString("utf8");

/**
 * Reads the signing setup from the environment. Returns undefined unless every part is set, so
 * the API runs without Wallet support (the endpoint then answers `wallet_not_configured`).
 */
export function loadApplePassConfig(env: Env): ApplePassConfig | undefined {
  const passTypeIdentifier = env.APPLE_PASS_TYPE_ID;
  const teamIdentifier = env.APPLE_TEAM_ID;
  const wwdr = env.APPLE_WWDR_CERT;
  const signerCert = env.APPLE_PASS_CERT;
  const signerKey = env.APPLE_PASS_KEY;
  if (!passTypeIdentifier || !teamIdentifier || !wwdr || !signerCert || !signerKey) {
    return undefined;
  }
  return {
    passTypeIdentifier,
    teamIdentifier,
    organizationName: env.APPLE_PASS_ORGANIZATION || "Todoke",
    certificates: {
      wwdr: pem(wwdr),
      signerCert: pem(signerCert),
      signerKey: pem(signerKey),
      ...(env.APPLE_PASS_KEY_PASSPHRASE && { signerKeyPassphrase: env.APPLE_PASS_KEY_PASSPHRASE }),
    },
  };
}

const TIER_LABEL = { basic: "基本給付", upper: "上乗せ給付" } as const;

/** The pass as the shop's register reads it: a QR carrying the same signed token as the screen. */
export function buildApplePass(
  payload: TicketPayload,
  token: string,
  config: ApplePassConfig,
): Buffer {
  const passJson = {
    formatVersion: 1,
    passTypeIdentifier: config.passTypeIdentifier,
    teamIdentifier: config.teamIdentifier,
    organizationName: config.organizationName,
    // Wallet keeps one pass per (type, serial number): the same ticket added twice stays one.
    serialNumber: payload.ticketId,
    description: "Todoke 支援パス",
    logoText: "Todoke",
    backgroundColor: "rgb(33, 58, 115)",
    foregroundColor: "rgb(243, 238, 227)",
    labelColor: "rgb(243, 238, 227)",
    expirationDate: new Date(payload.expiresAt * 1000).toISOString(),
    // The token is ASCII (base64url and a dot), so the QR carries it byte for byte.
    barcodes: [
      {
        format: "PKBarcodeFormatQR",
        message: token,
        messageEncoding: "iso-8859-1",
        altText: payload.ticketId.slice(0, 8),
      },
    ],
    storeCard: {
      primaryFields: [{ key: "amount", label: "額面（RLUSD）", value: Number(payload.amount) }],
      secondaryFields: [
        { key: "zone", label: "ゾーン", value: payload.zoneId },
        { key: "tier", label: "区分", value: TIER_LABEL[payload.tier] },
      ],
      auxiliaryFields: [
        {
          key: "expires",
          label: "有効期限",
          value: new Date(payload.expiresAt * 1000).toISOString(),
          dateStyle: "PKDateStyleMedium",
          timeStyle: "PKDateStyleShort",
        },
      ],
      backFields: [
        { key: "shop", label: "使える店（XRPL アドレス）", value: payload.shop },
        { key: "ticketId", label: "パス ID", value: payload.ticketId },
        { key: "oracle", label: "裏付けの観測（Oracle）", value: payload.oracleSnapshotId },
        {
          key: "note",
          label: "ご利用について",
          value:
            "店のレジでこの QR を読み取ってもらいます。圏外でも使えます。この画面の残高は、使っても更新されません（残高は店のレジが管理します）。XRPL Testnet のデモです。",
        },
      ],
    },
  };

  const pass = new PKPass(
    { "pass.json": Buffer.from(JSON.stringify(passJson)), ...PASS_IMAGES },
    config.certificates,
  );
  return pass.getAsBuffer();
}
