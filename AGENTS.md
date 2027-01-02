# 项目素材管理

以下规则适用于整个仓库。命令从仓库根目录执行。修改游戏时同时遵循 [game/AGENTS.md](game/AGENTS.md)。存储布局、权限和恢复步骤见 [OSS 素材管理与发布](docs/ASSET-STORAGE.md)。

## 制作与入库

OSS 保存正式素材。Git 只跟踪相关代码、生成器、配置、版本清单、来源和许可。不要把模型、贴图、录音、地景或制作原件提交到 Git，也不要用 `git add -f` 绕过忽略规则。

**生成或修改素材后，必须在交付 Ticket 前完成本地入库。** pre-push 只读取待推送提交中的清单，不会扫描工作目录。只改代码时无需重新快照。

1. 开工前用 `npm --prefix game run assets:pull` 补齐运行素材和构建输入。涉及私有原件时另运行 `npm --prefix game run assets:pull-sources`。先保护已有修改，遇到冲突不要覆盖。
2. 按下表处理实际改动。若同时修改源文件和运行成品，两类都要入库。快照会扫描整个类别，先确认输入齐全，并移走临时文件和未选用的候选版本。

| 素材 | 操作 | 交付时核对的文件 |
| --- | --- | --- |
| 城市、地图、无线电资源包 | 编辑已有包前用 `node ops/asset-store.mjs edit --group cities/kansai` 解除缓存链接，替换为实际组名。完成后运行 `npm --prefix game run assets:snapshot` | `ops/assets/store-lock.json`、`game/src/asset-packs.js` |
| 模型、涂装、图片、普通音频及香港派生素材 | 在 `public/assets/` 下准备公开成品，先运行相关生成器，再执行 `npm --prefix game run assets:media` | `ops/assets/media-lock.json` |
| 录音原件、地图原始数据等私有输入 | 在 `ops/media-store.mjs` 的 `roots` 和 `sourcePattern` 覆盖范围内制作，执行 `npm --prefix game run assets:sources` | `ops/assets/source-lock.json` |

3. 核对每个新增或修改文件的路径、大小和 SHA-256 确实进入对应清单。新目录或格式未被采集时，先补齐扫描、发布和 Git 忽略规则，再重新入库。私有原件不得进入公开目录或媒体清单。
4. 检查 `git status --short`、`git diff` 和 `git diff --cached`，排除误提交的素材、无关改动和意外删除。运行 `npm --prefix game run test:sites` 验证素材与站点。交付时说明变更类别、清单和验证结果。

## 工作台与发布

- 新素材要保存在宿主机共享持久库 `~/.local/share/pilot-sim/` 的 `objects/` 或 `private/`。确认集成和推送进程能读取新对象。容器 HOME 隔离时，在宿主机完成入库，不能只留在 Ticket、构建缓存或 QA 目录里。
- 开发、返修、预览和验收不上传 OSS。获得推送授权后，通过正常的 Git 推送流程向本项目 `main` 发布。新克隆或发布器更新后，从可信检出运行 `npm --prefix game run assets:install` 安装或更新钩子。
- pre-push 先发布素材，再放行代码。后台任务未完成时查看 `~/.local/share/pilot-sim/releases/` 中对应日志，等到 `Asset release ready` 后重试同一提交。失败时排查原因，不得跳过钩子或伪造回执。
- GitHub Actions 检查发布回执并部署程序。不要把素材下载、组包、上传或全量回读校验放回代码部署流程。
