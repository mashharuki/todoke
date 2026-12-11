import type { HealthResponse } from "@todoke/shared";
import { useEffect, useState } from "react";
import { Admin } from "./Admin";
import { apiBase, RUN_STORAGE_KEY } from "./config";
import { Home } from "./Home";
import { Household } from "./Household";
import { Logo } from "./Icons";
import { type Lang, msg, useI18n } from "./i18n";
import { Register } from "./Register";
import { type Page, pageHref, useRoute } from "./router";

type ApiStatus = "checking" | "ok" | "unreachable";

const API_LABEL: Record<ApiStatus, string> = {
  checking: msg("API 確認中"),
  ok: msg("API 接続中"),
  unreachable: msg("API に届きません"),
};

const NAV: { page: Page; label: string }[] = [
  { page: "home", label: msg("ホーム") },
  { page: "admin", label: msg("運営") },
  { page: "household", label: msg("世帯") },
  { page: "shop", label: msg("店舗") },
];

/** What each screen is for, in one line: shown above it so nobody has to guess whose screen it is. */
const INTRO: Record<Exclude<Page, "home">, { role: string; lead: string }> = {
  admin: {
    role: msg("運営（県・支援団体）の画面"),
    lead: msg("被害の観測を確定し、拠出した資金が誰に給付され、いつ戻ったかを見守る。"),
  },
  household: {
    role: msg("被災した世帯の画面"),
    lead: msg("つながる場所で、支援パスを受け取る。受け取ったあとは、圏外でも店で使える。"),
  },
  shop: {
    role: msg("協力店の画面"),
    lead: msg("圏外でも、パスの署名を確かめて受け付ける。つながったら、自動で精算に回る。"),
  },
};

const LANGS: { lang: Lang; label: string; name: string }[] = [
  { lang: "ja", label: "日本語", name: "日本語" },
  { lang: "en", label: "EN", name: "English" },
];

/** The browser's "add to home screen" prompt, kept until the visitor asks for it. */
type InstallEvent = Event & { prompt: () => Promise<void> };

function useInstall() {
  const [event, setEvent] = useState<InstallEvent>();
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvent(e as InstallEvent);
    };
    const onInstalled = () => setEvent(undefined);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  return event && (() => void event.prompt());
}

function mainClass(page: Page): string | undefined {
  if (page === "home") return undefined;
  return page === "admin" ? "page page--wide" : "page";
}

export function App() {
  const { t, lang, setLang } = useI18n();
  const [status, setStatus] = useState<ApiStatus>("checking");
  const route = useRoute();
  const install = useInstall();

  useEffect(() => {
    fetch(`${apiBase}/health`)
      .then(async (res) => {
        const body: HealthResponse = await res.json();
        setStatus(res.ok && body.status === "ok" ? "ok" : "unreachable");
      })
      .catch(() => setStatus("unreachable"));
  }, []);

  const intro = route.page === "home" ? undefined : INTRO[route.page];
  // The household screen uses the observation named in the link, or the latest one confirmed here.
  const runId = route.params.get("run") ?? localStorage.getItem(RUN_STORAGE_KEY) ?? undefined;

  return (
    <div className="app">
      <header className="topbar">
        <a className="brand brand--sm" href={pageHref("home")} aria-label={t("Todoke のホームへ")}>
          <Logo size={44} />
          <span className="brand__name">Todoke</span>
        </a>
        <nav className="nav" aria-label={t("画面の切り替え")}>
          {NAV.map((n) => (
            <a
              key={n.page}
              href={pageHref(n.page)}
              aria-current={route.page === n.page ? "page" : undefined}
            >
              {t(n.label)}
            </a>
          ))}
        </nav>
        <div className="topbar__end">
          {install && (
            <button type="button" className="ghost small" onClick={install}>
              {t("ホーム画面に追加")}
            </button>
          )}
          <fieldset className="lang">
            <legend className="visually-hidden">{t("言語")}</legend>
            {LANGS.map((l) => (
              <button
                key={l.lang}
                type="button"
                lang={l.lang}
                aria-pressed={lang === l.lang}
                title={l.name}
                onClick={() => setLang(l.lang)}
              >
                {l.label}
              </button>
            ))}
          </fieldset>
          <span className="api" data-state={status} role="status">
            <span className="api__dot" />
            {t(API_LABEL[status])}
            <span className="visually-hidden">API: {status}</span>
          </span>
        </div>
      </header>

      {intro && (
        <section className="intro">
          <p className="intro__role">{t(intro.role)}</p>
          <p className="intro__lead">{t(intro.lead)}</p>
        </section>
      )}

      <main className={mainClass(route.page)}>
        {route.page === "home" && <Home />}
        {route.page === "admin" && <Admin />}
        {route.page === "household" && <Household runId={runId} />}
        {route.page === "shop" && <Register />}
      </main>
    </div>
  );
}
