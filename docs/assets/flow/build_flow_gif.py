"""
Builds the "processing flow" GIFs of the README (docs/assets/flow-en.gif and flow-ja.gif).

Every frame is an SVG made here, rendered with macOS Quick Look (`qlmanage`), cropped to 16:9 and
joined into one looping GIF with Pillow. Nothing else is needed.

    python3 docs/assets/flow/build_flow_gif.py          # both languages
    python3 docs/assets/flow/build_flow_gif.py en       # one language

The story, in 8 scenes: the network goes down -> the operator confirms the damage on the XRPL
Oracle -> donors lock RLUSD in Escrow -> a household proves eligibility on its own phone -> the
shop accepts the pass offline -> the network returns and the shop is paid -> the deadline passes
and unused funds return to the donors -> the one-line promise.
"""

import os
import subprocess
import sys
import tempfile

from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SIZE = (1100, 619)  # a size that reads well in a README

PAPER, PAPER2, PAPER3 = "#f3eee3", "#ebe3d1", "#e0d6bf"
INK, SOFT = "#161d36", "#4a5170"
INDIGO, OCHRE, VERM, PINE = "#213a73", "#bf7f14", "#c8321e", "#1d6a55"

SERIF = "Didot, Georgia, 'Hiragino Mincho ProN', serif"
SANS = "'Helvetica Neue', Helvetica, 'Hiragino Sans', sans-serif"
MONO = "Menlo, 'Courier New', monospace"

# ---------------------------------------------------------------- texts ("|" breaks a title line)
TEXT = {
    "en": {
        "scenes": [
            ("The network|goes down",
             ["After an earthquake,", "the network is gone.", "People still need water."]),
            ("The operator|confirms the damage",
             ["AI reads a public report.", "Every number is checked against", "the quoted source, then written",
              "to an XRPL Oracle."]),
            ("Donors lock|RLUSD in escrow",
             ["The prefecture and an NGO lock", "funds, one RLUSD unit at a time.",
              "The ledger holds them until the", "deadline."]),
            ("A household proves|eligibility",
             ["The proof is made on the phone", "itself. The secret never leaves it.",
              "The household gets a signed pass."]),
            ("The shop accepts it|offline",
             ["The shop checks the signature on", "its own device.", "No network is needed."]),
            ("The network returns.|The shop is paid.",
             ["The receipt settles on its own,", "and RLUSD moves from escrow", "to the shop."]),
            ("The deadline passes.|Funds come back.",
             ["Unused units return to their", "donors. The ledger enforces it,",
              "even if the operator's servers", "are gone."]),
            ("Aid that works", ["even when the network doesn't."]),
        ],
        "network": ("NETWORK", "ON", "OFF"),
        "operator": "Operator", "ledger": "XRPL ledger", "oracle": "Oracle", "escrow": "Escrow",
        "prefecture": "Prefecture", "ngo": "NGO", "shop": "Shop", "household": "Household",
        "report": "Public report", "households": "4,800 households",
        "quote": "quote matches source", "proof": "ZK proof", "secret": "secret stays here",
        "sig": "signature OK", "balance": "balance", "paid": "paid",
        "deadline": "deadline", "returned": "returned", "settled": "paid out",
        "units": "1 unit = 1 RLUSD", "score": "score 100", "saved": "saved on the phone",
        "tag": "RATION TICKETS FOR DISASTER RELIEF",
    },
    "ja": {
        "scenes": [
            ("通信が途切れる", ["地震で、ネットワークが落ちる。", "それでも、水は要る。"]),
            ("運営が、|被害を確定する",
             ["AI が公開の報告を読む。", "数字は原文の引用と照合し、", "通ったものだけを", "XRPL の Oracle に", "記録する。"]),
            ("寄付元が、|RLUSD をロックする",
             ["県と支援団体が、", "1 RLUSD ずつ", "Escrow に預ける。", "期限まで、台帳が預かる。"]),
            ("世帯が、|資格を証明する",
             ["証明は、端末の中で作る。", "秘密は端末の外に出ない。", "署名つきのパスを受け取る。"]),
            ("店が、|圏外で受け付ける",
             ["店は、自分の端末でパスの", "署名を確かめる。", "ネットワークは要らない。"]),
            ("つながって、|店に支払われる",
             ["受付は自動で精算に回り、", "Escrow から店へ", "RLUSD が移る。"]),
            ("期限が来て、|未使用分が戻る",
             ["使われなかった単位は、", "寄付元へ戻る。", "運営のサーバーが止まっても、", "台帳が返還を強制する。"]),
            ("圏外でも、使える支援", ["期限が来れば、きちんと戻る。"]),
        ],
        "network": ("通信", "あり", "なし"),
        "operator": "運営", "ledger": "XRPL 台帳", "oracle": "Oracle", "escrow": "Escrow",
        "prefecture": "県", "ngo": "支援団体", "shop": "店", "household": "世帯",
        "report": "公開の報告", "households": "断水 4,800 戸",
        "quote": "原文と一致", "proof": "ZK 証明", "secret": "秘密はここに残る",
        "sig": "署名 OK", "balance": "残高", "paid": "着金",
        "deadline": "期限", "returned": "返還", "settled": "給付",
        "units": "1 単位 = 1 RLUSD", "score": "優先度 100", "saved": "端末に保存",
        "tag": "被災地のための配給券",
    },
}

