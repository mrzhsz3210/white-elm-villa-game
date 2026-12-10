# 白榆温特家别墅 · 剧情交接

在随附的 `white-elm-story.json` 中填写剧情正文。游戏源码中该文件位于 `public/story/white-elm-story.json`。沿用仓库的 `white-elm-story.schema.json` 和 `schema_version: 1`。保留模板已有的条目 ID。可新增符合 Schema 的条目。

## 正文与分支

- `opening` 在开局以全屏形式呈现。出生点的开场简洁文本会自动生成选项预览。
- `branch` 配置 `choices`。使用客户端已经实现的动作 ID。 `next_entry_id` 对应的条目须存在，并且实际行动之后产生的事件仍须命中它的触发条件。
- `scene` 在对局的演出区显示。 `ending` 只在已锁定的结局页显示，`ending_id` 须与实际结局相符。
- `visibility: "player"` 只包含实时可见的信息。 `visibility: "postgame_or_author"` 在结局的真相复盘里播放。引擎自身标为隐藏的事件也只能在复盘出现。
- `variants.immersive` 和 `variants.concise` 分别提供沉浸与简洁正文。支持 `immersive_v01`、`concise_v01` 等带编号的版本，以及 `default`。没有简洁文案时显示原版正文。客户端按事件和事实选择文案版本。
- `variants.scent` 写嗅觉卡。 `variants.sanity` 写理智侵蚀卡。实际扣减数值由引擎给出。理智、时间、物品、猎手位置和结局都以事件事实为准。
- `status: "draft"` 允许留空。各条目有可播放内容、分支具备选项时可切换为 `ready`，然后执行 `npm run build` 检查。

## 开局与高光事件

| `trigger.event` | 可用事实与用途 |
| --- | --- |
| `game.lobby_opened` | 总开场，模板 `opening.lobby` |
| `game.spawn_selection_opened` | `mode` 是 `dawn` 或 `endless`，用于出生点选项 |
| `game.started` | `room_id` 为 `own` 或 `hall`，`spawn` 为 `bedroom` 或 `entryway` |
| `myrrh.watch.started` | 没药发出一轮警告，`hunter_id` 为 `myrrh`，另有 `spot_id` |
| `myrrh.watch.empty_spot_discovered` | 隐藏视角，没药打开空藏点，带 `room_id` 和 `spot_id` |
| `myrrh.watch.sanity_surrender` | 警告期间进入理智终局，`ending_id` 为 `sanity_collapse` |
| `hunter.seen` | `hunter_id`、`seen_room_id` 和 `same_room`，仅真实目击 |
| `fennel.aura.sampled` | `aura` 为层数，`covered` 为是否在气场中 |
| `tonka.arrived` | 第七轮正门入场 |
| `tonka.trail.followed` | 隐藏视角。 `from_id`、`target_id` 与 `cream` 标明气味线索 |
| `hunter.gathering` | 结局后的隐蔽汇合记录，带 `hunter_id`、`door_count` |
| `game.ended` | `ending_id`、`reason`、`survived_turns` 和 `photo` |
| `egg.crossdress.photo` | 穿戴时进入失败终局的留影演出，带 `ending_id` |

## 动作与状态事件

| `trigger.event` | 可用事实 |
| --- | --- |
| `player.moved`、`player.window_climbed` | `from_id`、`target_id`、`silent`，翻窗另有 `window_id` |
| `player.hid`、`player.left_hide` | `spot_id`，躲入另有 `closed` |
| `player.door_changed` | `open`、`room_to` |
| `player.disguised` | `item_id`、`hunter_id`、`cursed` |
| `player.shadow_started` | 本轮隐匿已开启 |
| `villa.secret_discovered` | `source` 为 `wall`、`witness` 或 `ledger` |
| `villa.lock_held`、`villa.lock_broken` | 反锁挡住推门或门锁破坏，前者有 `layers` |
| `villa.crate_discovered`、`crate.opened` | `crate_id`，后者另有木箱主人的 `hunter_id` |
| `collectible.found` | `collectible_id`、`hunter_id`、`item_kind`、`source` |
| `item.picked_up`、`item.used`、`item.thrown` | `item_id`，投掷另有 `target_id` |
| `sanity.lost`、`sanity.restored` | `amount`、`source` |

规则事件也提供玩家当时的 `room_id`、`floor`、`mode` 与 `spawn`。猎手的实际位置只由相应目击或隐藏事件提供。剧情 ID 和事实请用于触发匹配，正文请使用玩家能读懂的房间名、人物名和木箱描述。

### 理智损失来源

`crate_shock` 为初开木箱冲击，`insole` 为拾取硅胶垫，`ledger` 为翻看手账，`myrrh_scent` 为没药本体气息，`myrrh_decoy` 为诱饵，`myrrh_curse` 为穿衣诅咒，`crate_scent` 为封闭箱内的持续源，`fennel_sight` 为真实视线中的茴香。

### 结局 ID

`dawn` 黎明胜利、`early_escape` 提前脱身、`captured` 被捕获、`exposed` 离屋暴露、`sanity_collapse` 理智沦陷、`surrender` 主动投降、`instant_surrender` 开局秒投、`mind_control` 胜利前的脑控彩蛋。

### 可用分支动作 ID

`game.choose_bedroom` 和 `game.choose_entryway` 用于出生点。对局内可以使用 `action.wait`、`action.wall`、`action.stealth`、`action.leave_hide`、`action.search_socks`、`action.search_crates` 和 `action.lock`。其中 `action.search_crates` 打开九箱选择，实际木箱操作确定后结算。各动作继续遵守普通合法性和预算。

### 房间事实值

| 楼层 | 对应关系 |
| --- | --- |
| B1 | `landing` 楼梯平台、`cellar` 酒窖、`storage` 仓库 |
| 1F | `hall` 门厅、`west` 西走廊、`east` 东走廊、`game_room` 娱乐室、`living` 客厅、`dining` 餐厅、`kitchen` 厨房、`bath` 浴室、`wc` 厕所、`tonka_bedroom` 零陵香卧室、`fennel_bedroom` 茴香卧室 |
| 2F | `upstairs` 走廊、`study` 书房、`office` 办公室、`own` 主角卧室、`myrrh_bedroom` 没药卧室 |

美术通过前端的 `src/presentation_map.ts` 与 `public/assets/art/` 接入。剧情条目沿用 Schema v1 中的字段。
