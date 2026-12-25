# Zotero TaskFlow 本地存储规范

适用格式为 schema 1。所有路径以当前 Zotero 数据目录为起点。插件版本可以独立递增。新写出的独立 JSON 文件使用 UTF-8、两个空格缩进、LF 换行。字段名采用小驼峰，顺序不参与业务含义。字段列表、必填项和枚举值见 [JSON Schema](storage.schema.json)。

## 存储清单

| 相对路径或位置 | 类型 | 内容和生命周期 |
|---|---|---|
| taskflow-research.active.json | JSON，marker | schema 和 file 定位当前数据库。file 只能是工作区数据库文件名。 |
| taskflow-research/workspace-*.sqlite | SQLite，user_version 1 | 正式数据。事务提交后才通知工作台、侧栏和伴读窗口。 |
| taskflow-research/focus-cache.json | JSON，cache | 运行中的计时进度。约每 15 秒尝试更新一次。暂停、结束或正常退出并结算后清理。 |
| taskflow-research/backup.json | JSON，backup | 用户在设置中手动备份的最新快照。备份中已计入当次专注至备份时刻的时长，实际计时继续。 |
| taskflow-research/last-close.json | JSON，backup | 正常关闭时生成的最新快照。手动与退出备份各保留一份。 |
| 进程内 | 序列化快照、Map 和 Set | 视图数据和检索索引。提交时刷新，关闭时释放。可从主库重建。 |

## 日期、时长和标识符

- 时间戳为自 Unix 纪元起算的整数毫秒。since、through、start、end、createdAt、completedAt 和 savedAt 均按同一标准存储。elapsed 与 freeElapsed 是持续时间，单位也为毫秒。
- planned、due 使用本地日历日期 YYYY-MM-DD，空字符串表示未设置。界面中的时分秒和本地化日期只用于显示。
- 文献、分类、批注和笔记引用由文库编号、冒号和 Zotero key 组成。项目和任务使用独立的字符串 ID。projectId 为空字符串表示未分组。未关联文献的任务省略 paperId。
- focus 为 null 表示当前没有运行中的计时器。focus.taskId 为 null 表示自由专注。已结算区间按时间顺序存为左闭右开区间，不得重叠。暂停期间没有新增区间。
- 日常待办的 kind 为 todo，只能处于 todo 或 done 阶段，无文献、项目和研读模板。研读任务省略 kind。完成日期仅在 done 时存在。
- 布尔值使用 true 和 false。可选字段缺省时省略，仅 Schema 明确允许的位置使用 null。额外字段不被接纳。

## 正式记录

workspace 表只保存 singleton 为 1 的一行。revision 是工作区修订号。meta 是 JSON 文本，含 focus、settings、可选 freeElapsed 和 counts。counts 顺序固定为 projects、papers、tasks、candidates、results、sessions。

records 表每行的 id 是由记录集合名称和标识符组成的 JSON 数组文本。候选记录用项目与文献组合键，计时区间用数组索引，其余记录用各自的 ID。kind 标记集合，body 保存对应 JSON 对象，project_paper 用于约束项目与文献组合的唯一性。跨项目可共享同一篇文献。

| 集合 | Schema 定义 | 内容 |
|---|---|---|
| projects | project | 项目、关联分类、待初始化分类 |
| papers | paper | 文献标题、作者、年份和可用性 |
| candidates | candidate | 项目与文献的筛选关系、新增及忽略状态 |
| tasks | task | 名称、日程、阶段、重要性、累计时长和清单 |
| results | result | 批注或笔记的标识、标题或摘录、来源和归属 |
| sessions | session | taskId、start、end |

## 计时缓存示例

```json
{
  "format": "taskflow-focus-cache",
  "schema": 1,
  "database": "workspace-example-a.sqlite",
  "startedRevision": 42,
  "taskId": null,
  "since": 1798206000000,
  "through": 1798206015000
}
```

首次启动计时会生成 startedRevision。即使计时过程中修改了其他任务，该值也保持不变。只在主库仍记录未结束的计时时读取进度。数据库文件名、开始修订号、任务 ID、起点必须匹配，且终点须晚于起点并且不晚于当前时刻。过大、格式错误、跨库和过期的缓存会被忽略。重启后只结算至已确认的终点，保留暂停状态或已结算的任务时间。没有可用进度时舍弃未确认的区间。

## 备份与恢复

备份的顶层字段为 format、schema、savedAt 和 state。format 固定为 taskflow-research。state 保存上述集合、revision、settings、focus 和可选 freeElapsed。旧版同格式备份缺少 savedAt 时，兼容读取文件修改时间。新写入的备份始终包含 savedAt。

JSON 写入经过临时文件再替换。启动时检查 SQLite 完整性、行数、索引和字段。提交前核对当前数据库位置、修订号和记录数。若数据库无法打开，在设置中选择恢复。插件从两份备份中选用最近通过验证的快照，同一时间优先选修订号较大的快照。新库完成校验后才切换定位文件，保留原库。

**保护范围**　缓存更新会受进程挂起、磁盘写入失败等影响。异常退出可能损失最后一次成功保存之后的时间。数据库与 JSON 均未由插件加密，备份可能含标题和笔记摘录。两份备份与主库位于同一数据目录，无法抵御整盘损坏或整个目录被删除。请将重要备份另存至受保护的独立位置。不要将整个 taskflow-research 目录当作浏览器缓存清理。
