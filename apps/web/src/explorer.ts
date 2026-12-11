/** The XRPL Testnet explorer: every transaction and account the app shows links to it. */
const BASE = "https://testnet.xrpl.org";

export const txUrl = (hash: string): string => `${BASE}/transactions/${hash}`;
export const accountUrl = (address: string): string => `${BASE}/accounts/${address}`;
