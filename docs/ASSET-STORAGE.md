# OSS 素材管理与发布

生产素材存放在 `oss://pilot-sim-assets/flight`。Git 保存程序、配置、生成器、许可和版本清单。模型、涂装、地景、录音、制作源文件通过清单恢复。历史 Git 提交和线上旧版本保留，方便回滚。

| Git 清单 | OSS 相对目录 | 内容 |
| --- | --- | --- |
| `ops/assets/store-lock.json` | `packs/` | 按包版本锁定的城市、地图和无线电 |
| `ops/assets/media-lock.json` | `media/` | 按文件 SHA-256 和扩展名寻址的运行素材，包括香港派生数据 |
| `ops/assets/source-lock.json` | `sources/v1/` | 私有制作源文件，分组归档，记录每个文件的大小和 SHA-256 |
| 三份清单共同确定的版本 | `verified/releases/v1/` | 发布完成回执，不含源文件 |

## 初次设置

主机需要 Node.js 24、Git、flock 和已配置的 ossutil 2。新克隆或更新发布脚本后，在可信检出中运行以下命令。

```bash
npm --prefix game ci
npm --prefix game run assets:install
npm --prefix game run assets:pull
```

安装命令把当前审阅过的发布器复制到 Git 公共目录的 hooks 下，保留已有的其他钩子。主仓库与原生 Git Worktree 共用此安装。发布器只读取待推送提交里的数据。第三方自定义 hooksPath 或已有其他 pre-push 时安装会停止，请合并现有钩子。凭证留在运行工作台的系统用户下。

运行时素材通过公开 HTTPS 获取。完整本地构建还要恢复部分私有生成输入，首次恢复需要 ossutil 的私有读取权限。用 `npm --prefix game run assets:pull-sources` 可恢复全部制作源文件，包括录音、地图原始数据和审听文件。缓存已齐备时可追加 `-- --offline`。恢复遇到被编辑的副本会停止，先保存修改或移走冲突副本。

## 在工作台开发

日常开发和集成部署只读取本机副本，缺失时拉取。工作台预览在同域提供全部运行时文件，可离线构建。每个 Ticket 和集成工作区的 `.cache/local-deploy/` 独立，主检出使用 `~/.cache/pilot-sim/assets`。新素材按哈希保存在 `~/.local/share/pilot-sim/objects/` 和 `private/`，独立于 Ticket 和构建产物的回收。制作、集成和推送应使用能访问同一持久库的用户。容器独立的 HOME 不会自动同步这些文件，未共享持久库时请在宿主机完成素材入库。发布前不要清空持久库。

- 改城市、地图或无线电时，先执行 `node ops/asset-store.mjs edit --group cities/kansai` 等命令解除缓存链接。制作完成后运行 `npm --prefix game run assets:snapshot`，提交资源锁和 `game/src/asset-packs.js`。专用录音流程也可用 `ops/lock-cloudline.mjs`，请先恢复制作源文件。
- 改普通运行素材时，在 `public/assets/` 制作或更新文件。香港等派生数据先执行对应生成器，随后运行 `npm --prefix game run assets:media`。提交新版媒体清单。运行素材会公开，勿放入私有原件。
- 改制作输入时，先拉取完整源文件，修改后运行 `npm --prefix game run assets:sources`，提交新的源文件清单。若需删除文件，先在对应清单明确移除记录，再重新快照。
- 验收前运行 `npm --prefix game run test:sites`。只改程序时无需重新生成清单。验收、返修、本地部署都不会自动上传 OSS。

## 推送与失败重试

工作台「代码」页和命令行向本项目 GitHub 的 main 分支推送时都会触发 pre-push。钩子读取 Git 传入的固定提交，校验路由索引和清单。发布回执已存在时直接放行。没有回执时，将新增媒体和私有归档上传 OSS，未变化的资源包按凭证跳过。变更包中已发布的相同内容通过 OSS 服务端复制。上传前验证 SHA-256，小文件上传后核对单次 PUT 的 ETag。32 MiB 及以上文件并行分片上传，合并后核对长度和 CRC-64。所有上传都成功后才写整版回执。

