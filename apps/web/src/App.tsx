import type { HealthResponse } from "@todoke/shared";
import { useEffect, useState } from "react";
import { apiBase } from "./config";
import { Dashboard } from "./Dashboard";
import { Household } from "./Household";
import { Register } from "./Register";

type ApiStatus = "checking" | "ok" | "unreachable";

const API_LABEL: Record<ApiStatus, string> = {
  checking: "API 確認中",
  ok: "API 接続中",
  unreachable: "API に届きません",
};

const LAYERS = [
  { title: "資格", note: "ZKP と被害オラクル" },
  { title: "給付", note: "RLUSD の Escrow" },
  { title: "寄付元", note: "県と支援団体を別々に追跡" },
  { title: "返還", note: "期限後に自動で戻る" },
];

/** The order of use, as links to the three panels: where a first-time visitor starts. */
const FLOW = [
  { href: "#p1", text: "壱で採点して、パスを発行" },
  { href: "#p1", text: "パスをコピー" },
  { href: "#p2", text: "弐のレジに貼って受け付け" },
  { href: "#p3", text: "参で給付と返還を確認" },
];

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
    <div className="app">
      <header className="hero">
        <div className="hero__top">
          <div className="brand">
            <div className="brand__mark" aria-hidden="true">
              届
            </div>
            <h1 className="brand__name">
              Todoke
              <small>配給券 ─ 被災地の支援パス</small>
            </h1>
          </div>
          <span className="api" data-state={status} role="status">
            <span className="api__dot" />
            {API_LABEL[status]}
            <span className="visually-hidden">API: {status}</span>
          </span>
        </div>
        <p className="tagline">
          圏外でも、<em>まず水を買える。</em>
          <br />
          店の代金は、つながる場所から払う。
        </p>
        <ol className="layers" aria-label="このデモが示す 4 つの層">
          {LAYERS.map((l) => (
            <li key={l.title}>
              <b>{l.title}</b>
              <span>{l.note}</span>
            </li>
          ))}
        </ol>
        <ol className="flow" aria-label="操作の順序">
          {FLOW.map((f, i) => (
            <li key={f.text}>
              <a href={f.href}>
                <i>{i + 1}</i>
                {f.text}
              </a>
            </li>
          ))}
        </ol>
      </header>

      <main className="board">
        <Household />
        <Register />
        <Dashboard />
      </main>
    </div>
  );
}