# ---------------------------------------------------------------- svg helpers


def text(x, y, s, size=30, fill=INK, weight=400, anchor="start", family=SANS, op=1, ls=0):
    return (f'<text x="{x}" y="{y}" font-size="{size}" fill="{fill}" font-weight="{weight}" '
            f'text-anchor="{anchor}" font-family="{family}" opacity="{op}" '
            f'letter-spacing="{ls}">{s}</text>')


def rect(x, y, w, h, fill="none", stroke="none", sw=3, rx=0, op=1, dash=""):
    d = f' stroke-dasharray="{dash}"' if dash else ""
    return (f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" '
            f'stroke="{stroke}" stroke-width="{sw}" opacity="{op}"{d}/>')


def circle(cx, cy, r, fill="none", stroke="none", sw=3, op=1):
    return (f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{fill}" stroke="{stroke}" '
            f'stroke-width="{sw}" opacity="{op}"/>')


def line(x1, y1, x2, y2, stroke=INK, sw=3, dash="", op=1, arrow=False):
    d = f' stroke-dasharray="{dash}"' if dash else ""
    m = ' marker-end="url(#arr)"' if arrow else ""
    return (f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{stroke}" '
            f'stroke-width="{sw}" opacity="{op}"{d}{m}/>')


def path(d, fill="none", stroke="none", sw=3, op=1, cap="round"):
    return (f'<path d="{d}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" '
            f'stroke-linecap="{cap}" stroke-linejoin="round" opacity="{op}"/>')


def check(cx, cy, s=18, color=PINE, sw=7):
    return path(f"M{cx - s} {cy}l{s * 0.7} {s * 0.7} {s * 1.3} {-s * 1.5}", stroke=color, sw=sw)


def cross(cx, cy, s=20, color=VERM, sw=8):
    return path(f"M{cx - s} {cy - s}L{cx + s} {cy + s}M{cx + s} {cy - s}L{cx - s} {cy + s}",
                stroke=color, sw=sw)


def drop(cx, cy, s=1.0, fill=INDIGO):
    return path(f"M{cx} {cy - 70 * s}C{cx} {cy - 70 * s} {cx - 48 * s} {cy - 18 * s} "
                f"{cx - 48 * s} {cy + 18 * s}a{48 * s} {48 * s} 0 0 0 {96 * s} 0C{cx + 48 * s} "
                f"{cy - 18 * s} {cx} {cy - 70 * s} {cx} {cy - 70 * s}Z", fill=fill)


