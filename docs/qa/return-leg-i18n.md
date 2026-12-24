# 飞行文案双语核验

基线 e25414a2。按批准方案中的核查条目和原范围复核。附件按场景编号并列中文和英文原图。浏览器截图对应本地源码，生产构建、发布与站点验证由 Backend 执行。

| 项目 | 触发及实现 | 中文与英文预期 | 本轮证据 |
|---|---|---|---|
| 洛杉矶第 12 关 | missions/catalog.js 的 flightLevel 和 CockpitPanels.jsx，选择 7R | 12 · 洛杉矶 · 7R 进近着陆 / 12 · Los Angeles · Runway 7R arrival。标题、面板和 RWY 一致 | 01–03，跑道枚举测试 |
| 复飞转弯 | missions/route.js、return-legs.js，普通机场左转 | 复飞 · 左转 / Go-around · Turn left。ATC 不再重复方向 | 01，返场测试 |
| 下降准备 | 同一航线第 2 段，任务面板、comms/atc.js 和 Instruments.jsx | 左侧 · 下降准备 / Left side · Descent preparation。目标 2500 ft，许可加机场标高为 2594 ft MSL | 02，返场测试 |
| 返场下风 | missions/recovery.js，放襟翼前和放妥后 | 三边 · 返场下风 / Return downwind。F 选择 CONF 2 后应显示目标高度和 Land and stop to finish | 03，返场测试 |
| 返场截获和再次进近 | 完成四边构型，进入五边 | 四边 · 返场截获 / Base · Return intercept，五边 · 再次进近 / Final · New approach。五边 ATC 提示对正跑道，通用停稳提示退出 | 五航段双向切换断言 |
| 训练机场 | 完整 ILS 进近后复飞 | 复飞 · 左转海侧 / Go-around · Left turn over coast，海侧 · 下降准备 / Coast · Descent preparation | 04，返场测试 |
| 航段切换 | 进入航段、当前项、ND 和许可 | Entering … · Follow route guidance，Current: …，… / 数值 FT。保留 RWY、MSL、ND、航空呼号和单位 | 两方向各五段整句断言 |
| 大兴改选 | 起飞与着陆 01L、11L、17R、19R、29R、35L、35R，另查默认 17L | 大兴 · 跑道号 起飞／进近着陆，对应 Daxing · Runway … Takeoff / Approach，目标句同步替换 | 05，11 场 66 方向，132 个标题、目标与任务项 |
| 纯数字跑道 | missions/departure-procedures.js 的 initialDeparture 及 FlightJourneyPanel.jsx | 萧山 06、24、25，拉瓜迪亚 13、31，浦东 15、33 均显示 跑道方向雷达引导 / Radar vectors on runway heading | 06，枚举 66 方向。拉瓜迪亚 22 和双流 20L 不开放起飞，单独核对 |
| 字幕与回放 | comms/radio.js、replay/flight-recording.js | YJ1101 实时通话双向切换，保留 HEAVY，录制航班按原语言回放 | live flight captions、recording restores original、历史与机场字幕测试 |
| 语言按钮与无障碍 | App.jsx、replay/ReplayControls.jsx | 切换至英语 / Switch to Chinese，切换至英文界面和英语通话 / Chinese interface and radio，TACA 110 · 回放 / TACA 110 · Replay | 06，浏览器属性读取 |
| 关卡选择、训练、航线及历史 | Levels.jsx、missions/catalog.js | 关卡序号、描述、目标、下一关及角色字幕跟随语言，保留品牌与航空标识 | i18n 静态清单、源文件扫描、全任务目录与字幕库 |
| 暂停、告警、结算与回放 | 完整 ILS 进近任务，驾驶舱暂停，恢复后用键盘手飞触发撞击地形 | 飞行已暂停 / Flight paused，撞击地形 / Terrain impact，继续回放 / Resume replay。保留 TERRAIN / PULL UP、8 ft、316 kt 和 02 / 02 | 08、09，使用真实失败结算 |
| 英文长度 | 实飞发现 1280 宽度下下降准备的停稳提示末尾出现省略号 | 停稳要求统一缩短为 Land and stop to finish | 10，1024、1280、1600 三种宽度，两种语言各八条工具栏提示，48 项均无水平溢出 |

## 证据说明

- 01、02、03、03b 为同一架次在第 13、78、162、166 秒暂停后的画面，使用游戏地图、键盘、快进控件和语言按钮。01、02、03b 采于英文停稳要求缩短前，最终提示见 10 和实飞 04。02 首次采图保留末尾省略现象。机外暂停文字可能与短时航段通知重叠，独立暂停对照见 08。
- 04、08、09 为同一训练架次。05 为实际选择 11L 后加载完成的简报。07 为历史关卡菜单。06 为独立组件截图，使用真实航班初始数据渲染离场面板并单独挂载回放控件。滑块名称通过 aria-label 读取，中文、英文各核对两次。10 使用游戏实际模板及 CSS 独立测宽。
- 基线复现了方向重复、返场文字中英混排、嵌套停稳提示拆分、大兴动态标题及目标句漏译、数字跑道被误判为序号。修复后，所测路径中未见上述漏译、重复或切换后的旧语言残留。中英文切换按钮保留 EN / ZH 目标语言标识。航空术语、地名代号、品牌、数据来源及已录制航班的原语言按产品规则保留。
- 本轮使用 TARGETED。i18n.test.mjs 逐项检查目录、素材文案、源代码、字幕和动态状态，另选 levels、alerts-replay、multi-runway 共 8 项。实际组合测试使用 createFlight、createRecoveryRoute、getInstruction、clearanceFor、initialDeparture、FlightRecording。不包含全航线或全部历史关卡逐关实飞、音频试听及线上验收。