工作台 Git 命令有 30 秒限制。钩子最多等待后台任务 10 秒，超时会阻止本次推送，后台继续运行。待日志显示 `Asset release ready` 后重新推送。相同版本的并发发布由 flock 互斥。日志和断点保存在 `~/.local/share/pilot-sim/releases/`。首次迁移需上传所有新媒体和源归档，建议预留时间。失败时按日志补齐权限或缺失对象，重新推送即可。需要手动发布已提交的 HEAD 时运行 `npm --prefix game run assets:push`。

如需独立审计旧资源包，可运行 `node ops/asset-store.mjs verify-remote --group maps`。该审计会下载指定包核对哈希和 CORS，不在普通发布链路内。

## 构建与历史版本

生产构建用清单生成媒体 URL 和离线索引，站点产物只包含程序、解码器、网页及索引。设置 `VITE_ASSET_ORIGIN=''` 可显式构建包含本地资源的离线包。工作台使用 `VITE_ASSET_ORIGIN='/_flight-assets'` 做同域预览。

旧版本散列文件的清单在 `ops/assets/legacy-bundles.json`。`ops/archive-bundles.mjs`
负责上传历史 JS/CSS/wasm；必须先完整匿名下载并核对 SHA-256，且安装、验证
`ops/flight-assets.caddy` 的缺失文件回源规则，才能使用 `verify --evict` 回收本机
历史文件。当前 HTML 引用的入口始终留在本机。迁移时的城市/地图/语音兼容地址也锁定到初始
OSS 包，线上旧版本不再依赖开发缓存；后续版本使用各自的包 URL。旧文件 URL 保持不变，Caddy 回源 OSS，
已经打开的页面仍能加载旧分块；新发布留在本机的文件优先。回源按本地静态服务返回的 404 判断，
不依赖 Caddy 对工程目录的文件系统权限。

Git 中移除资源不会自动缩小已有 `.git` 历史。本次保留提交历史，不做强制推送或历史
重写。新工作目录只需要代码与清单；需要浅克隆时使用 `git clone --depth 1`。

## 完整静态站点托管

正式入口为 `https://yunji.renorzr.top`，CNAME 直接指向
`pilot-sim-assets.oss-cn-hangzhou.aliyuncs.com`。桶根目录的 `index.html`、`assets/`
来自 `game/dist/client/`；原有 `flight/packs/` 资源保持各自版本。
桶仍为 private，仅站点文件及公开资源对象设置 public-read。开启静态网站默认首页
`index.html`；游戏不使用 URL 路由，无需让资源的 404 返回 HTML。
`https://flight.awsdev.renorzr.top` 继续用于本机预览。

完成测试和根路径构建后，通过已配置的 ossutil 发布：

```bash
npm --prefix game run test:flight
VITE_BASE_PATH=/ npm --prefix game run build
npm --prefix game run test:sites
node ops/publish-oss-site.mjs
```

工作流的 build 任务先检查整版回执。独立发布站点前也可用 `node ops/asset-release.mjs check` 核对 HEAD。

站点发布脚本只增量发布程序目录 `assets/`。首次发布会读取现有对象并核对
SHA-256。后续发布使用 `flight/site-releases/assets-v1.json` 中的 SHA-256 和强 ETag。
本地内容未变且线上条件请求返回 304 时，跳过文件传输。其余文件通过 HTTPS 比对内容，
只上传缺失或不同的文件。带散列的对象保留原有的防覆盖保护，校验失败时停止切换入口。

所有新增和更新的文件通过 SHA-256 校验后，脚本保存入口快照，更新并核对首页和提交标识。
清单仅在内容变化时写回。Actions 摘要中的上传和跳过数量只统计 `assets/` 下的文件。
HTML 使用 no-cache，散列资源长期缓存且保留旧版。
入口快照保存在 `flight/site-releases/<HTML-SHA256>/index.html`，可用于回滚。
发布脚本不创建域名、证书或调整桶权限；初始部署需先配置静态首页。

