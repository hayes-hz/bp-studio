# -*- coding: utf-8 -*-
"""联赛接口验收"""
import json
import time
import urllib.request

BASE = "http://localhost:9381"


def call(method, path, body=None, token=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method)
    if data:
        req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", "Bearer " + token)
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            return r.status, json.loads(r.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode() or "{}")


ok = []
def check(name, cond, extra=""):
    ok.append(bool(cond))
    print(("PASS " if cond else "FAIL ") + name + (" | " + str(extra) if extra else ""))


name = "lg_" + str(int(time.time()))
s, r = call("POST", "/api/auth/register", {"username": name, "password": "1234", "teamName": "联赛测试"})
token = r.get("token", "")
check("注册", s == 200 and token)

s, r = call("POST", "/api/leagues", {"demo": True}, token)
lg = r.get("league", {})
check("创建示例联赛", s == 200 and len(lg.get("teams", [])) == 8, len(lg.get("teams", [])))
lid = lg.get("id")
check("单循环场次 28", len(lg.get("matches", [])) == 28, len(lg.get("matches", [])))

s, r = call("GET", f"/api/leagues/{lid}", token=token)
lg = r["league"]
check("详情含积分榜", len(lg.get("standings", [])) == 8)

m = lg["matches"][0]
s, r = call("POST", f"/api/leagues/{lid}/matches/{m['id']}/room", {}, token)
room = r.get("room", {})
check("一键建房间", s == 200 and room.get("code"), s)
check("房间带赛事上下文", (room.get("event") or {}).get("leagueName"), room.get("event"))
check("队名来自联赛", room.get("left", {}).get("name") in [t["name"] for t in lg["teams"]])

# 比分回写
code = room["code"]
state = {"score": {"left": 2, "right": 1},
         "games": [{"no": 1, "blueSide": "left", "bans": {"left": [], "right": []},
                    "picks": {"left": [], "right": []}, "spells": {"left": [], "right": []},
                    "winner": "left", "startedAt": None, "finishedAt": None}]}
s, r = call("POST", f"/api/rooms/code/{code}/state", state, token)
check("推比分", s == 200, s)

s, r = call("GET", f"/api/leagues/{lid}", token=token)
lg2 = r["league"]
m2 = [x for x in lg2["matches"] if x["id"] == m["id"]][0]
check("比分回写场次", m2["scoreLeft"] == 2 and m2["status"] == "done", (m2["scoreLeft"], m2["status"]))
top = lg2["standings"][0]
check("积分榜更新", top["points"] >= 1, (top["name"], top["points"], top["win"]))

s, r = call("POST", f"/api/leagues/{lid}/teams", {"name": "新战队", "shortName": "新队"}, token)
check("新增战队", s == 200 and len(r["league"]["teams"]) == 9, len(r["league"].get("teams", [])))

s, r = call("POST", f"/api/leagues/{lid}/schedule", {"stageId": "st_group", "type": "robin", "boFormat": 3}, token)
check("重新生成循环赛程", s == 200 and r.get("created", 0) > 0, r.get("created"))

s, r = call("PATCH", f"/api/leagues/{lid}", {"name": "南宁市大学生电竞联赛", "city": "南宁市"}, token)
check("改联赛名称", s == 200 and r["league"]["name"].startswith("南宁"), r["league"].get("name"))

s, r = call("GET", "/api/leagues", token=token)
check("联赛列表", s == 200 and len(r.get("leagues", [])) >= 1)

print()
print("通过 %d / %d" % (sum(ok), len(ok)))
