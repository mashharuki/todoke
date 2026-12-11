import type { ReactNode } from "react";
import { AdminIcon, HouseholdIcon, ShopIcon } from "./Icons";
import { msg, useI18n } from "./i18n";
import { type Page, pageHref } from "./router";

const LAYERS = [
  { title: msg("資格"), note: msg("ZKP と被害オラクル") },
  { title: msg("給付"), note: msg("RLUSD の Escrow") },
  { title: msg("寄付元"), note: msg("県と支援団体を別々に追跡") },
  { title: msg("返還"), note: msg("期限後に自動で戻る") },
];

const ROLES: {
  page: Exclude<Page, "home">;
  icon: ReactNode;
  who: string;
  does: string;
  go: string;
}[] = [
  {
    page: "admin",
    icon: <AdminIcon size={30} />,
    who: msg("運営（県・支援団体）"),
    does: msg("被害の観測を XRPL に確定し、拠出・給付・返還を台帳で見守る。"),
    go: msg("運営の画面へ"),
  },
  {
    page: "household",
    icon: <HouseholdIcon size={30} />,
    who: msg("被災した世帯"),
    does: msg("資格を端末の中で証明して、支援パスを受け取る。"),
    go: msg("世帯の画面へ"),
  },
  {
    page: "shop",
    icon: <ShopIcon size={30} />,
    who: msg("協力店"),
    does: msg("圏外でもパスを受け付け、つながったら精算してもらう。"),
    go: msg("店舗のレジへ"),
  },
];

const ORDER: { page: Exclude<Page, "home">; text: string }[] = [
  { page: "admin", text: msg("運営が、観測を確定する") },
  { page: "household", text: msg("世帯が、パスを発行する") },
  { page: "shop", text: msg("店が、レジで受け付ける") },
  { page: "admin", text: msg("運営が、台帳で給付と返還を確かめる") },
];

/** The first screen: what Todoke is, and which screen is whose. */
export function Home() {
  const { t } = useI18n();
  return (
    <>
      <section className="hero">
        <p className="tagline">
          {t("圏外でも、")}
          <em>{t("まず水を買える。")}</em>
          <br />
          {t("店の代金は、つながる場所から払う。")}
        </p>
        <ol className="layers" aria-label={t("このデモが示す 4 つの層")}>
          {LAYERS.map((l) => (
            <li key={l.title}>
              <b>{t(l.title)}</b>
              <span>{t(l.note)}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="page page--home">
        <h2 className="section-title">{t("あなたは、どの立場ですか")}</h2>
        <div className="roles">
          {ROLES.map((r) => (
            <a key={r.page} className="role" href={pageHref(r.page)}>
              <span className="role__mark">{r.icon}</span>
              <b>{t(r.who)}</b>
              <span>{t(r.does)}</span>
              <span className="role__go">{t("{go} →", { go: t(r.go) })}</span>
            </a>
          ))}
        </div>

        <h2 className="section-title">{t("デモの進め方")}</h2>
        <ol className="flow" aria-label={t("操作の順序")}>
          {ORDER.map((o, i) => (
            <li key={o.text}>
              <a href={pageHref(o.page)}>
                <i>{i + 1}</i>
                {t(o.text)}
              </a>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
