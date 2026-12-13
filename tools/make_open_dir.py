# -*- coding: utf-8 -*-
"""生成「打开目录.cmd」：双击即在资源管理器打开项目根目录"""
content = """@echo off
explorer "%~dp0"
"""
p = "打开目录.cmd"
data = content.replace("\r\n", "\n").replace("\n", "\r\n").encode("ascii")
open(p, "wb").write(data)
raw = open(p, "rb").read()
print("bytes", len(raw), "CRLF", raw.count(b"\r\n"),
      "loneLF", raw.count(b"\n") - raw.count(b"\r\n"),
      "nonascii", sum(1 for b in raw if b > 127))
