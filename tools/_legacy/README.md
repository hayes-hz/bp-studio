# 历史脚本（不参与构建）

这些文件是开发过程中的一次性工具，保留仅为追溯，**不要在生产环境执行**。

| 文件 | 原用途 | 现状 |
| --- | --- | --- |
| `gen_data.py` | 从原始数据生成 `public/app/data/heroes.js` | 已失效：英雄数据不再内嵌素材地址，改由 `assets.js` 解析 |
| `patch_league_routes.py` | 批量改联赛路由 | 已执行完毕，改动已在源码中 |
| `patch_panel_bg.py` / `patch_warm_gold.py` | 调整面板背景与配色 | 已执行完毕 |
| `migrate_gold.py` | 配色从冷色迁移到暖金色 | 已执行完毕 |
| `smoke_test.py` / `league_test.py` / `admin_test.py` | 早期 Python 接口测试 | 已由 `tools/api_test.mjs` 取代 |

替代方案：

- 接口验收 → `node tools/api_test.mjs`
- 授权码自测 → `node tools/license_test.mjs`
- 模板编译自检 → `node tools/template_check.mjs`
- 素材替换 → 见 `public/assets/heroes/README.md`
