# 白榆病娇系统

Windows 和 Android 共用 React、TypeScript 与 Vite 界面及同一套回合引擎。应用运行时从内置资源读取剧情和图片，存档保存在本机。Windows 便携程序使用 Electron，Android 使用 Capacitor 与系统 WebView。

终端提供「门禁」「戒烟」「别墅」三个入口。Android 经用户授权后可统计并拦截指定娱乐应用。Web 与 Windows 可预览门禁和戒烟演出，并运行原有离线别墅游戏。

APK 默认收录没药、零陵香和茴香的演出，安装后即可使用。可在「角色包」里预览剧情或应用自己的 JSON。参见 [角色包写作与校验](docs/terminal-dialogue.md)和 [Android 接入说明](docs/terminal-android.md)。

![白榆温特家别墅的门厅](public/assets/art/cg_cover_villa.png)

## 下载试玩

从 [GitHub Releases](https://github.com/mrzhsz3210/white-elm-villa-game/releases/latest) 下载 Windows x64 便携版或 Android 测试 APK。Windows 双击即可进入游戏。Android APK 使用测试签名，安装流程随设备设置而异。

## 游玩

- **黎明破局**可以撑过二十回合，或集齐六件收集品后从正门离开。**无尽黑夜**持续到捕获、失控或主动投降。
- **战术预演**按顺序排入最多两个主动作和一个微动作，移动最多一次。选「确认执行」结算。**极简直出**点一个快捷行动就结算。回合推进十秒游戏时间。
- 在地图上切换楼层，或从当前房间的门、窗按钮选择路径。暗门发现前保持隐藏。实时猎手头像仅随目击显示。
- 暂停菜单可以导入、导出或复制 `【白榆存档快照】`。快照的后台数据含剧透。应用接受本客户端结构的完整纯文本或 JSON 快照。缺少必填状态的旧对话快照会显示校验结果。
- 终局的「真相复盘时间轴」显示本局实际触发的隐藏事件。

## 音效

主菜单和暂停菜单都可以开关音效，设置保存在本机。理智降低、炽热锁定或「明知故纵」会逐步加快心跳。门闩、木箱、翻窗和高跟鞋声随实际结算播放。高跟鞋声沿用听觉判定，隔着门墙时更闷。护足霜导致的静音翻窗保持安静。

11 个 WAV 音效随包离线加载。使用 Python 3.10 以上版本和 NumPy，可运行 `python scripts/make-sfx.py` 重新生成原始音效。

## 构建

涉及 Android、前端或剧情资源的改动推送到 `main` 或提交拉取请求时，会触发[安卓测试](https://github.com/mrzhsz3210/white-elm-villa-system/actions/workflows/android.yml)。在该页也可以用 **Run workflow** 手动重跑。流程执行 Node 测试、前端打包和原生单元测试，在 Android 10 和 Android 15 上检查离线权限与内置资源，并在 Android 15 上实际启动终端、验证 WebView 首页。两台模拟器均为全新环境，未授予无障碍权限。

每次运行的 Artifacts 保留测试报告 7 天。此流程不使用个人签名，不发布安装包。覆盖安装、系统授权和机型相关行为仍需在目标设备上验证。

开发依赖使用 Node.js 24 与 npm。Android 构建使用 JDK 21、Android SDK 35 与仓库内 Gradle Wrapper。

```powershell
npm ci
npm test
npm run build
npm run preview
```

Windows 便携程序生成到 `release/`。

```powershell
npm run package:win
```

在已设置 `JAVA_HOME` 和 `ANDROID_HOME` 的环境中生成测试 APK。输出位于 `android/app/build/outputs/apk/debug/`。

```powershell
npm run sync:android
Set-Location android
.\gradlew.bat :app:assembleDebug
```

用 `npm run dev` 启动开发界面。浏览器验证脚本使用 Playwright Chromium 或本机 Edge。先以 `npm run preview -- --port 4182` 启动预览，再运行 `node scripts/smoke.mjs`、`node scripts/smoke-audio.mjs` 和 `node scripts/smoke-terminal.mjs`。使用 Edge 时将 `WHITE_ELM_BROWSER` 设为 `msedge`。

## 代码与数据

| 入口 | 职责 |
| --- | --- |
| `src/game/world.ts` | 19 个室内节点、事件门边、11 对精确窗格、九箱、固定道具与界面名称 |
| `src/game/player.ts`、`turn.ts`、`hunters.ts` | 顺序预演、五阶段结算、猎手情报、确定性随机数和终局 |
| `src/game/saves.ts` | 快照校验、纯文本导入导出、本机进度 |
| `src/story.ts`、`public/story/` | 仓库 v1 Schema、剧情库、版本匹配、分支及可见性 |
| `src/presentation_map.ts`、`public/assets/art/` | 事件及结局的美术映射和 18 张本地图片 |
| `src/audio.ts`、`src/audio-cues.ts`、`public/assets/audio/` | 离线音效、心跳与按回合播放 |
| `desktop/`、`android/` | Windows 便携壳、Android 原生壳和 Android 文件选择器 |

剧情交接见 [STORY.md](STORY.md)。原始出图提示词见 [ART.md](ART.md)。

## 规则取值

基线为同作者的聊天版游戏规则 v2.4.0。「明知故纵」沿用剧情模板中的既有事件。当前裁决为没药主动检查玩家所在的闭合藏身处时先警告一次，下一轮履行搜查。玩家若已离开，后台记录她打开空藏点的事件。隐匿继续按正常的搜查豁免规则结算。

聊天主持自由分配的内容在客户端使用确定的判据。猎手日常依各自巡查顺序和可获取的情报行动，空找三轮后转层。茴香的视线、气场与没药的气息以房间节点和当前门边抽样。每组木箱由一双鞋、一个初开冲击箱和一件可取物构成。冷香护足霜、微潮丝巾与穿衣伪装的持续回合从使用回合开始计。原始规则采用动作费用和已完成回合数校验时间。

