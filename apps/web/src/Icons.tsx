import type { ReactNode } from "react";

/** The mark: a drop of water that has arrived (the check), inside a seal ring. */
export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" aria-hidden="true" focusable="false">
      <circle cx="256" cy="256" r="228" fill="#f3eee3" stroke="#c8321e" strokeWidth="24" />
      <circle cx="256" cy="256" r="196" fill="none" stroke="#c8321e" strokeWidth="6" />
      <path
        d="M256 110C256 110 160 214 160 290a96 96 0 0 0 192 0C352 214 256 110 256 110Z"
        fill="#213a73"
      />
      <path
        d="M212 292l32 32 58-70"
        fill="none"
        stroke="#f3eee3"
        strokeWidth="26"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Line({ children, size }: { children: ReactNode; size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

/** The operator: a ledger. */
export function AdminIcon({ size = 28 }: { size?: number }) {
  return (
    <Line size={size}>
      <rect x="9" y="6" width="30" height="36" rx="2" />
      <path d="M16 16h16M16 24h16M16 32h9" />
    </Line>
  );
}

/** The household: a home. */
export function HouseholdIcon({ size = 28 }: { size?: number }) {
  return (
    <Line size={size}>
      <path d="M6 24 24 8l18 16M12 21v19h24V21M20 40V29h8v11" />
    </Line>
  );
}

/** The shop: a storefront. */
export function ShopIcon({ size = 28 }: { size?: number }) {
  return (
    <Line size={size}>
      <path d="M6 18 10 8h28l4 10M6 18v3a6 6 0 0 0 12 0 6 6 0 0 0 12 0 6 6 0 0 0 12 0v-3M10 27v13h28V27M20 40v-8h8v8" />
    </Line>
  );
}