def logo(cx, cy, r=46):
    k = r / 46
    return (circle(cx, cy, r, PAPER, VERM, 6 * k)
            + circle(cx, cy, r * 0.86, "none", VERM, 1.6 * k)
            + drop(cx, cy + 6 * k, 0.34 * k, INDIGO)
            + path(f"M{cx - r * 0.2} {cy + r * 0.15}l{r * 0.14} {r * 0.14} {r * 0.26} {-r * 0.31}",
                   stroke=PAPER, sw=r * 0.12))


# --- actors (icons are drawn around their centre) ---


def icon_house(cx, cy, s=1.0, color=INK):
    return path(f"M{cx - 52 * s} {cy}L{cx} {cy - 46 * s}L{cx + 52 * s} {cy}M{cx - 38 * s} {cy - 10 * s}"
                f"V{cy + 44 * s}H{cx + 38 * s}V{cy - 10 * s}M{cx - 12 * s} {cy + 44 * s}V{cy + 12 * s}"
                f"H{cx + 12 * s}V{cy + 44 * s}", stroke=color, sw=6 * s)


def icon_shop(cx, cy, s=1.0, color=INK):
    awning = path(
        f"M{cx - 54 * s} {cy - 12 * s}L{cx - 40 * s} {cy - 46 * s}H{cx + 40 * s}L{cx + 54 * s} {cy - 12 * s}"
        f"Q{cx + 36 * s} {cy + 10 * s} {cx + 18 * s} {cy - 12 * s}Q{cx} {cy + 10 * s} {cx - 18 * s} {cy - 12 * s}"
        f"Q{cx - 36 * s} {cy + 10 * s} {cx - 54 * s} {cy - 12 * s}Z", stroke=color, sw=6 * s)
    body = path(
        f"M{cx - 40 * s} {cy + 2 * s}V{cy + 44 * s}H{cx + 40 * s}V{cy + 2 * s}"
        f"M{cx - 12 * s} {cy + 44 * s}V{cy + 20 * s}H{cx + 12 * s}V{cy + 44 * s}", stroke=color, sw=6 * s)
    return awning + body


def icon_ledger(cx, cy, s=1.0, color=INK):
    return (rect(cx - 36 * s, cy - 48 * s, 72 * s, 96 * s, "none", color, 6 * s, 6)
            + path(f"M{cx - 18 * s} {cy - 22 * s}H{cx + 18 * s}M{cx - 18 * s} {cy}H{cx + 18 * s}"
                   f"M{cx - 18 * s} {cy + 22 * s}H{cx + 4 * s}", stroke=color, sw=6 * s))


def icon_phone(cx, cy, s=1.0, color=INK):
    return (rect(cx - 30 * s, cy - 50 * s, 60 * s, 100 * s, PAPER, color, 6 * s, 10)
            + line(cx - 8 * s, cy + 38 * s, cx + 8 * s, cy + 38 * s, color, 5 * s))


def icon_doc(cx, cy, s=1.0, color=INK):
    return (rect(cx - 34 * s, cy - 44 * s, 68 * s, 88 * s, PAPER, color, 5 * s, 4)
            + path(f"M{cx - 18 * s} {cy - 20 * s}H{cx + 18 * s}M{cx - 18 * s} {cy - 4 * s}H{cx + 18 * s}"
                   f"M{cx - 18 * s} {cy + 12 * s}H{cx + 6 * s}", stroke=color, sw=4 * s))


