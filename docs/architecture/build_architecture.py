"""
Draws docs/architecture/todoke-architecture.svg and .png: the system as it is deployed.

    python3 docs/architecture/build_architecture.py

The PNG is rendered with macOS Quick Look (`qlmanage`) and cropped to 16:9 with Pillow.
The older draw.io file next to it is the plan from the start of the hackathon (it still shows
Privy, Step Functions and Aurora, which the final system does not use).
"""

import os
import subprocess
import tempfile

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
PAPER, PAPER2, PAPER3 = "#f3eee3", "#ebe3d1", "#e0d6bf"
INK, SOFT = "#161d36", "#4a5170"
INDIGO, OCHRE, VERM, PINE = "#213a73", "#bf7f14", "#c8321e", "#1d6a55"
SERIF = "Didot, Georgia, 'Hiragino Mincho ProN', serif"
SANS = "'Helvetica Neue', Helvetica, 'Hiragino Sans', sans-serif"
MONO = "Menlo, 'Courier New', monospace"


def t(x, y, s, size=24, fill=INK, w=400, anchor="start", family=SANS, ls=0, op=1):
    return (f'<text x="{x}" y="{y}" font-size="{size}" fill="{fill}" font-weight="{w}" '
            f'text-anchor="{anchor}" font-family="{family}" letter-spacing="{ls}" opacity="{op}">{s}</text>')


def r(x, y, w, h, fill="none", stroke=INK, sw=3, rx=0, dash=""):
    d = f' stroke-dasharray="{dash}"' if dash else ""
    return (f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" '
            f'stroke="{stroke}" stroke-width="{sw}"{d}/>')


def arrow(d, color=INK, sw=3.5, dash="", marker="arr"):
    da = f' stroke-dasharray="{dash}"' if dash else ""
    return (f'<path d="{d}" fill="none" stroke="{color}" stroke-width="{sw}" stroke-linejoin="round" '
            f'marker-end="url(#{marker})"{da}/>')


def box(x, y, w, h, title, ja, lines=(), accent=INK, fill=PAPER):
    out = r(x, y, w, h, fill, INK, 3, 8) + r(x, y, 10, h, accent, "none", 0, 4)
    ts = 27 if w >= 280 else (24 if w >= 200 else 22)
    ls = 19 if w >= 280 else 17
    out += t(x + 28, y + 40, title, ts, INK, 700, family=SERIF)
    out += t(x + 28, y + 68, ja, 18, SOFT, 400)
    for i, ln in enumerate(lines):
        out += t(x + 28, y + 102 + i * 28, ln, ls, SOFT, 400)
    return out


def group(x, y, w, h, title, ja):
    return (r(x, y, w, h, PAPER2, INK, 3.5, 14)
            + t(x + 26, y + 42, title, 30, INK, 700, family=SERIF)
            + t(x + 26, y + 70, ja, 20, SOFT, 400))


