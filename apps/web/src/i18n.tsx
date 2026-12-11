import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { en } from "./locales/en";

/**
 * Two languages, no library. The Japanese text IS the key: `t("支援パスを発行する")` returns it as
 * is in Japanese and the English entry of `locales/en.ts` in English. A text without an English
 * entry falls back to Japanese, and a test fails for it (test/i18n.test.ts), so none slips through.
 */
export type Lang = "ja" | "en";

const LANG_STORAGE_KEY = "todoke.lang";

/** The stored choice wins; otherwise Japanese for a Japanese browser and English for the rest. */
export function detectLang(stored: string | null, browser: string): Lang {
  if (stored === "ja" || stored === "en") return stored;
  return browser.toLowerCase().startsWith("ja") ? "ja" : "en";
}

export type Vars = Record<string, string | number>;

export function translate(lang: Lang, text: string, vars?: Vars): string {
  const base = lang === "en" ? (en[text] ?? text) : text;
  return vars ? base.replace(/\{(\w+)\}/g, (m, k: string) => String(vars[k] ?? m)) : base;
}

/** Marks a Japanese text that is translated later (a label kept in a constant): `t(LABEL[x])`. */
export const msg = (text: string): string => text;

type I18n = { lang: Lang; setLang: (lang: Lang) => void; t: (text: string, vars?: Vars) => string };

const Context = createContext<I18n>({
  lang: "ja",
  setLang: () => undefined,
  t: (text, vars) => translate("ja", text, vars),
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() =>
    detectLang(localStorage.getItem(LANG_STORAGE_KEY), navigator.language),
  );

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = translate(lang, "Todoke｜圏外でも、まず水を買える");
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    localStorage.setItem(LANG_STORAGE_KEY, next);
    setLangState(next);
  }, []);
  const t = useCallback((text: string, vars?: Vars) => translate(lang, text, vars), [lang]);

  return <Context.Provider value={{ lang, setLang, t }}>{children}</Context.Provider>;
}

export const useI18n = (): I18n => useContext(Context);
