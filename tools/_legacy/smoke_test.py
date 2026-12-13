# -*- coding: utf-8 -*-
"""端到端接口验证：注册 -> 建房 -> 推状态 -> 读取 -> 删除"""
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
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, json.loads(r.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode() or "{}")


ok = []
def check(name, cond, extra=""):
    ok.append(cond)
    print(("PASS " if cond else "FAIL ") + name + (" " + str(extra) if extra else ""))


name = "qa_" + str(int(time.time()))
s, r = call("POST", "/api/auth/register", {"username": name, "password": "1234", "teamName": "验收战队"})
check("注册", s == 200 and "token" in r, s)
token = r.get("token", "")

s, r = call("GET", "/api/auth/me", token=token)
check("me 返回体验房间", s == 200 and len(r.get("rooms", [])) == 1, s)

s, r = call("POST", "/api/rooms", {"name": "验收房间"}, token)
room = r.get("room", {})
check("新建房间", s == 200 and room.get("code"), s)
rid, code = room.get("id"), room.get("code")

s, r = call("GET", f"/api/rooms/code/{code}/console")
check("凭 code 读取直播端", s == 200 and r["room"]["name"] == "验收房间", s)

state = {
    "live": {
        "scene": "bp", "phase": "ban", "gameIndex": 0, "blueSide": "left",
        "stepIndex": 0, "steps": [{"kind": "ban", "side": "left", "slot": 0, "round": 1}],
        "countdown": {"running": True, "endsAt": int(time.time() * 1000) + 30000, "duration": 30},
    },
    "games": [{"no": 1, "blueSide": "left", "bans": {"left": [105], "right": []},
               "picks": {"left": [], "right": []}, "spells": {"left": [], "right": []},
               "winner": None, "startedAt": None, "finishedAt": None}],
}
s, r = call("POST", f"/api/rooms/code/{code}/state", state, token)
check("推状态", s == 200 and r.get("ok"), s)

s, r = call("GET", f"/api/rooms/code/{code}/console")
live = r["room"]["live"]
check("状态已持久化", live.get("scene") == "bp" and r["room"]["games"][0]["bans"]["left"] == [105])

s, r = call("POST", f"/api/rooms/code/{code}/state", state, None)
check("未登录推状态被拒", s == 401, s)

s, r = call("POST", "/api/rooms", {"name": "第二间房"}, token)
check("本地完整版可建多个房间", s == 200, s)
rid2 = r.get("room", {}).get("id")
if rid2:
    call("DELETE", f"/api/rooms/{rid2}", token=token)

s, r = call("DELETE", f"/api/rooms/{rid}", token=token)
check("删除房间", s == 200 and r.get("ok"), s)

s, r = call("GET", "/api/rooms/code/notexist99/console")
check("无效地址 404", s == 404, s)

print()
print("通过 %d / %d" % (sum(1 for x in ok if x), len(ok)))
