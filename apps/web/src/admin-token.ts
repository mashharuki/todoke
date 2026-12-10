const KEY = "todoke.adminToken";

/**
 * The operator's credential for write requests. It is typed in by the operator and kept for this
 * browser tab only (sessionStorage), never in the built bundle, which anyone can read.
 */
function store(): Pick<Storage, "getItem" | "setItem" | "removeItem"> | undefined {
  return typeof sessionStorage === "undefined" ? undefined : sessionStorage;
}

export function getAdminToken(): string {
  return store()?.getItem(KEY) ?? "";
}

export function setAdminToken(value: string): void {
  if (value === "") store()?.removeItem(KEY);
  else store()?.setItem(KEY, value);
}

/** Headers for a write request: the credential when one was entered, nothing otherwise. */
export function authHeaders(): Record<string, string> {
  const value = getAdminToken();
  return value ? { Authorization: `Bearer ${value}` } : {};
}
