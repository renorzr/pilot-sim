# QA 产物维护

正式构建和测试从当次检出加载源码与正式资源。作者工具使用
[源码锁](../ops/assets/qa-source-lock.json) 校验历史迁移输入。地图源数据内含
原始 ODbL 快照，双流快照按字节切片，工具在批次内重组并验证原始 SHA-256。
上海 `features.json` 是由固定 OSM 快照提取的中间结果。听审工具读取固定的
历史审查和按源音频哈希索引的对齐结果。清理前保留原始录音及其他无法重建的素材。

## 工作目录与证据

| 调用位置 | 输出位置 |
| --- | --- |
| 普通 Ticket 和集成验证 | 从所用检出调用 `npm --prefix game run test:impact` 或 `node ops/run-checks.mjs`，报告在该检出的 `qa/runs/<runId>/` |
| Workbench 构建 | Backend 从 `WORKBENCH_SOURCE_DIR` 执行固定源码配方，素材缓存和站点检查报告分别写入该检出的批次，发布产物由冻结部署管理 |
| GitHub Actions | 从 CI 检出生成报告，现有上传步骤归档 `qa/runs/` |
| 手动检查 | 在任务检出调用对应入口。运行路径以脚本所在的 Git 根为准，启动目录和显式输出路径也须归属同一检出 |

`ops/run-checks.mjs` 为每次调用分配独立目录。迁移后的浏览器检查会输出批次位置，
并在批次内保存截图和报告。供 Vite 开发服务器加载的 HTML 夹具位于
`game/tests/fixtures/browser/`。使用 Web 预览或需要保留证据时，通过包装入口附带引用。

```sh
node ops/qa/run.mjs run --retain preview:my-review -- node ops/check-hongkong-menu-ui.mjs http://127.0.0.1:18941/
node ops/qa/run.mjs inspect
node ops/qa/probe-us1549-return.mjs LGA-22 4500
```

包装器以 `PILOT_QA_RUN_DIR` 提供绝对批次路径。作者工具可在同一包装器内顺序
运行各处理阶段。报告入口允许指定尚不存在的 `qa/runs/<runId>`。恢复报告时
从旧批次读取检查点，结果写入新批次。香港的原有 CDP target 参数和跑道接触的
`--resume` 还需要 `PILOT_QA_RESUME_RUN` 指向当前检出内的旧批次 ID。
香港图集编译使用 `node ops/build-hongkong-gallery.mjs <runId>`。
迁移后的 `PILOT_*_QA_OUTPUT` 参数接收批次内的路径。保留供续跑的 CDP 标签页时，
批次保存该标签页的引用。长期证据应转存到正式验收附件。

`run.json` 记录工作区、Ticket、Git 提交、输入、保留引用、运行状态和终态文件清单。
被中断、状态未收尾、含保留引用、含未知路径、文件发生替换或存在挂载点/链接时，
项目侧检查会报告跳过原因。后台浏览器、作者工具与预览还应由 Workbench 的独立
生命周期检查保护。基准测试的独立检出位于 `.cache/qa-benchmark-snapshots/`，汇总
和缓存写入调用方的批次。无线电播放夹具和录音审核报告也写入批次。连续执行跑道
录音生成与审核时使用同一批次，两个工具在其中共享 `runway-radio/`。

## 历史盘点与手动清理

```sh
node ops/qa/inventory.mjs /path/to/owning-checkout > inventory.json
node ops/qa/cleanup-history.mjs --project /path/to/owning-checkout --approval /path/to/reviewed.json
```

盘点按路径记录候选分类、文件标识、逻辑字节与实际分配字节。迁移和容量见
[迁移清单](qa/migration-manifest.json)。扩展名分类仅供人工复核。审批文件包含
`version: 1`、绝对 `checkout`、`protected` 路径数组、`approved` 数组。路径相对于
`qa/`，每条审批使用盘点记录里的 `path` 和 `identity`。核对已解除依赖、无预览、
任务或部署引用后再批准文件。挂载、链接、源目录、受保护路径和未知类型保留。

正式执行须从归属检出启动，在排他的维护窗口重新核实外部引用和写入进程后，
增加 `--apply --quiescent`，并将输出保存到 `qa/` 之外的日志。脚本对目录加锁，
逐一复核审批和文件身份。重复执行记录已不存在的文件，释放量按删除文件的磁盘
分配块估算。迁移、盘点和预演发生在 Ticket 工作区，主检出本轮实测仍占
1,434,394,624 字节。

## Workbench 回收接入

项目策略见 [policy.json](../ops/qa/policy.json)。当前安装的 Workbench 在任务释放
与接受、集成处理后检查队列，在项目空闲时按现有周期重试。源码里的
`assertDisposableIgnoredFiles` 仍拒绝非空 `qa/`。项目检查 `inspect` 只判定
自身产物能否随整个工作区回收，无法确认可恢复任务、未验收预览、合入结果或部署版本。
临时 Git 检出实测中，空检出通过了已安装 Workbench 的忽略文件检查。加入已完成、
无保留引用且通过项目侧 `inspectRuns` 的批次后，该 Workbench 检查仍拒绝 `qa`。

Backend 接入应由工作台仓库完成。现有资源回收资格检查在项目写入互斥范围内，
对 `qa/` 识别匹配的已验收策略并独立校验清单及实际内容。后台服务应使用受信实现
解析数据，避免执行待回收工作区中的脚本。保留现有验收合入、Git 成果、任务、进程、
锁、路径、挂载、符号链接及当前与回退部署保护，并在实际删除前复核资格。空闲回收
结果需记录删除目录、容量及跳过原因。当前 Ticket 的授权范围只有项目工作区，
尚无真实自动回收记录。
