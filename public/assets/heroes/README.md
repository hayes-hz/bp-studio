# 素材目录（可选）

仓库**默认不含任何第三方版权素材**。英雄头像、立绘、召唤师技能图标由
`public/app/data/assets.js` 生成内置 SVG 占位图，开箱即用。

需要真实素材时，把文件放进本目录，然后修改 `assets.js` 里的 `ART_CONFIG`：

```js
export const ART_CONFIG = {
  avatarBase: '/assets/heroes',   // 头像
  fullBase:   '/assets/heroes',   // 立绘
  voiceBase:  '/assets/heroes',   // 英雄语音
  spellBase:  '/assets/heroes/spells', // 召唤师技能图标
  ext: 'png',
  voiceExt: 'mp3'
}
```

## 文件命名

以英雄官方编号 `sid` 为准（见 `public/app/data/heroes.js` 的 `sid` 字段）：

| 类型 | 文件名 | 示例 | 建议尺寸 |
| --- | --- | --- | --- |
| 头像 | `<sid>.png` | `155.png` | 256×256 |
| 立绘 | `<sid>-full.png` | `155-full.png` | 900×1200 或更高，透明背景最佳 |
| 语音 | `<sid>.mp3` | `155.mp3` | 单条 ≤ 300 KB |
| 技能图标 | `spells/<id>.png` | `spells/80115.png` | 128×128 |

`ext` 可以改成 `jpg` / `webp`，`voiceExt` 可以改成 `wav` / `ogg`。

## 版权提示

素材需自行取得授权。仓库作者不随包分发任何游戏官方美术资源，
使用者应确保所放入的素材具备合法来源与商用授权，相关责任由部署方承担。
