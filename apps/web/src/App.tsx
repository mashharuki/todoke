import type { HealthResponse } from "@todoke/shared";
import { Lism, Stack, Text } from "lism-css/react";
import { useEffect, useState } from "react";
import { apiBase } from "./config";
import { Dashboard } from "./Dashboard";
import { Household } from "./Household";
import { Register } from "./Register";

type ApiStatus = "checking" | "ok" | "unreachable";

export function App() {
  const [status, setStatus] = useState<ApiStatus>("checking");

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
      <Household />
      <Register />
      <Dashboard />
    </Stack>
  );
}
