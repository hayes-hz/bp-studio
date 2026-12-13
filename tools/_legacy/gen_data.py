# -*- coding: utf-8 -*-
"""从原站 bundle 提取英雄/召唤师技能/FMVP 数据，生成前端 data 模块。"""
import json, re, os, shutil

SRC = os.environ.get("BP_SRC", r"C:/Users/Sustack/AppData/Local/Temp/bp")
OUT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(OUT, "src", "data")
PUB = os.path.join(OUT, "public")

heroes = json.loads(open(os.path.join(SRC, "heroes_raw.js"), encoding="utf-8").read())

lines = []
lines.append("// 由 tools/gen_data.py 从官方英雄池数据生成，请勿手改")
lines.append("// img: 头像  full: 大立绘  f: 取景参数[focusX, focusY, zoom]")
lines.append("export const HEROES = [")
for h in heroes:
    def g(prefix, fallback=None):
        x = h.get(prefix + "FocusX")
        y = h.get(prefix + "FocusY")
        z = h.get(prefix + "Zoom")
        if x is None or y is None:
            if fallback:
                return fallback
            return None
        return [x, y, z if z is not None else 100]
    base = [h.get("focusX", 50), h.get("focusY", 50), h.get("zoom", 100)]
    f = {
        "bp": g("bp", base),
        "mvp": g("mvp", base),
        "card": g("card", base),
        "pk": g("peak", base),
        "sl": g("sl", base),
        "lu": g("lineup", base),
        "pg": g("pg", base),
    }
    obj = {
        "id": h["id"],
        "sid": h["saibaoHeroId"],
        "name": h["name"],
        "py": h.get("pinyin", ""),
        "roles": h.get("roles", []),
        "img": h["imgUrl"],
        "full": h["fullImgUrl"],
        "f": f,
        "voice": h.get("bpVoiceUrl") or "",
    }
    lines.append("  " + json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + ",")
lines.append("];")
lines.append("")
lines.append("export const HERO_MAP = new Map(HEROES.map(h => [h.id, h]));")
lines.append("export const ROLE_LABEL = { '对抗路': '对抗路', '打野': '打野', '中路': '中路', '发育路': '发育路', '游走': '游走' };")
lines.append("export const ROLES = ['对抗路', '打野', '中路', '发育路', '游走'];")
lines.append("")
open(os.path.join(DATA, "heroes.js"), "w", encoding="utf-8").write("\n".join(lines))

# ---- 召唤师技能 ----
s = open(os.path.join(SRC, "chunks/lineupRoom-q5XBlTIN.js"), encoding="utf-8", errors="ignore").read()
pat = re.compile(r'\{summoner_id:(\d+),summoner_name:"([^"]+)",summoner_rank:"([^"]*)",summoner_description:"([^"]*)"\}')
spells = []
seen = set()
for m in pat.finditer(s):
    sid = int(m.group(1))
    if sid in seen:
        continue
    seen.add(sid)
    img = "https://game.gtimg.cn/images/yxzj/img201606/summonero/80119.png" if sid == 80119 else "https://game.gtimg.cn/images/yxzj/img201606/summoner/%d.jpg" % sid
    spells.append({"id": sid, "name": m.group(2), "rank": m.group(3), "desc": m.group(4), "img": img})
print("spells:", len(spells), [x["name"] for x in spells])

sl = ['// 召唤师技能（官方图标直连 CDN）', "export const SPELLS = ["]
for x in spells:
    sl.append("  " + json.dumps(x, ensure_ascii=False, separators=(",", ":")) + ",")
sl += ["];", "", "export const SPELL_MAP = new Map(SPELLS.map(s => [s.id, s]));",
       "export const DEFAULT_JUNGLE_SPELL = 80104;", "export const DEFAULT_OTHER_SPELL = 80115;", ""]
open(os.path.join(DATA, "spells.js"), "w", encoding="utf-8").write("\n".join(sl))

# ---- FMVP 皮肤 ----
s2 = open(os.path.join(SRC, "chunks/bpRules-acI1hwYc.js"), encoding="utf-8", errors="ignore").read()
i = s2.find('["154-6",102')
start = s2.rfind('[', 0, i)
depth = 0
j = start
instr = None
esc = False
while j < len(s2):
    c = s2[j]
    if instr:
        if esc:
            esc = False
        elif c == '\\':
            esc = True
        elif c == instr:
            instr = None
    else:
        if c in '"\'':
            instr = c
        elif c == '[':
            depth += 1
        elif c == ']':
            depth -= 1
            if depth == 0:
                break
    j += 1
fmvp_raw = json.loads(s2[start:j + 1])
fl = ['// FMVP 皮肤立绘（图片已下载至 /fmvp/*.webp）', "export const FMVP_SKINS = ["]
for key, hid, name, base, mvp in fmvp_raw:
    obj = {"key": key, "heroId": hid, "name": name, "f": base, "mvpF": mvp, "img": "/fmvp/%s.webp" % key.split("-")[0]}
    fl.append("  " + json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + ",")
fl += ["];", "", "export const FMVP_BY_KEY = new Map(FMVP_SKINS.map(s => [s.key, s]));",
       "export const FMVP_BY_HERO = new Map(FMVP_SKINS.map(s => [s.heroId, s]));", ""]
open(os.path.join(DATA, "fmvp.js"), "w", encoding="utf-8").write("\n".join(fl))

# ---- 拷贝 FMVP 图片 ----
os.makedirs(os.path.join(PUB, "fmvp"), exist_ok=True)
n = 0
for f in os.listdir(os.path.join(SRC, "fmvp")):
    shutil.copy(os.path.join(SRC, "fmvp", f), os.path.join(PUB, "fmvp", f))
    n += 1
print("fmvp imgs:", n)
print("heroes:", len(heroes))
for f in os.listdir(DATA):
    print(" ", f, os.path.getsize(os.path.join(DATA, f)))
