# -*- coding: utf-8 -*-
"""亮金主题二次调整：暖白文字、金色氛围、去蓝调"""
import os

p = "public/app/styles/theme.css"
s = open(p, encoding="utf-8").read()

s = s.replace("   BP Studio · 深蓝金视觉系统", "   BP Studio · 亮金赛事视觉系统")

# 暖白文字
s = s.replace("--ink: #eef2fb;", "--ink: #f8f3e9;")
s = s.replace("--ink-2: rgba(238, 242, 251, 0.68);", "--ink-2: rgba(248, 243, 233, 0.70);")
s = s.replace("--ink-3: rgba(238, 242, 251, 0.44);", "--ink-3: rgba(248, 243, 233, 0.46);")
s = s.replace("--ink-4: rgba(238, 242, 251, 0.26);", "--ink-4: rgba(248, 243, 233, 0.28);")

# 背景：第二个光斑由冷蓝改为暖铜
s = s.replace(
    "radial-gradient(900px 520px at 8% 100%, rgba(76, 132, 240, 0.10), transparent 60%),",
    "radial-gradient(900px 520px at 8% 100%, rgba(170, 106, 30, 0.14), transparent 60%),"
)
s = s.replace(
    "radial-gradient(1200px 620px at 50% -10%, rgba(224, 180, 85, 0.10), transparent 62%),",
    "radial-gradient(1200px 620px at 50% -10%, rgba(224, 180, 85, 0.16), transparent 62%),"
)
s = s.replace("linear-gradient(180deg, #0c0a07 0%, #0a0806 100%);",
              "linear-gradient(180deg, #0d0b07 0%, #080705 100%);")

# 网格线改暖
s = s.replace("linear-gradient(rgba(120, 160, 255, 0.045) 1px, transparent 1px),",
              "linear-gradient(rgba(224, 180, 85, 0.055) 1px, transparent 1px),")
s = s.replace("linear-gradient(90deg, rgba(120, 160, 255, 0.045) 1px, transparent 1px);",
              "linear-gradient(90deg, rgba(224, 180, 85, 0.055) 1px, transparent 1px);")

open(p, "w", encoding="utf-8").write(s)
print("theme.css 已调整")

# 直播舞台的默认主题（房间新默认）
p = "server/roomModel.js"
s = open(p, encoding="utf-8").read()
s = s.replace("""    stops: [
      { pos: 0, color: '#1f1810' },
      { pos: 52, color: '#14100a' },
      { pos: 100, color: '#090705' }
    ]""",
"""    stops: [
      { pos: 0, color: '#241c12' },
      { pos: 52, color: '#16110b' },
      { pos: 100, color: '#0a0805' }
    ]""")
s = s.replace("bgColor: '#141009',", "bgColor: '#141009',")
open(p, "w", encoding="utf-8").write(s)
print("roomModel 默认主题已调整")
