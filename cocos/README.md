# 小羊啃草 Cocos 重做版

bo 2027-01-01 决定：使用 Cocos Creator 3.8 重做。旧 Three.js/Canvas 版保留在 `redo-2027`
分支回退，本工程在仓库 `cocos/` 目录，分支 `cocos-2027`，不动 main、不提审、不发布。

## 玩法（硬规则）
- 一块块彩色草皮（绿/黄/蓝/红）拼出图案（爱心/羊脸/花/小屋/旋风/城堡，共 6 关）。
- 羊有不同颜色（彩色围巾标识），每只羊只能吃同颜色的暴露草皮；吃掉消失、无下层揭示；吃完通关。
- 点队首羊派进等候圈自动啃草，连吃加速；卡住可看激励视频 +1 等候圈（完整看完才奖励，每关上限 3 次）。
- 个人主体 IAA-only：只有激励视频，无内购、无分享奖励。声音默认开，进游戏直接玩。
- 首关 8x8 大块，后续 10x10；随机乱派胜率约 97/99/100/90/100/71%，末关有挑战。

## 结构
- `assets/main.scene`：最小场景（Canvas + Main Camera + GameRoot），其余全部代码动态搭建。
- `assets/scripts/Game.ts`：预渲染真实草叶草皮精灵等距排布（`tools/make-tiles.py` 从真实草砖照片
  染色生成 tile-c0..3 + island，低多边形面片路线已作废删除）、精灵羊队列/等候圈、粒子、HUD、胜负/救援、广告、声音、分享。
- `assets/scripts/logic.ts` / `levels.ts`：纯逻辑（无 cc 依赖），可 node 测试。
- `assets/resources/`：背景/羊/围巾/UI/草皮精灵/音频，共约 0.85MB，主包远低于 4MB。
- `build-configs/wechatgame.json`：微信构建配置（appid 为空，CI 从仓库根 project.config.json 注入，不入库打印）。

## 本地测试
```bash
npx typescript@5.4 tsc assets/scripts/logic.ts assets/scripts/levels.ts \
  --outDir /tmp/cocos-logic-test --module commonjs --target es2020 --strict
node tools/test-logic.mjs /tmp/cocos-logic-test
```

## 构建路线
优先 GitHub Actions `windows-latest`（`.github/workflows/cocos-wechat.yml`，push 到
`cocos-2027` 触发）：探测官方直链 `download.cocos.com/CocosCreator/v3/..._Windows.zip`
（3.8.8→3.8.0），解压免 Dashboard 登录，CLI 构建：
`CocosCreator.exe --project <cocos目录> --build "configPath=<绝对路径>.json"`（退出码 36=成功），
产物 `build/wechatgame/`，再用 `tools/upload-wechat.mjs` + 现有 secret 上传开发版 1.0.16 并生成预览 QR。
预估单次 8–15 分钟 Windows（约 $0.08–0.15），Creator 有缓存。

若 CI 装 Creator 不可行，bo 只需在一台 Windows/Mac 上：
1. 装 Cocos Dashboard，登录后下载 Cocos Creator 3.8.x；
2. Dashboard 打开本 `cocos/` 目录；
3. 菜单 项目→构建发布，平台选「微信小游戏」，填 AppID（与现有小游戏一致），点构建；
4. 微信开发者工具导入 `cocos/build/wechatgame` 预览/上传，或把产物发回 Muse 上传。