def svg():
    o = ""
    # title
    o += t(70, 118, "Todoke", 74, INK, 700, family=SERIF, ls=-2)
    o += t(330, 112, "System architecture", 40, INK, 700, family=SERIF)
    o += t(330, 144, "システム構成図  ·  as deployed (AWS ap-northeast-1 + XRPL Testnet)", 22, SOFT, 400)

    # --- the browser
    o += group(60, 190, 450, 700, "Browser (PWA on Vercel)", "ブラウザ（Vercel の PWA）")
    o += box(90, 280, 390, 130, "Operator screen", "運営の画面",
             ["Confirm · follow the ledger"], INDIGO)
    o += box(90, 430, 390, 150, "Household screen", "世帯の画面",
             ["ZK proof on device (Noir, bb.js)", "Receives a signed pass"], VERM)
    o += box(90, 600, 390, 150, "Shop screen", "店舗の画面",
             ["Offline register: checks the pass", "signature; receipts in IndexedDB"], PINE)
    o += t(285, 800, "Service Worker: opens offline", 21, PINE, 700, "middle")
    o += t(285, 830, "オフラインでも開く", 19, SOFT, 400, "middle")
    o += t(285, 868, "EN / 日本語 · installable", 19, SOFT, 400, "middle")

    # --- AWS
    o += group(590, 190, 770, 700, "AWS Cloud (ap-northeast-1)", "AWS · CDK でデプロイ")
    o += box(620, 290, 200, 120, "API Gateway", "HTTP API", ["throttled · CORS"], INK)
    o += box(850, 270, 290, 160, "Lambda: API", "Hono · 1769 MB",
             ["ZK verify · pass signing", "receipts · ledger reads"], INDIGO)
    o += box(1170, 270, 170, 160, "Bedrock", "Nova 2 Lite", ["AI extracts", "the figures"], OCHRE)
    o += box(850, 480, 290, 150, "DynamoDB", "single table",
             ["nullifiers · funding", "runs · jobs · registry"], INDIGO)
    o += box(850, 690, 290, 150, "Lambda: Worker", "非同期ジョブ",
             ["publish · fund · settle", "return · retry funding"], VERM)
    o += box(620, 690, 200, 150, "EventBridge", "Scheduler", ["every minute:", "the Keeper"], OCHRE)
    o += box(620, 480, 200, 150, "Secrets", "Secrets Manager", ["XRPL seeds,", "pass signing key"], INK)
    o += box(1170, 480, 170, 150, "Report", "公開の報告", ["Cabinet Office", "(fixed text)"], SOFT)

    # --- XRPL
    o += group(1400, 190, 460, 700, "XRPL Testnet", "XRP Ledger")
    o += box(1430, 270, 400, 150, "Oracle", "OracleSet",
             ["damage score, read back", "before any pass is issued"], INDIGO)
    o += box(1430, 440, 400, 200, "Token Escrow (RLUSD)", "EscrowCreate · Finish · Cancel",
             ["FinishAfter: the shop may be paid", "CancelAfter: unused funds go back,", "enforced by the ledger"], VERM)
    o += t(1630, 678, "Accounts / 口座", 21, SOFT, 700, "middle")
    o += r(1470, 702, 56, 56, INDIGO, "none", 0, 6) + t(1498, 790, "Prefecture", 19, INK, 700, "middle")
    o += (f'<circle cx="1630" cy="730" r="30" fill="{OCHRE}"/>') + t(1630, 790, "NGO", 19, INK, 700, "middle")
    o += r(1736, 704, 62, 52, PAPER, PINE, 5, 8) + t(1767, 790, "Shop", 19, INK, 700, "middle")
    o += t(1630, 836, "1 unit = 1 RLUSD", 20, SOFT, 400, "middle", MONO)

    # --- arrows
    o += arrow("M510 350H616")                                   # browser -> API Gateway
    o += t(548, 336, "HTTPS", 16, SOFT, 700, "middle")
    o += arrow("M820 350H846")                                   # gateway -> API lambda
    o += arrow("M1140 350H1166")                                 # API lambda -> Bedrock
    o += arrow("M1255 630V660", PAPER, 0)                        # (spacer, invisible)
    o += arrow("M1255 480V436", SOFT, 3, "8 6")                  # public report -> Bedrock
    o += arrow("M995 430V476")                                   # API lambda -> DynamoDB
    o += arrow("M995 630V686")                                   # DynamoDB -> worker (stream)
    o += t(1010, 662, "Streams", 17, SOFT, 700)
    o += arrow("M820 765H846")                                   # scheduler -> worker
    o += arrow("M720 480V412", SOFT, 3, "8 6")                   # secrets -> (lambdas)
    o += arrow("M1140 765H1372V540H1426", VERM, 4, marker="arrv")  # worker -> escrow
    o += arrow("M1372 540V345H1426", INDIGO, 4, marker="arri")      # worker -> oracle
    o += t(1384, 520, "", 1)
    return o


def build():
    defs = ''.join(
        f'<marker id="{i}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" '
        f'orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="{c}"/></marker>'
        for i, c in (("arr", INK), ("arrv", VERM), ("arri", INDIGO)))
    legend = (
        r(60, 920, 1800, 110, PAPER, INK, 3, 0)
        + t(86, 964, "How a request flows", 24, VERM, 700, family=MONO, ls=2)
        + t(86, 1006, "1  Report → AI → Oracle", 22, INK, 700)
        + t(500, 1006, "2  ZK proof → pass → Escrow", 22, INK, 700)
        + t(960, 1006, "3  Offline accept → paid", 22, INK, 700)
        + t(1330, 1006, "4  Deadline → returned", 22, INK, 700)
    )
    inner = svg() + legend
    body = (f'<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">'
            f'<title>Todoke system architecture</title><defs>{defs}</defs>'
            f'<rect width="1920" height="1080" fill="{PAPER}"/>{inner}</svg>')
    return body


def main():
    s = build()
    with open(os.path.join(HERE, "todoke-architecture.svg"), "w", encoding="utf-8") as f:
        f.write(s)
    # Quick Look renders a square: put the 16:9 art in the middle of a 1920x1920 canvas
    sq = s.replace('width="1920" height="1080" viewBox="0 0 1920 1080"',
                   'width="1920" height="1920" viewBox="0 -420 1920 1920"', 1)
    with tempfile.TemporaryDirectory() as tmp:
        p = os.path.join(tmp, "arch.svg")
        with open(p, "w", encoding="utf-8") as f:
            f.write(sq)
        subprocess.run(["qlmanage", "-t", "-s", "1920", "-o", tmp, p],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
        img = Image.open(p + ".png").convert("RGB")
        top = (img.height - 1080) // 2
        img.crop((0, top, 1920, top + 1080)).save(os.path.join(HERE, "todoke-architecture.png"), optimize=True)
    print("ok")


if __name__ == "__main__":
    main()
