# -*- coding: utf-8 -*-
"""全局配色迁移：深蓝灰 + 暗金  ->  暖炭黑 + 亮金"""
import os
import re

# 顺序重要：先长后短，避免部分匹配
COLOR_MAP = [
    # rgba 三元组
    ("232, 209, 154", "255, 217, 138"),   # gold-bright
    ("200, 169, 97", "224, 180, 85"),     # gold
    ("120, 160, 255", "224, 180, 85"),    # 蓝调 hover/网格 -> 金
    ("140, 175, 255", "224, 180, 85"),
    ("160, 186, 240", "214, 190, 150"),   # line
    ("190, 215, 255", "230, 205, 160"),
    ("120, 145, 190", "190, 168, 128"),
    ("120, 150, 210", "200, 176, 132"),
    ("120, 200, 255", "255, 217, 138"),
    ("77, 139, 255", "76, 132, 240"),     # 蓝方阵营色，保留（略收敛）
    # 十六进制
    ("#e8d19a", "#ffd98a"),
    ("#e3c78d", "#f5d27a"),
    ("#f2e3bb", "#ffe9b8"),
    ("#f4e3bb", "#ffeec9"),
    ("#d8b877", "#f2c96a"),
    ("#c8a961", "#e0b455"),
    ("#a8873f", "#b8862e"),
    ("#9a7c38", "#a87a22"),
    # 背景
    ("#04070e", "#0a0806"),
    ("#05080f", "#080705"),
    ("#060a14", "#0c0a07"),
    ("#070c18", "#100d09"),
    ("#0b1428", "#16120b"),
    ("#101d3a", "#1e1810"),
    ("#16264a", "#2a2113"),
    ("#0a1020", "#120f09"),
    ("#0a1024", "#141009"),
    ("#0e1730", "#171207"),
    ("#132043", "#241c11"),
    ("#050a18", "#090705"),
    ("#0d1836", "#1d1710"),
    ("#0a1226", "#14100a"),
    ("#101d3d", "#1f1810"),
    ("#0b1220", "#14100a"),
    ("#070b16", "#0c0a07"),
    ("#0a0e18", "#0e0c08"),
    ("#12100a", "#1a1204"),
    ("#1a1204", "#1a1204"),
]

TARGETS = [
    "public/app/styles/theme.css",
    "public/app/styles/app.css",
    "public/app/styles/director.css",
    "public/app/styles/stage.css",
    "public/app/ui.js",
    "public/app/views/editor.js",
    "public/app/views/auth.js",
    "server/roomModel.js",
]

total = 0
for path in TARGETS:
    if not os.path.exists(path):
        print("skip", path)
        continue
    src = open(path, encoding="utf-8").read()
    out = src
    hits = 0
    for a, b in COLOR_MAP:
        n = out.count(a)
        if n:
            out = out.replace(a, b)
            hits += n
    if hits:
        open(path, "w", encoding="utf-8").write(out)
    print(f"{path}: {hits} 处")
    total += hits

print("合计", total, "处")
