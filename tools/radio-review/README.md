# 本机通话听审台

部署于 `https://flight.awsdev.renorzr.top/radio-review/`。通过私有专用链接进入后，自动建立本域 cookie 会话，不需要 ChatGPT 登录。访问密钥放在本机私有数据目录，不写进仓库、页面或运行参数。

## 运行与保存

- 源代码和 26 条无损录音：本目录。
- 常驻用户服务：`pilot-radio-review.service`，配置模板 `ops/pilot-radio-review.service`。
- Node 24.19+，无需安装外部依赖，监听 `127.0.0.1:18085`。
- Caddy 仅将 `/radio-review/*` 转发到听审服务；游戏仍由原 18082 服务提供。
- 持久数据：`/home/ubuntu/.local/share/pilot-sim/radio-review/reviews.sqlite`，WAL + FULL 同步提交，条件版本更新和完整修改历史。
- `latest-export.json` 为每 30 秒及服务正常退出时原子更新的导出；需要立即读取最新结果时，直接读取 SQLite 或已认证的 `/radio-review/api/export`。
- `access.key` 为私有链接密钥。进入链接使用 `?key=...`，验证后 303 跳转到不含密钥的页面，并设置 HttpOnly、Secure、SameSite=Strict cookie。

## 人工操作

按机场、配音、语言、状态筛选。先听原句，再拖动切点或输入毫秒时间。点击文字光标位置，并把波形游标定位在相应音节边界，点击“在此拆分”；可合并、撤销、重做。分别听选中语块、切口两侧和拼接结果，完成三项听审确认后通过。无法自然切开的，填备注并标记“需补录”或“保留整句”。

呼号与完整跑道号不得拆散，角色、配音和 continue/end 语调要保留。建议切点未经人工确认。保存结果在服务器和浏览器草稿分别标记，冲突不覆盖。可以导出整批 JSON 或单条无损 WAV ZIP。

## 后续语块制作

在本机读取导出或 SQLite，筛选 approved；校验 datasetVersion、sourceSHA256、pcmSHA256、文字与 actor/role/language。按 24 kHz PCM 的 `[startFrame,endFrame)` 直接切 WAV，先暂存，再接入既有 `ops/compose-radio-phrase-recipes.mjs` 与 `ops/check-radio-phrases.mjs`。通过听审不直接改游戏语音或发布游戏。

迁移工具 `scripts/import-records.mjs` 校验旧 JSON 后导入。避免覆盖已存在的较新本机记录。旧录音重新生成脚本会改变版本，不要在听审中途运行。
`python3 tools/radio-review/scripts/prepare-audio.py` 从当前检出读取正式语音目录、
已物化的 `public/` 语音和锁定历史听审输入。

## 验证

```sh
node --test tools/radio-review/tests/*.test.mjs
systemctl --user status pilot-radio-review.service
```

覆盖 26 条源音哈希和帧数、SQLite 重开恢复、并发版本拒绝、跨站写入拒绝、链接和 cookie 认证、子路径资源及音频 Range/HEAD。实际 HTTPS 浏览器验证试听、拖动保存、刷新恢复及 systemd 重启恢复。

## 补录轮次

首轮 26 条保持独立。补录候选在 `/radio-review/retakes/`，页面顶部可以切换。两轮共用本机登录 cookie，独立数据版本与记录键。`data/retakes.json` 含三个新候选及原问题说明，音频来源与旧版不混用。补录候选必须再次人工确认才能接入游戏。最新本机导出在 `rounds` 中附带补录轮次。
