import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { detectLang, translate } from "../src/i18n";
import { en } from "../src/locales/en";

const SRC = join(__dirname, "..", "src");

/** Every Japanese text the screens pass to `t()` or `msg()`. */
function usedTexts(): string[] {
  const texts = new Set<string>();
  for (const file of readdirSync(SRC).filter((f) => f.endsWith(".tsx") && f !== "i18n.tsx")) {
    const source = readFileSync(join(SRC, file), "utf8");
    for (const m of source.matchAll(/\b(?:t|msg)\(\s*"((?:\\.|[^"\\])*)"/g)) {
      if (m[1] !== undefined) texts.add(m[1]);
    }
  }
  return [...texts];
}

const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

describe("detectLang", () => {
  it("uses the stored choice first", () => {
    expect(detectLang("en", "ja-JP")).toBe("en");
    expect(detectLang("ja", "en-US")).toBe("ja");
  });

  it("follows the browser otherwise: Japanese for Japanese, English for everyone else", () => {
    expect(detectLang(null, "ja")).toBe("ja");
    expect(detectLang(null, "ja-JP")).toBe("ja");
    expect(detectLang(null, "en-US")).toBe("en");
    expect(detectLang(null, "fr-FR")).toBe("en");
    expect(detectLang("zz", "fr")).toBe("en");
  });
});

describe("translate", () => {
  it("keeps Japanese as is and fills in the values", () => {
    expect(translate("ja", "県")).toBe("県");
    expect(translate("ja", "受付記録 {n} 件", { n: 3 })).toBe("受付記録 3 件");
  });

  it("gives English, with the values, and falls back to the Japanese text when it has none", () => {
    expect(translate("en", "受付記録 {n} 件", { n: 3 })).toBe("3 receipts");
    expect(translate("en", "まだ訳のない文")).toBe("まだ訳のない文");
    expect(translate("ja", "県 {x}", {})).toBe("県 {x}"); // a value that is not given stays visible
  });
});

describe("the English dictionary", () => {
  it("has an entry for every text the screens use (nothing falls back to Japanese)", () => {
    const missing = usedTexts().filter((text) => en[text] === undefined);
    expect(missing).toEqual([]);
  });

  it("keeps the same {values} as the Japanese text, so none is dropped", () => {
    const wrong = Object.entries(en).filter(
      ([ja, english]) => placeholders(ja).join() !== placeholders(english).join(),
    );
    expect(wrong.map(([ja]) => ja)).toEqual([]);
  });

  it("has no entry that nothing uses", () => {
    const used = new Set([...usedTexts(), "Todoke｜圏外でも、まず水を買える"]);
    expect(Object.keys(en).filter((ja) => !used.has(ja))).toEqual([]);
  });
});
