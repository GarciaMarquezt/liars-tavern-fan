# 骗子酒馆 · 非官方同人网页小游戏

纯前端、免安装、打开链接就能玩的中文吹牛酒馆小游戏：**暗牌吹牛**与**骰子吹牛**两种玩法，支持 2–5 人单机对战或通过邀请链接联机。

> 在线试玩：<https://liars-tavern-fan.space.mcode.cn>

## 声明

- 本项目是**非官方同人作品**，与任何商业游戏、影视或品牌无关。
- 6 个角色、表情、牌面、界面视觉与全部音效均为本项目原创或实时合成，不包含任何商业游戏的素材或 Logo。
- 音效由浏览器 Web Audio 实时合成，没有音频文件。

## 功能

- **角色与人数**：6 个原创角色（莫里斯、薇拉、奥托、露娜、阿福、老乔），每人 7 套 SVG 表情；2–5 人，位置不够由电脑补齐。
- **两种玩法**：
  - **暗牌吹牛**：40 张牌（王冠 / 匕首 / 毒药各 12 张 + 小丑 4 张，小丑为万能牌）。每人起手 5 张，每次扣 1–3 张并累计叫数；上家出完牌后只能质疑或认栽，质疑则翻开桌上全部暗牌验真。
  - **骰子吹牛**：每人 5 颗骰子，1 点万能；只能叫 2–6 点，至少从 2 个起叫；加注须加数量或同数量叫更大点；开盅验点。
  - 每人 3 条命，被罚酒扣命，最后存活者获胜。
- **联机**：创建房间得到 5 位房间码与邀请链接，好友打开链接或输入房间码即可入座；每位玩家只收到自己的手牌 / 骰子；刷新页面自动回原座位；短暂掉线给 4 秒重连宽限，超时后由电脑临时托管。
- **反馈表现**：亮牌 / 开盅动画、角色表情随局势变化、发牌 / 扣牌 / 叫点 / 质疑 / 翻牌 / 罚酒 / 出局 / 胜负等合成音效，右上角声音开关记忆在 localStorage。
- **其他**：玩法说明弹窗、确认弹窗、再来一局、回大厅调玩法 / 换人数 / 切模式、房主解散房间、退出清理。
- **窄窗口适配**：手机竖向堆叠布局；轮到玩家时自动把手牌与操作按钮滚进视野，360×740 的 5 人局下也能完整看到手牌和按钮。

## 联机怎么实现的

没有自建服务器，采用「静态前端 + 房主权威 + 公共 MQTT over WSS」：

- 房主浏览器持有完整牌局状态并负责推进 AI、亮牌和超时；每位客人只收到 `viewFor(state, clientId)` 裁剪后的个人视图，其他玩家的底牌只在揭示阶段进入 `reveal`。
- 传输走公共 MQTT 通道（主用 EMQX `wss://broker.emqx.io:8084/mqtt`，另有 HiveMQ / Mosquitto 备用），邀请链接带房间码与备用通道序号。
- 房主与客人各自维护心跳；房主掉线时客人等待重连，客人掉线时由电脑托管。
- 公共通道没有 SLA，适合朋友间娱乐；建房时主通道连不上，房主端会自动尝试下一个备用通道。

## 本地运行

需要 Node.js 18+（开发时使用 Node 24）。

```bash
# 直接运行（无需安装依赖即可启动静态服务）
node scripts/dev-server.mjs
# 打开 http://127.0.0.1:4173/
```

```bash
# 仅当需要更新 vendor/mqtt.min.js 或跑浏览器测试时安装依赖
npm install
node scripts/copy-vendor.mjs   # 从 node_modules/mqtt/dist 复制 mqtt.min.js 到 vendor/
```

页面是纯静态多文件结构，无构建步骤：`index.html`、`styles.css`、`favicon.svg`、`js/`、`vendor/mqtt.min.js` 就是可直接部署的站点文件（本地测试用的 `scripts/`、`tests/`、`node_modules/`、`screenshots/` 不需要上传）。

## 测试

```bash
npm test                     # 规则引擎 tests/engine.test.mjs + 掉线宽限 tests/host.test.mjs
npm run test:net             # 真实公共 MQTT 通道冒烟测试（需要联网）
node scripts/ui-smoke.mjs    # 首页桌面 / 手机宽度检查（无头 Chrome）
node scripts/ui-game.mjs     # 本地暗牌 / 骰子对局交互与窄屏手牌尺寸检查
node scripts/ui-qa-extra.mjs # 5 人局 @ 360×740 与 320 宽度首页检查
node scripts/ui-online.mjs   # 双浏览器联机端到端（需先启动 dev-server；可用 BASE_URL 指向线上）
```

- `tests/engine.test.mjs` 含 2 种玩法 × 2–5 人 × 14 个种子的 112 局 AI 全自动收敛测试、视图不泄露校验与规则校验。
- `tests/host.test.mjs` 覆盖「掉线宽限内重连不被电脑代打」与「超过宽限电脑才接管」。
- 浏览器测试通过 `playwright-core` 驱动本机 Chrome，脚本里 `CHROME` 常量按本机路径调整。

## 目录结构

```
index.html            页面骨架（首页、联机大厅、牌桌、弹窗容器）
styles.css            全部样式（暗色酒馆主题 + 响应式）
favicon.svg           图标
js/
  engine.js           纯规则引擎：发牌、动作校验、AI 决策、视图裁剪、重赛 / 回大厅
  host.js             权威牌局控制器：AI / 托管调度、亮牌计时、掉线重连宽限
  net.js              联机协议：HostRoom / GuestRoom、心跳、加入 / 恢复 / 广播 / 拒绝
  characters.js       6 个原创角色的 SVG 头像与 7 种表情
  audio.js            Web Audio 实时合成音效与开关记忆
  app.js              界面与交互：入座、大厅、牌桌渲染、亮牌与终局遮罩、规则弹窗
  ticker-worker.js    后台标签页用的计时 Worker
vendor/mqtt.min.js    mqtt.js 浏览器包（MIT，本地化避免依赖外网 CDN）
scripts/              本地静态服务、vendor 复制与浏览器 UI 测试脚本
tests/                规则引擎、掉线宽限与联机冒烟测试
```

## 第三方依赖

- [mqtt.js](https://github.com/mqttjs/MQTT.js)（MIT）：浏览器端 MQTT over WSS 客户端，`vendor/mqtt.min.js` 为其 dist 文件。
- [playwright-core](https://github.com/microsoft/playwright)（Apache-2.0，仅开发依赖）：驱动本机 Chrome 跑界面与联机测试。
