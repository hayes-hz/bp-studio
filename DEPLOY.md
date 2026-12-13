# 部署与运维

面向把 BP Studio 部署到赛事现场机、内网服务器或云主机的使用者。
全部命令在项目根目录执行。

---

## 一、环境要求

| 项 | 要求 | 说明 |
| --- | --- | --- |
| Node.js | ≥ 18.0.0 | 只用内置模块，**不需要 npm install** |
| 内存 | ≥ 512 MB | 单进程，房间数据全在内存 + 单个 JSON |
| 磁盘 | ≥ 200 MB | 队徽与音频以 base64 存在 db.json 内 |
| 浏览器 | Chrome / Edge 近两年版本 | 导播台与直播端都依赖 WebSocket |
| OBS | 28+ | 浏览器源，1920×1080 |

Node 18 / 20 / 22 均已在 CI 验证。

---

## 二、启动

```bash
# 开发 / 现场
node server/index.js

# 换端口
PORT=9400 node server/index.js          # Linux / macOS / Git Bash
set PORT=9400 && node server/index.js   # Windows CMD
```

Windows 用户可直接双击 `启动.cmd`（自动开服务并打开浏览器）。

首次启动会自动完成三件事：

1. 创建 `server/data/db.json`
2. 创建 5 个管理员账号，**随机 12 位密码**
3. 把密码写入 `server/data/初始管理员密码.txt` 并打印到控制台

登录后立刻改密码，然后删掉该文件。

---

## 三、环境变量

| 变量 | 默认值 | 作用 |
| --- | --- | --- |
| `PORT` | `9381` | HTTP + WebSocket 监听端口 |
| `BP_DATA_DIR` | `server/data` | 数据目录。多实例部署时各指一个目录 |
| `BP_SECRET` | 由工作目录推导 | 登录 token 的 HMAC 密钥。**生产必须显式设置** |
| `BP_LICENSE_SECRET` | 源码内置默认值 | 授权码签发与校验密钥。**销售前必须设置** |
| `BP_CSP` | 内置策略 | 覆盖 CSP；设 `off` 关闭 |

### 关于 BP_SECRET

默认值由 `固定字符串 + 进程工作目录` 推导，换机器或换工作目录都会变，
表现为「已登录的 token 全部失效」。生产环境请显式设置：

```bash
BP_SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
```

把结果写进启动脚本或 systemd 的 `Environment=`。

---

## 四、授权体系

### 4.1 授权码结构

```
BP2-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXX
```

- 18 字节二进制：10 字节负载 + 8 字节 HMAC 截断签名
- 负载含：版本号、套餐、席位数、到期时间（unix 秒）、3 字节序列号
- Base32（RFC 4648，A–Z2–7）编码，5 字符一组

套餐与房间上限：

| 套餐 | 代码 | 房间上限 |
| --- | --- | --- |
| 免费版 | `free` | 1 |
| 专业版 | `pro` | 5 |
| 团队版 | `team` | 20 |
| 赛事定制版 | `ent` | 100 |
| 管理员 | — | 不限 |

### 4.2 签发流程

```bash
# 设置与部署端一致的密钥（务必只写一次，之后所有环节都用它）
export BP_LICENSE_SECRET='换成你自己的长随机串'

# 单枚
node tools/license_keygen.mjs issue --tier pro --days 30

# 批量 5 枚，导出 CSV 贴给客户
node tools/license_keygen.mjs issue --tier team --days 180 --count 5

# 校验客户报错的码
node tools/license_keygen.mjs verify BP2-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXX
```

也可以在「平台管理 → 授权管理 → 开通 / 续期」里直接签发并绑定账号，
页面上会给出授权码，复制发给客户即可。

### 4.3 绑定与续期规则

- 一枚授权码全局只能用一次，绑定后不能转给别的账号
- 同一账号激活多枚码，有效期累加
- 已有有效授权时，新码从原到期时间接续
- 仅剩试用期时，新码从试用结束日接续，不吃掉剩余试用
- 到期后自动回落免费版，房间数上限变 1，**已有房间不会被删除**

### 4.4 安全边界（重要）

当前实现是**对称签名**：签发端与校验端共用 `BP_LICENSE_SECRET`。

这意味着：

- 拿到服务端源码与密钥的人可以自行签发授权码
- 密钥一旦泄露，需要换密钥并重新签发所有授权码

