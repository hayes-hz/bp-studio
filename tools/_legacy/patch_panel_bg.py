# -*- coding: utf-8 -*-
"""把残留的深蓝面板底色替换为暖炭色"""
import os

MAP = [
    ("rgba(30, 50, 96", "rgba(64, 50, 28"),
    ("rgba(24, 40, 80", "rgba(56, 44, 26"),
    ("rgba(22, 38, 74", "rgba(50, 39, 23"),
    ("rgba(20, 34, 68", "rgba(46, 36, 21"),
    ("rgba(18, 30, 62", "rgba(42, 33, 20"),
    ("rgba(16, 28, 56", "rgba(38, 30, 18"),
    ("rgba(12, 21, 42", "rgba(28, 22, 14"),
    ("rgba(10, 18, 36", "rgba(24, 19, 12"),
    ("rgba(9, 16, 34", "rgba(21, 17, 11"),
    ("rgba(9, 16, 32", "rgba(21, 17, 11"),
    ("rgba(7, 12, 26", "rgba(17, 14, 9"),
    ("rgba(7, 12, 24", "rgba(17, 14, 9"),
    ("rgba(6, 11, 22", "rgba(15, 12, 8"),
    ("rgba(4, 8, 16", "rgba(11, 9, 6"),
    ("rgba(5, 9, 18", "rgba(13, 11, 7"),
    ("rgba(3, 7, 16", "rgba(9, 7, 5"),
    ("rgba(2, 5, 12", "rgba(7, 5, 4"),
]

TARGETS = [
    "public/app/styles/theme.css",
    "public/app/styles/app.css",
    "public/app/styles/director.css",
    "public/app/styles/stage.css",
    "public/app/views/editor.js",
    "server/roomModel.js",
]

total = 0
for path in TARGETS:
    if not os.path.exists(path):
        continue
    s = open(path, encoding="utf-8").read()
    hits = 0
    for a, b in MAP:
        n = s.count(a)
        if n:
            s = s.replace(a, b)
            hits += n
    if hits:
        open(path, "w", encoding="utf-8").write(s)
    print(f"{path}: {hits}")
    total += hits
print("合计", total)
