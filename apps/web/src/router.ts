import { useEffect, useState } from "react";

/** The screens: each role has its own. The page is chosen by the URL hash (no server rewrite needed). */
export type Page = "home" | "admin" | "household" | "shop";

export type Route = { page: Page; params: URLSearchParams };

const PAGES: Page[] = ["admin", "household", "shop"];

/** `#/household?run=abc` → `{ page: "household", params: { run: "abc" } }`. Anything else is home. */
export function parseHash(hash: string): Route {
  const [path = "", query = ""] = hash.replace(/^#/, "").split("?");
  const name = path.replace(/^\/+/, "").replace(/\/+$/, "");
  const page = PAGES.find((p) => p === name) ?? "home";
  return { page, params: new URLSearchParams(query) };
}

export function pageHref(page: Page, params?: Record<string, string>): string {
  const query = params ? `?${new URLSearchParams(params).toString()}` : "";
  return page === "home" ? "#/" : `#/${page}${query}`;
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = () => {
      setRoute(parseHash(window.location.hash));
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}