def tower(cx, cy, down=False, s=1.0):
    out = path(f"M{cx} {cy + 50 * s}L{cx - 22 * s} {cy - 4 * s}M{cx} {cy + 50 * s}L{cx + 22 * s} "
               f"{cy - 4 * s}M{cx - 14 * s} {cy + 20 * s}H{cx + 14 * s}", stroke=INK, sw=5 * s)
    out += circle(cx, cy - 14 * s, 7 * s, INK)
    if down:
        out += cross(cx + 40 * s, cy - 30 * s, 12 * s, VERM, 6)
    else:
        for r in (22, 38):
            out += path(f"M{cx - r * s} {cy - 14 * s - r * 0.55 * s}a{r * s} {r * s} 0 0 0 0 {r * 1.1 * s}"
                        f"M{cx + r * s} {cy - 14 * s - r * 0.55 * s}a{r * s} {r * s} 0 0 1 0 {r * 1.1 * s}",
                        stroke=PINE, sw=5 * s)
    return out


def ticket(cx, cy, s=1.0, label="PASS", op=1, tilt=0):
    w, h = 130 * s, 76 * s
    g = (rect(cx - w / 2, cy - h / 2, w, h, INDIGO, "none", 0, 6)
         + circle(cx + w * 0.22, cy - h / 2, 9 * s, PAPER)
         + circle(cx + w * 0.22, cy + h / 2, 9 * s, PAPER)
         + line(cx + w * 0.22, cy - h / 2 + 12 * s, cx + w * 0.22, cy + h / 2 - 12 * s, PAPER, 2 * s, "5 5")
         + text(cx - w * 0.14, cy + 8 * s, label, 24 * s, PAPER, 700, "middle", MONO)
         + path(f"M{cx + w * 0.34} {cy - 4 * s}l{6 * s} {6 * s} {10 * s} {-12 * s}", stroke=PAPER, sw=3 * s))
    return f'<g opacity="{op}" transform="rotate({tilt} {cx} {cy})">{g}</g>'


def unit(cx, cy, kind, state="locked", r=24):
    """One settlement unit: square = prefecture, circle = NGO. State: locked/paid/returned/ghost."""
    col = INDIGO if kind == "pref" else OCHRE
    if state == "ghost":
        return (rect(cx - r, cy - r, 2 * r, 2 * r, "none", col, 2.5, 4, 0.35, "5 5") if kind == "pref"
                else circle(cx, cy, r, "none", col, 2.5, 0.35))
    fill = col if state == "locked" else (PINE if state == "paid" else "none")
    stroke = PINE if state == "paid" else col
    body = (rect(cx - r, cy - r, 2 * r, 2 * r, fill, stroke, 4, 4) if kind == "pref"
            else circle(cx, cy, r, fill, stroke, 4))
    if state == "paid":
        body += check(cx - 2, cy, 8, PAPER, 5)
    if state == "returned":
        body += path(f"M{cx + 9} {cy + 8}H{cx - 5}a9 9 0 0 1 0 -18H{cx + 9}M{cx + 2} {cy - 17}l-9 7 9 7",
                     stroke=col, sw=4)
    return body


def pill_network(lang, on):
    label, s_on, s_off = TEXT[lang]["network"]
    return (rect(1000, 124, 240, 54, PAPER, INK, 2.5, 27)
            + circle(1030, 151, 9, PINE if on else VERM)
            + text(1052, 160, f"{label}: {s_on if on else s_off}", 24, INK, 700, family=SANS))


def label(x, y, s, active=True, size=28):
    return text(x, y, s, size, INK if active else SOFT, 700, "middle", SANS, 1 if active else 0.6)


# ---------------------------------------------------------------- the stage

ESC_X0, ESC_Y0, ESC_STEP = 560, 614, 62