DNS 与 HTTPS 使用 `root@47.96.182.121` 已有 Aliyun CLI 身份管理，不复制该身份的
密钥到项目。证书由该机器的 Certbot DNS 验证签发，并由现有 `certbot.timer` 续期。
专用配置位于 `/opt/pilot-sim-oss/site.json`（仅 domain、zone、bucket）；
`ops/oss-site-certificate.py` 安装在同一目录，为 Certbot 提供 auth、cleanup、deploy
钩子。续期后将证书上传 OSS，临时 XML 只在受限目录存在并在完成后删除。
该机器不分发游戏文件；关闭它不会立即影响 OSS 站点，但需另行迁移证书续期任务。

## GitHub Actions 自动更新

`.github/workflows/pages.yml` 跳过仅修改 Markdown 或 docs/ 目录的 main 推送。其他 main 推送和手动运行会检查整版回执。缺少或无效的回执会拦住两种托管的部署。构建任务只运行快速测试和双路径构建验证，不恢复素材缓存、不执行素材制作、不下载或上传游戏素材。独立的 deploy-oss 任务下载已测的 `game/dist/oss/client/` 程序产物并发布。Pages 使用 `game/dist/pages/client/`。

OSS 上传凭证存放在 GitHub 的 `oss-production` 环境中：`OSS_ACCESS_KEY_ID` 和
`OSS_ACCESS_KEY_SECRET`。该环境只允许 `main` 分支发布；测试/构建任务不读取凭证。
上传任务从加密环境变量生成权限 0600 的临时配置，结束时删除；DNS/证书身份不进入
构建工作流。轮换密钥时在该环境更新这两个 Secrets，不要把密钥提交到仓库。

工作流串行执行发布，避免不同提交交错替换首页。测试或资源校验失败时不会切换首页；
发布后的校验报告作为 `oss-release-verification` 产物保存 30 天，并在任务摘要中列出
提交、资源数量和 HTML 摘要。首页对象的 `x-oss-meta-source-commit` 可核对当前版本。
网站运行不需要本机或远端 CLI 主机在线；证书续期仍由前述 Certbot 任务负责。

## 浏览器回归

原有城市/缓存浏览器脚本会阻断全部 HTTPS，以验证本地数据模式。继续对 Vite
开发服务器运行这些脚本，或先用 `VITE_ASSET_ORIGIN=''` 构建本地包。验证默认
生产包的 OSS 加载，启动该构建的静态服务后运行：

```bash
PILOT_CDP_URL=http://127.0.0.1:19333 node ops/check-oss-game.mjs http://127.0.0.1:18089/
```

它通过真实菜单和键盘进入关西进近，检查实际城市数据、OSS 请求与浏览器错误，
截图和报告保存到本次运行的 `qa/runs/<runId>/`。`ops/check-radio-phrase-playback.mjs` 的既有媒体
夹具可加 `PILOT_RADIO_QA_OSS=1`，验证从 OSS 读取时的中英录音和实时音效；
这属于媒体夹具，不能替代真实飞行检查。
默认使用独立的本机回环端口提供夹具，本地音频从当前检出已校验的素材包读取。
`--prepare-only` 仅生成夹具文件，便于核对打包和输出路径。

### 工作台资源复用实测（2026-12-21）

用同一主机、同一份资源锁，在独立临时目录离线回放部署的资源阶段。共 22,147 条路径、20,220 个不同内容对象。
旧版从指向已有完整资源的链接开始，部署缓存为空。新版在同一工作区完成 `assets:pull` 后，用新进程执行部署阶段。
两组均执行 `LocalSite.start`、`materialize`、`verifyLocal` 和 `LocalSite.prepared`，均无网络下载。

| 步骤 | 原流程 | 复用后 |
| --- | ---: | ---: |
| 准备对象和工作区链接 | 79.92 秒 | 7.62 秒 |
| 核对逻辑路径及保存校验记录 | 20.59 秒 | 3.38 秒 |
| 合计 | 100.51 秒 | 11.00 秒 |
| 重读并计算摘要的资源字节 | 5,764,862,212 | 0 |
| 进程逻辑写入量（含元数据和日志） | 1,932,311,992 字节 | 5,605,001 字节 |

计时不含首次准备、测试执行、构建、冻结和发布。逻辑写入量按 Linux `/proc/self/io` 的 `wchar` 差值统计，磁盘缓存与主机负载可能影响耗时。