要彻底防伪，需把校验搬到受控的激活服务器：本机只保存一个短期票据，
每次启动向激活服务器换取，票据过期即不可用。这部分未包含在本仓库内，
属于定制开发范围。

如果只是面向信任客户交付（现场机部署、客户不懂代码），对称签名足够用。

---

## 五、反向代理

生产建议挂 Nginx，加 HTTPS。**WebSocket 必须透传 Upgrade 头**。

```nginx
server {
    listen 443 ssl http2;
    server_name bp.example.com;

    ssl_certificate     /etc/ssl/bp.crt;
    ssl_certificate_key /etc/ssl/bp.key;

    client_max_body_size 16m;   # 队徽 / 音频上传，服务端限制 8MB，这里留余量

    location / {
        proxy_pass http://127.0.0.1:9381;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # WebSocket
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }
}
```

Nginx 不在时，服务会下发的 CSP 中的 `frame-ancestors 'self'` 会让第三方站点
无法用 iframe 嵌入 `/watch` 页面。需要嵌入时把域名加进 `BP_CSP`。

---

## 六、开机自启

### Windows

用「任务计划程序」建一个「计算机启动时」触发的任务，操作填：

```
程序：node
参数：server\index.js
起始于：<项目绝对路径>
```

勾选「不管用户是否登录都要运行」。建议同时把 `BP_SECRET` 与
`BP_LICENSE_SECRET` 写进系统环境变量。

### Linux（systemd）

```ini
# /etc/systemd/system/bp-studio.service
[Unit]
Description=BP Studio
After=network.target

[Service]
Type=simple
WorkingDirectory=/opt/bp-studio
Environment=PORT=9381
Environment=BP_DATA_DIR=/var/lib/bp-studio
Environment=BP_SECRET=换成你的密钥
Environment=BP_LICENSE_SECRET=换成你的授权密钥
ExecStart=/usr/bin/node server/index.js
Restart=on-failure
RestartSec=3
User=bpstudio

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now bp-studio
sudo journalctl -u bp-studio -f
```

---

## 七、备份与恢复

全部数据在 `db.json` 一个文件里（用户、房间、赛事、授权码台账）。

```bash
# 备份
cp "$BP_DATA_DIR/db.json" "db.json.bak-$(date +%Y%m%d-%H%M)"

# 恢复：停服务 → 覆盖 → 启动
```

建议在每场赛事结束后备份一次。文件损坏时服务会自动另存
`db.json.broken-<时间戳>` 并重建空库，不会静默丢文件。

---

## 八、升级

```bash
systemctl stop bp-studio
cp -r /opt/bp-studio /opt/bp-studio.bak-$(date +%Y%m%d)
# 解压新版本覆盖代码，保留 BP_DATA_DIR 不动
systemctl start bp-studio
```

数据结构向后兼容：新版本会补默认字段，不会删除旧数据。
跨主版本升级前先备份。

---

## 九、上线前安全清单

- [ ] `BP_SECRET` 已设为随机长串，不是默认推导值
- [ ] `BP_LICENSE_SECRET` 已设为随机长串，与签发端一致
- [ ] 5 个管理员账号的初始密码已全部改掉，`初始管理员密码.txt` 已删除
- [ ] 已确认 `server/data/` 不在版本控制里（`.gitignore` 已排除）
- [ ] 已挂 HTTPS，且 Nginx 透传了 WebSocket Upgrade
- [ ] 反向代理与防火墙只放行必要端口
- [ ] 已做一次完整备份并验证可恢复

---

## 十、排障

| 现象 | 排查方向 |
| --- | --- |
| 页面打不开 | 端口被占用；`PORT` 是否被环境变量覆盖 |
| 登录后立刻掉线 | `BP_SECRET` 变了（换工作目录 / 换机器） |
| 直播端不刷新 | Nginx 没透传 `Upgrade`；`/ws/room/<code>` 被拦截 |
| 画面缺图 | 用的是占位素材。放真实素材到 `public/assets/heroes/` 并改 `assets.js` |
| 授权码提示签名不匹配 | 签发端与部署端 `BP_LICENSE_SECRET` 不一致 |
| 授权码提示字符不合法 | 复制时漏字符或改动了字符，共 29 位 |
| 建房提示已达上限 | 当前授权房间数用满，激活更高版本或删除旧房间 |
| OBS 里没声音 | 浏览器源未勾选「通过 OBS 控制音频」；素材需自行放入语音文件 |
