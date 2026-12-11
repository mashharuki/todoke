import { type Page, pageHref } from "./router";

const LAYERS = [
  { title: "資格", note: "ZKP と被害オラクル" },
  { title: "給付", note: "RLUSD の Escrow" },
  { title: "寄付元", note: "県と支援団体を別々に追跡" },
  { title: "返還", note: "期限後に自動で戻る" },
];

const ROLES: {
  page: Exclude<Page, "home">;
  mark: string;
  who: string;
  does: string;
  go: string;
}[] = [
  {
    page: "admin",
    mark: "運",
    who: "運営（県・支援団体）",
    does: "被害の観測を XRPL に確定し、拠出・給付・返還を台帳で見守る。",
    go: "運営の画面へ",
  },
  {
    page: "household",
    mark: "世",
    who: "被災した世帯",
    does: "資格を端末の中で証明して、支援パスを受け取る。",
    go: "世帯の画面へ",
  },
  {
    page: "shop",
    mark: "店",
    who: "協力店",
    does: "圏外でもパスを受け付け、つながったら精算してもらう。",
    go: "店舗のレジへ",
  },
];

const ORDER = [
  { page: "admin", text: "運営が、観測を確定する" },
  { page: "household", text: "世帯が、パスを発行する" },
  { page: "shop", text: "店が、レジで受け付ける" },
  { page: "admin", text: "運営が、台帳で給付と返還を確かめる" },
] as const;

/** The first screen: what Todoke is, and which screen is whose. */
export function Home() {
  return (
    <>
      <section className="hero">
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
      </section>

      <section className="page page--home">
        <h2 className="section-title">あなたは、どの立場ですか</h2>
        <div className="roles">
          {ROLES.map((r) => (
            <a key={r.page} className="role" href={pageHref(r.page)}>
              <span className="role__mark" aria-hidden="true">
                {r.mark}
              </span>
              <b>{r.who}</b>
              <span>{r.does}</span>
              <span className="role__go">{r.go} →</span>
            </a>
          ))}
        </div>

        <h2 className="section-title">デモの進め方</h2>
        <ol className="flow" aria-label="操作の順序">
          {ORDER.map((o, i) => (
            <li key={o.text}>
              <a href={pageHref(o.page)}>
                <i>{i + 1}</i>
                {o.text}
              </a>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
