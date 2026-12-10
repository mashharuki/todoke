import type { HealthResponse } from "@todoke/shared";
import { Lism, Stack, Text } from "lism-css/react";
import { useEffect, useState } from "react";
import { getAdminToken, setAdminToken } from "./admin-token";
import { apiBase } from "./config";
import { Dashboard } from "./Dashboard";
import { Household } from "./Household";
import { Register } from "./Register";

type ApiStatus = "checking" | "ok" | "unreachable";

export function App() {
  const [status, setStatus] = useState<ApiStatus>("checking");
  const [adminToken, setAdminTokenState] = useState(getAdminToken);

  useEffect(() => {
    fetch(`${apiBase}/health`)
      .then(async (res) => {
        const body: HealthResponse = await res.json();
        setStatus(res.ok && body.status === "ok" ? "ok" : "unreachable");
      })
      .catch(() => setStatus("unreachable"));
  }, []);

  return (
    <Stack p="30" g="20">
      <Lism as="h1" fz="3xl">
        Todoke
      </Lism>
      <Text>圏外でも、まず水を買える。店の代金は、つながる場所から払う。</Text>
      <Text>API: {status}</Text>
      <label>
        管理者トークン（実行の開始・発券・精算・返還に必要。このタブだけに保存されます）
        <input
          type="password"
          autoComplete="off"
          value={adminToken}
          onChange={(e) => {
            setAdminToken(e.target.value);
            setAdminTokenState(e.target.value);
          }}
          style={{ display: "block", width: "100%" }}
        />
      </label>
      <Household />
      <Register />
      <Dashboard />
    </Stack>
  );
}