def esc_pos(i):
    return ESC_X0 + (i % 5) * ESC_STEP, ESC_Y0 + (i // 5) * ESC_STEP


def unit_state(scene, k, i):
    if scene == 5:
        if i == 0 and k >= 1:
            return "paid"
        if i == 1 and k >= 2:
            return "paid"
        return "locked"
    if scene == 6:
        if i in (0, 1):
            return "paid"
        return "returned" if k >= 2 else "locked"
    return "locked"


ACTIVE = {0: {"household", "shop"}, 1: {"operator", "ledger"}, 2: {"donors", "ledger"},
          3: {"household"}, 4: {"household", "shop"}, 5: {"shop", "ledger"},
          6: {"donors", "ledger"}, 7: set()}


def stage(lang, scene, k):
    """Draws the left side (the illustration) of one frame."""
    t = TEXT[lang]
    act = ACTIVE[scene]
    o = ""

    def op(name):
        return 1 if name in act else 0.45

    # the ledger in the middle: Oracle above, Escrow below
    o += rect(500, 220, 380, 650, PAPER2, INK, 3.5, 18, 1 if "ledger" in act else 0.7)
    o += text(690, 266, t["ledger"], 28, INK, 700, "middle", SANS, op("ledger"))
    o += text(690, 312, t["oracle"], 24, SOFT, 700, "middle", SANS, op("ledger"))
    o += line(520, 492, 860, 492, INK, 2, "6 6", 0.5)
    o += text(690, 540, t["escrow"], 24, SOFT, 700, "middle", SANS, op("ledger"))
    o += text(690, 846, t["units"], 22, SOFT, 400, "middle", MONO, 0.8)

    # left column: the operator, the donors
    o += f'<g opacity="{op("operator")}">' + icon_ledger(230, 350, 1.1) + "</g>"
    o += label(230, 436, t["operator"], "operator" in act)
    o += f'<g opacity="{op("donors")}">' + rect(190, 650, 80, 80, INDIGO, "none", 0, 8) + "</g>"
    o += label(230, 766, t["prefecture"], "donors" in act, 26)
    o += f'<g opacity="{op("donors")}">' + circle(230, 826, 36, OCHRE) + "</g>"
    o += label(230, 898, t["ngo"], "donors" in act, 26)

    # right column: the shop above, the household below
    o += f'<g opacity="{op("shop")}">' + icon_shop(1150, 330, 1.1) + "</g>"
    o += label(1150, 416, t["shop"], "shop" in act)
    o += f'<g opacity="{op("household")}">' + icon_house(1150, 770, 1.1) + "</g>"
    o += label(1150, 858, t["household"], "household" in act)

    network_on = (k == 0) if scene == 0 else scene != 4
    o += pill_network(lang, network_on)
    if scene in (0, 4):
        o += tower(1010, 330, down=(scene == 4 or k >= 1), s=1.0)
    if scene == 5:
        o += tower(1010, 330, down=False, s=1.0)

    for i in range(15):
        x, y = esc_pos(i)
        kind = "pref" if i < 10 else "ngo"
        if scene == 2:
            filled = k >= 2 or (k == 1 and i < 7)
            o += unit(x, y, kind, "locked" if filled else "ghost")
        elif scene in (3, 4, 5, 6):
            o += unit(x, y, kind, unit_state(scene, k, i))

    if scene == 0:
        if k >= 1:  # the ground shakes
            o += path("M1040 560l28 -22 28 22 28 -22 28 22 28 -22 28 22", stroke=VERM, sw=5, op=0.7)
        if k >= 2:
            o += drop(1150, 650, 0.62, INDIGO) + text(1150, 664, "?", 40, PAPER, 700, "middle", SERIF)
    if scene == 1:
        o += icon_doc(230, 570, 0.9) + text(230, 640, t["report"], 22, SOFT, 700, "middle")
        if k >= 1:
            o += line(272, 528, 336, 480, INK, 3.5, arrow=True)
            o += rect(336, 446, 116, 54, INK, "none", 0, 27) + text(394, 484, "AI", 28, PAPER, 700, "middle", MONO)
            o += text(394, 540, t["households"], 22, INDIGO, 700, "middle", SANS)
        if k >= 2:
            o += check(560, 452, 9, PINE, 5) + text(584, 460, t["quote"], 22, PINE, 700)
        if k >= 3:
            o += line(456, 474, 524, 392, INK, 3.5, arrow=True)
            o += rect(530, 334, 320, 84, PAPER, INK, 3, 10)
            o += text(690, 388, t["score"], 36, INK, 700, "middle", MONO)
    if scene == 2:
        if k >= 1:
            o += line(290, 690, 496, 690, INK, 3.5, arrow=True, op=0.8)
            o += line(290, 826, 496, 770, INK, 3.5, arrow=True, op=0.8)
        if k >= 3:
            o += rect(540, 574, 300, 4, VERM, "none", 0, 2)
            o += text(540, 566, "FinishAfter", 20, SOFT, 700, "start", MONO)
            o += text(840, 566, "CancelAfter", 20, VERM, 700, "end", MONO)
    if scene == 3:
        o += icon_phone(1150, 580, 0.9)
        if k >= 1:
            o += circle(1150, 580, 84, "none", INDIGO, 3.5, 0.9)
            o += rect(1084, 466, 132, 40, INDIGO, "none", 0, 20)
            o += text(1150, 494, t["proof"], 21, PAPER, 700, "middle", MONO)
            o += text(1150, 698, t["secret"], 20, INDIGO, 700, "middle")
        if k >= 2:
            o += ticket(1150, 566, 1.0)
        if k >= 3:
            o += text(1150, 698, t["saved"], 20, PINE, 700, "middle")
    if scene == 4:
        o += ticket(1150, 620 if k == 0 else 490, 1.0, tilt=0 if k == 0 else -5)
        if k >= 1:
            o += rect(1066, 540, 168, 46, PAPER, PINE, 3.5, 23)
            o += check(1092, 564, 8, PINE, 5) + text(1110, 571, t["sig"], 20, PINE, 700)
        if k >= 2:
            o += text(1150, 650, f"{t['balance']}  10 → 9", 26, INK, 700, "middle", MONO)
    if scene == 5:
        o += line(1100, 330, 886, 330, INK, 3.5, arrow=True, op=1 if k == 0 else 0.4)
        if k >= 1:
            cx, cy = (960, 470) if k == 1 else (1076, 430)
            o += circle(cx, cy, 22, OCHRE) + text(cx, cy + 9, "$", 26, PAPER, 700, "middle", SERIF)
        if k >= 2:
            o += text(1150, 500, f"+1 RLUSD  {t['paid']}", 24, PINE, 700, "middle", MONO)
    if scene == 6:
        if k == 0:
            o += circle(690, 400, 52, PAPER, VERM, 5) + path("M690 372V404L712 418", stroke=VERM, sw=5)
            o += text(690, 484, t["deadline"], 22, VERM, 700, "middle", MONO)
        if k >= 1:
            o += line(496, 690, 296, 690, VERM, 3.5, arrow=True, op=0.9)
            o += line(496, 770, 296, 822, VERM, 3.5, arrow=True, op=0.9)
        if k >= 2:
            o += text(690, 360, f"{t['settled']}: 2", 28, PINE, 700, "middle", MONO)
            o += text(690, 414, f"{t['returned']}: 13", 34, VERM, 700, "middle", MONO)
    return o


FRAMES = [  # (scene, keyframe, seconds)
    (0, 0, 1.4), (0, 1, 1.6), (0, 2, 1.8),
    (1, 0, 1.4), (1, 1, 1.5), (1, 2, 1.6), (1, 3, 2.0),
    (2, 0, 1.4), (2, 1, 1.4), (2, 2, 1.4), (2, 3, 2.0),
    (3, 0, 1.3), (3, 1, 1.7), (3, 2, 1.7), (3, 3, 1.4),
    (4, 0, 1.5), (4, 1, 1.7), (4, 2, 2.0),
    (5, 0, 1.5), (5, 1, 1.6), (5, 2, 2.0),
    (6, 0, 1.6), (6, 1, 1.6), (6, 2, 2.4),
    (7, 0, 3.0),
]


def caption(lang, scene):
    title, lines = TEXT[lang]["scenes"][scene]
    o = rect(1270, 150, 570, 760, PAPER, INK, 3.5, 0)
    o += text(1306, 224, f"STEP {scene + 1} / 8", 24, VERM, 700, family=MONO, ls=3)
    ty = 312
    for part in title.split("|"):
        o += text(1306, ty, part, 42, INK, 700, family=SERIF)
        ty += 58
    ty += 6
    o += rect(1306, ty - 20, 90, 6, VERM)
    ty += 38
    for ln in lines:
        o += text(1306, ty, ln, 27 if lang == "en" else 29, SOFT, 400, family=SANS)
        ty += 44
    return o


def progress(scene):
    return "".join(rect(80 + i * 150, 96, 138, 8, VERM if i <= scene else PAPER3, "none", 0, 4)
                   for i in range(8))


def last_frame(lang):
    t = TEXT[lang]
    head, sub = t["scenes"][7]
    return (logo(960, 380, 120)
            + text(960, 580, "Todoke", 130, INK, 700, "middle", SERIF, ls=-3)
            + text(960, 680, head, 44, INK, 700, "middle", SERIF)
            + text(960, 750, sub[0], 44, VERM, 700, "middle", SERIF)
            + text(960, 860, t["tag"], 24, SOFT, 400, "middle", SANS, ls=8)
            + text(960, 940, "todoke-gold.vercel.app", 28, VERM, 700, "middle", MONO))


def frame_svg(lang, scene, k):
    inner = last_frame(lang) if scene == 7 else stage(lang, scene, k) + caption(lang, scene)
    defs = (f'<defs><marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" '
            f'markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="{INK}"/>'
            f'</marker></defs>')
    # the 1920x1080 art sits in the middle of a square canvas (Quick Look renders squares)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1920" '
            f'viewBox="0 -420 1920 1920">{defs}'
            f'<rect x="0" y="-420" width="1920" height="1920" fill="{PAPER}"/>'
            f'<rect x="40" y="40" width="1840" height="1000" fill="none" stroke="{INK}" stroke-width="3"/>'
            f'{progress(scene) if scene < 7 else ""}'
            f'<text x="80" y="76" font-size="22" fill="{SOFT}" font-family="{MONO}" letter-spacing="4">'
            f'TODOKE</text>{inner}</svg>')


