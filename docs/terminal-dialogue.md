# 白榆深夜终端角色包

白榆深夜终端将分时门禁、戒烟和原有别墅游戏放在三个入口中。值班角色为没药（`myrrh`）、零陵香（`tonka`）和茴香（`fennel`）。终端根据业务状态发出事件、确定说话人并选择整套动作和对白。显示的应用、计时和拦截状态来自终端，角色包中的文本负责演出。

- [事件目录](../public/terminal-dialogue/events.json)列出 D01–D05、G01–G15、S01–S12、C01–C09 和 M01–M07，包含事件键、触发条件、说话人和变量。
- [JSON Schema](../public/terminal-dialogue/character-pack.schema.json)定义本地导入格式。[内置角色卡](../public/terminal-dialogue/examples/)随 APK 安装，即可出演和预览，也可单独下载并导入。

## 编写和验收

每个 JSON 文件对应一位主演。填写 `version: 2`、`role`、`name`、`address`、`traits` 和可选 `dutyTitle`。常规情境写在 `events` 里。目录中以 `milestones.` 开头的事件放在 `milestones` 下，去掉前缀，例如 `milestones.day_1` 写成 `"milestones": { "day_1": [...] }`。M01 通用句按 `quit.milestone` 写在 `events` 中。

同一套演出必须把 `id`、可见动作 `action`、说出口的对白 `line` 放在同一个对象里。可以补上 `reactions`（元素含同伴 `role` 及 `action` 或 `line`）以及 `afterAction`。文案按纯文本渲染，使用 `{address}` 一类花括号变量。命令会检查当前写作点允许使用的变量、重复差分编号和角色归属。

```json
{
  "version": 2,
  "role": "fennel",
  "name": "茴香",
  "address": "你",
  "traits": [],
  "events": {
    "craving.start": [
      { "id": "V01", "action": "茴香放下手中的表。", "line": "倒计时 {duration}，现在开始。" }
    ]
  },
  "milestones": {}
}
```

每次发起一轮新的「我想抽烟了」，终端从该场景、该角色的全部差分中抽一套，允许随机重复抽中同一套。计时更新、转屏和重新进入页面沿用同一事件的差分。同一角色在同一场景内的差分编号须唯一，超过十套可继续使用 `V11`、`V12` 等编号。S06、S07 或急救中提前登记的 C09 接 S08/S09/S10 中的一个结尾。结尾沿用同一个角色和差分编号，例如 S06 的 `V04` 接 S08 的 `V04`。急救由开场值班者收尾，25%、50%、75% 分别由没药、茴香、零陵香接力。缺少中段专属稿时使用 C06，缺少里程碑专属稿时使用 M01。局部包的其余空缺沿用该角色的内置稿或状态演出。

`address` 来源于本次出演角色。时长变量已经带单位，短倒计时可为 `MM:SS`，截止点为设备本地 `MM/DD HH:mm`。把值直接放进句子即可。原生门禁的遮挡页用同一个目录和角色包读取动作、对白及署名；遮挡的应用名称、原因和截止点由原生状态单独给出。

| 变量 | 取值 |
| --- | --- |
| `app`、`quota`、`used` | 本次命中的应用名称、单款额度及该时段用量 |
| `scope`、`endsAt` | 手动反锁范围、反锁或排班截止时间 |
| `remaining`、`duration`、`elapsed` | 相应场景的剩余、总时长、已过时长 |
| `streak`、`previousStreak` | 连续未抽烟时长及本次登记刚结束的时长 |
| `todayCount`、`gap`、`shortfall`、`nextEligibleAt` | 本地今日真实登记支数、两支实际间隔、距原间隔目标还差的时长、重新开始后的达标时间 |
| `drawApp`、`singleLockDuration`、`singleLockUntil`、`singleLockRemaining` | 抽中的外部娱乐应用、单款锁原时长、截止时间及当前剩余时长 |
| `wins`、`milestone` | 已计入本轮的累计急救胜场、里程碑名称 |
| `ending` | 刚看完的别墅结局标题 |

## 本地预览与交稿

用 Node.js 24 执行以下命令。局部检查适用于一位角色或部分写作点。完整检查要求三个 v2 角色包，每角色填齐目录中的 48 个写作点和 `V01`–`V10`，共至少 1,440 套。14、30、90 天是预留档位，完整检查也计入。

```sh
npm ci
npm run dialogue:check -- public/terminal-dialogue/examples
npm run dialogue:check -- /path/to/character-packs
npm run dialogue:check -- /path/to/character-packs --complete
npm run dev
```

在终端点「角色包 → 选择本地 JSON」。文件可包含一个角色对象，或由不同角色对象组成的 JSON 数组。通过校验的稿件会保存为待应用稿，退出后可继续预览或应用。点「应用」后，这些稿件才参与实际演出。选择角色、场景、差分，主段可选择不同的结尾。可以清除待应用稿、导出已应用的版本或按角色恢复默认。读取失败时沿用上一份有效配置。旧 v1 事件值可以是字符串或字符串数组，导入时保留原对白并补一个中性动作。

三位角色的内置稿可直接进入「角色包」预览。自订角色包应用后优先出演，缺少的场景沿用同一角色的内置稿。新增剧情在首次放行受控应用、归零配额、保存配额规则、恢复门禁服务或看完别墅结局回到终端时出演。
