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

首次下载约 1.6 GiB，匿名 HTTPS 读取，不需 OSS 密钥。缓存默认在工程外的
`~/.cache/pilot-sim/assets`，可用 `PILOT_ASSET_CACHE` 覆盖。可只准备一个包：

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

## 浏览器回归

原有城市/缓存浏览器脚本会阻断全部 HTTPS，以验证本地数据模式。继续对 Vite
开发服务器运行这些脚本，或先用 `VITE_ASSET_ORIGIN=''` 构建本地包。验证默认
生产包的 OSS 加载，启动该构建的静态服务后运行：

```bash
PILOT_CDP_URL=http://127.0.0.1:19333 node ops/check-oss-game.mjs http://127.0.0.1:18089/
```

它通过真实菜单和键盘进入关西进近，检查实际城市数据、OSS 请求与浏览器错误，
截图和报告放在 `qa/oss-game/`。`ops/check-radio-phrase-playback.mjs` 的既有媒体
夹具可加 `PILOT_RADIO_QA_OSS=1`，验证从 OSS 读取时的中英录音和实时音效；
这属于媒体夹具，不能替代真实飞行检查。
