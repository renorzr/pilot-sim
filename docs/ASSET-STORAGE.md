# OSS 资源与本地开发

代码保持单仓库。城市建筑、影像、道路、地图副本和录音放在独立杭州桶
`oss://pilot-sim-assets/flight`。机场几何、物理、配置、生成工具、许可与来源说明
仍在 Git；小型界面和飞机素材仍随程序发布。

## 日常开发

```bash
npm --prefix game ci
npm --prefix game run assets:pull
npm --prefix game run dev
npm --prefix game run test:flight
npm --prefix game run build
npm --prefix game run test:sites
```

首次拉取使用匿名 HTTPS，无需 OSS 密钥。主检出默认使用 `~/.cache/pilot-sim/assets`。
工作台的 Ticket 和集成工作区使用各自的 `.cache/local-deploy/`。同一工作区中的
`assets:pull`、测试和部署共用对象，容器退出后缓存仍在。工作区可读取用户缓存时，
按锁定的大小和 SHA-256 校验副本后再写入工作区，不向其他工作区共享可写文件。
自定义 `PILOT_ASSET_CACHE` 适用于隔离测试。工作台部署固定使用工作区缓存，
请勿为日常集成临时指定其他路径。

完整拉取和测试的资源校验阶段会原子保存 `assets.json`。后续拉取和本机部署先核对
资源锁、准备脚本和文件身份，再复用已校验的摘要。损坏或失效的记录触发重新校验，
损坏对象只能用校验通过的内容修复。离线且没有可用副本时会报错。手工编辑前仍须
执行 `assets:edit` 分离资源。单包拉取不覆盖完整验证记录。

可只准备一个包：

```bash
node ops/asset-store.mjs pull --group cities/kansai
node ops/asset-store.mjs pull --group maps
node ops/asset-store.mjs pull --group radio
```

`radio` 仅指根目录通话包；英语、拼接语块、角色音频等是独立的子包。
完整测试需要全部资源，缺失时会明确失败。普通 `test:flight` / `build` 不下载网络
数据，不替换已修改资源。它们检查并使用已准备的缓存，CI 在前一阶段下载缺失数据。

修改 UI、飞行逻辑或程序生成的机场灯架，不需要重新上传城市和语音。
开发服务器使用本地 `/assets/`；生产构建由 `src/urls.js` 解析为锁定的 OSS 包地址。
小素材与程序入口仍支持 `/` 和 GitHub Pages 项目前缀。
`VITE_ASSET_ORIGIN` 可替换公共镜像根地址；显式设为空字符串会生成含大资源的本地包：

```bash
VITE_ASSET_ORIGIN='' npm --prefix game run build
```

Workbench 同域预览使用 `VITE_ASSET_ORIGIN='/_flight-assets'`：构建将锁定资源
复制到 `/_flight-assets/packs/<类别>/<包哈希>/…`，浏览器使用相同的版本地址。
这保留了自托管，同时避开为旧页面冻结的 `/assets/cities/*`、`/assets/radio/*`
兼容回源。小型媒体和程序入口仍使用原有站点路径。
部署收集阶段逐项核对包内文件的字节、哈希和版本目录，并拒绝旧路径别名；
公开 HTTPS 验证仍检查整个发布清单，不跳过资源。普通 OSS、Pages 及显式空字符串
离线构建的默认行为保持不变。

## 修改大资源

本地资源通过符号链接引用校验后的缓存；此机器的三个资源目录也链接到工程外的
工作视图，所以 Git 看到的是资源移除，不会提交机器路径。开始重做某个包前，先将该包复制成独立的
可编辑文件，避免生成器写入共享缓存：

```bash
node ops/asset-store.mjs edit --group cities/kansai
# 运行对应城市生成器；先检查内容与原有来源/许可约束
node ops/asset-store.mjs snapshot
node ops/asset-store.mjs push --group cities/kansai
node ops/asset-store.mjs verify-remote --seal --group cities/kansai
node ops/asset-store.mjs pull --offline
```

`snapshot` 生成 `ops/assets/store-lock.json` 和精简的 `game/src/asset-packs.js`。
每个城市/录音类别分别计算包版本。只上传有意修改的包；不变的包继续使用原版本。
新增包可省略 `push` 的 `--group`。上传使用本机 ossutil 的配置，绝不把认证写入代码。
所有源文件在上传前按锁校验。对象只追加，已存在版本不覆盖。完成后提交新锁、运行时
包索引及对应代码和来源说明；发布前必须验证远端数据已完整存在。`verify-remote --seal` 在完整下载校验通过后，
记录对应包的公开验证凭证；普通程序发布仅检查这些小凭证，不重新下载整套资源。

文件上传先于锁对象和游戏入口。每个包 URL 含内容摘要，设置一年 immutable 缓存；
旧包保留供已打开的页面和回滚使用。回滚代码时同时回滚锁和运行时包索引。`assets:pull` 会切换已校验缓存链接；
手工修改后的独立文件会被保留并提示冲突，不会静默覆盖。
不要原地覆盖旧版本，也不要独立更新某一个城市 JSON 而保留旧建筑数据。

城市二进制 `.gz` 保留原始压缩字节，不设置额外 HTTP Content-Encoding，现有解码器
识别 gzip。JSON、影像和音频沿用正确 MIME。公开对象允许匿名 GET/HEAD，CORS 配置见
`ops/assets/oss-cors.xml`。桶本身为 private，只有显式上传的公开游戏资源可读；
没有公开写权限。缓存键、字节和摘要均与版本绑定，下载失败/损坏不发布半成品。

## 构建、发布和历史版本

`public/` 是这台机器正在服务的目录；`game/.asset-public/` 是可重建的小素材暂存区；
`game/dist/` 只放这一次构建。Vite 不再复制线上历史 JS，也不再复制 OSS 大资源。
GitHub Actions 先恢复内容缓存、补齐锁定资源，再离线测试/构建，Pages 只上传程序包。

自托管发布仍通过 `ops/publish-game.sh`：全量检查、构建、验证公开资源后，先复制新
JS/CSS，逐个通过实际 HTTPS 地址验证资源摘要，最后原子切换 HTML。不要把语音暂存目录直接覆盖到正式站点；先走资源版本
流程。此迁移不自动提交、推送代码或替换正在运行的游戏入口。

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

工作流在站点发布前运行 `node ops/publish-radio-packs.mjs`。它只处理清单中带有
`baseSha256` 且缺少校验凭证的无线电音频包。从 Git 中的录音和原始版本重建新包后，
脚本核对待上传文件，只补传新版本目录下缺失的对象。所有文件通过远端 SHA-256、大小
及跨域访问检查后才写入凭证。凭证内容错误或远端校验失败会中止部署。

站点发布脚本检查大资源凭证，按文件增量发布 `assets/`。首次发布会读取现有对象并核对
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

`.github/workflows/pages.yml` 在推送 `main` 或手动运行时自动发布：下载版本资源、
执行楼高导入与完整飞行测试、构建根路径站点并检查托管适配器，再将已测试的
`game/dist/client/` 保存为 `oss-site` 产物。随后由独立的 `deploy-oss` 任务下载该
产物、安装固定版本且校验 SHA-256 的 ossutil，执行同一个发布脚本。
GitHub Pages 使用相同的已测试源码另打一个带项目路径的包，保留原来的访问地址。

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
