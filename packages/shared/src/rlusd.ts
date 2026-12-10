/**
 * Settlement unit (RLUSD). Funding is split into one Escrow per unit and an Escrow can only be
 * finished or cancelled as a whole, so the register accepts whole multiples of this unit only.
 */
export const SETTLEMENT_UNIT = 1;

/**
 * RLUSD on XRPL Testnet.
 * Source: Ripple developer docs, "RLUSD on the XRPL"
 * https://docs.ripple.com/products/stablecoin/developer-resources/rlusd-on-the-xrpl
 * Verified on the Testnet ledger on 2026-12-09: the issuer exists, issues this currency code,
 * and has lsfAllowTrustLineLocking set (required for Token Escrow).
 * Testnet RLUSD has no financial value. Never use the Mainnet issuer here.
 */
export const RLUSD_TESTNET = {
  /** 40-hex non-standard currency code for "RLUSD". */
  currency: "524C555344000000000000000000000000000000",
  issuer: "rpcFL7MzZvGYFCihoUx9nrhhgAp4nSDdvG",
  /** Testnet RLUSD faucet (requires an existing trust line to the issuer). */
  faucetUrl: "https://tryrlusd.com/",
} as const;