def build(lang, workdir):
    files = []
    for n, (scene, k, _) in enumerate(FRAMES):
        p = os.path.join(workdir, f"{lang}-{n:02d}.svg")
        with open(p, "w", encoding="utf-8") as f:
            f.write(frame_svg(lang, scene, k))
        files.append(p)
    subprocess.run(["qlmanage", "-t", "-s", "1920", "-o", workdir] + files,
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    images = []
    keep = os.environ.get("KEEP")
    for p in files:
        if keep:
            os.makedirs(keep, exist_ok=True)
            subprocess.run(["cp", p + ".png", os.path.join(keep, os.path.basename(p) + ".png")])
        img = Image.open(p + ".png").convert("RGB")
        top = (img.height - 1080) // 2
        img = img.crop((0, top, 1920, top + 1080)).resize(SIZE, Image.LANCZOS)
        images.append(img.quantize(colors=96, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE))
    out = os.path.normpath(os.path.join(OUT, f"flow-{lang}.gif"))
    images[0].save(out, save_all=True, append_images=images[1:], loop=0, optimize=True,
                   duration=[int(s * 1000) for _, _, s in FRAMES], disposal=1)
    print(out, os.path.getsize(out) // 1024, "KiB,", round(sum(s for _, _, s in FRAMES), 1), "s")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        for lg in (sys.argv[1:] or ["en", "ja"]):
            build(lg, tmp)
