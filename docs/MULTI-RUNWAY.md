# 多跑道与跑道出口标牌

世界地图机场卡可选择练习跑道，航班底栏可分别选择起飞、着陆跑道。选择按机场保存在本机；损坏或被禁用的存储不影响游戏。训练及历史任务继续使用固定场景。

十一座真实机场共有 33 条物理跑道、66 个方向。所有方向均可进近练习和落地后滑行至机位。拉瓜迪亚 22 和双流 20L 缺少连通的起飞路线，其余 64 个方向有完整起飞滑行。机型适配与起飞剩余跑道长度继续限制可用选择。

跑道方向来自随项目保存的机场端点。新增方向的滑行路线来自同一份 OSM 滑行道网络，保留单行方向，修复小于 1.6 米的端点缝隙。等待点、跑道内最后对正及缺失的局部连接是游戏估计，并非实测机场运行许可。新增方向采用明确标记的模拟离场引导，不套用原默认跑道的发布程序。

运行时以 `airport@runway` 区分飞行坐标系；机场、区域缓存与数据归属仍使用原机场标识。天气参考航向、导航、连续飞行换坐标系、跳过巡航、复盘及场景接触数据随所选跑道变化。机场地面继续采用既有统一平整基准。

默认方向、备选方向和香港各版布局分别用 `node ops/build-arrival-taxi.mjs`、`node ops/build-runway-ground.mjs`、`node ops/build-hongkong-ground.mjs` 离线重建。到港搜索从机位反向遍历有向路段，校验源线、转弯空间和适用机型轮迹。运行时按滑跑位置、航向与速度选前方出口，沿同一条路线引导至机型适配后的停靠点。滑过出口且尚未进入脱离转弯时重新选路。

JFK 9 号机位到港从西侧横向机坪通道对正。香港 2010 两版布局的原机坪连接与建筑相交，到港改从 B 经估算的机坪连接线进入 N24，保留机鼻锚点，A330 停靠线向西偏移 3.5 米。离场和旧版回放仍保留原离场数据。这些路线与净空估算仅用于游戏。

新增跑道通话由完整呼号、完整指令、完整跑道号组成。48 个不同跑道号各有完整录音，数字不逐位拼接；中英及不同角色/配音保持分离。新增 611 条完整录音经过本地 Whisper 逐条内容核验；识别不一致的录音重新生成，没有新增自动切分。另复用原库 61 条语块。原先人工听审结果和切片继续保留在独立目录。请求清单、生成、内容核验、编译及构建守卫见 `ops/*runway-radio*` 与 `ops/assets/runway-radio/`。正常测试和构建只读取正式清单和本地音频，不依赖 QA、密钥或在线生成。

出口标牌按实际出口路线放置在脱离侧、交叉口前方，避开滑行路径与相交跑道。黄底黑字、滑行道编号及单一方向箭头参照 [FAA AC 150/5340-18H，第 1.8 节](https://www.faa.gov/documentLibrary/media/Advisory_Circular/AC-150-5340-18H-Airport-Signs.pdf)。无编号的源数据采用通用 `EXIT`，不虚构编号；过于反向的出口不设置误导性指示。位置、尺寸及支架为游戏估计，不能作为真实机场标牌实测数据。全部标牌使用项目自身的几何和 Canvas 材质，无外部字体或图片依赖。

验证包括全部方向坐标投影、滑行及入跑道偏离判断、端头绕行不误判入侵、到达方向独立保存、固定历史场景、出口牌朝向与地理位置一致性、实际浏览器菜单操作及中英音频播放。媒体和标牌渲染夹具与实际飞行操作证据分别记录。

紧急地形评估按实际威胁记录，每次告警阶段记一次；无线电繁忙及不同声线的语句时长不影响评估，通话仍遵守原有优先级。

## 普通机场差异清单

普通场景在 `game/src/airports/registry.js` 登记。大兴 8、萧山 4、樟宜 6、关西 4、肯尼迪 8、洛杉矶 8、拉瓜迪亚 4、双流 4、虹桥 4、浦东 10、现代香港 6，共 66 个方向。跑道框架沿用基场的配置，布局和运行时数据版本归各自的源对象所有。下表路径相对 `game/src/`，测试名省略 `.test.mjs`。

| 原判断与用途 | 数据来源和共用入口 | 回归 |
| --- | --- | --- |
| 洛杉矶默认标识和香港区域水面开关决定海面覆盖，区域与单机场分别建掩膜 | `airports/registry.js` 的 `terrainSource`、`sourcePoint` 和 `seaAt` 使用同一源投影与 OSM 海域、潮汐面及内孔。上海以浦东为源，纽约以肯尼迪为源。掩膜和 DEM 以源对象缓存。新布局注册新对象。 | terrain、world-airports、nyc-region |
| 跑道方向改变 DEM 范围、平整区和连续飞行边界 | `terrain/heightfield.js` 的 `surfaceHeight` 优先采用跑道面，再取连续航段外部平面、已确认海水或插值地形。海面高程取场景海拔减当地基准。内陆水域保持地形语义。`regions/water-world.js` 保留 0.15 m 视觉防闪偏移。`views/enroute-ground.js` 在源框架裁切远景。 | terrain、terrain-airport-prediction、continuous-flight |
| 双流固定补丁、纹理采样写死机场和范围 | `airports/scenery-config.js` 绑定山地网格和影像。`terrain/mountain-surface.js` 以网格边界和步长插值，`airports/real-airport-world.js` 在源框架裁洞后转换。山体光照高度查找也变换到源框架。 | sichuan-scenery、environment-renderer |
| 按机场和区域枚举静态建筑、桥梁及碰撞来源 | `airports/obstacle-providers.js` 绑定模型提供者。`terrain/city-obstacles.js` 按场景登记的静态或查询接口取候选，静态物件按跑道框架变换、建索引。洛杉矶密集城市接管普通街区，地标继续保留。双流使用机场建筑，沪上两场使用航站楼与地标，纽约两场共享桥梁数据。测绘建筑继续读取布局结构。 | multi-runway、lax-city、shanghai、new-york-bridge、modern-airport-architecture |
| 关西灯桥、樟宜默认树高 | 进近设施的建模和实体碰撞共用 `approachFacility` 的布局。树高优先读 OSM，缺失时 `airports/woodland-data.js` 读取 `treeBaseM`（樟宜 14 m，常规 11 m）并计入生成缓存。 | kansai-approach-lights、woodlands |
| 洛杉矶 C 滑行道宽体绕障及 86B 至 C6 连接 | `airports/ground-profiles.js` 记录源框架走廊、翼展下限、渐变区、横移和机位连接。现有可选机型中 65 m 门槛只命中 A380，最大偏移 3.5 m。`missions/aircraft-ground.js` 对进出港应用同一变换。`ops/lib/arrival-clearance.mjs` 从同一派生路线检查轮迹，23 m 连接铺面同场景共用，源标线不移动。 | arrival-taxi、airline-aircraft、multi-runway |
| JFK 9 号机位西侧横向通道与 40 m 后退，浦东 108、双流 612 沿导入线 | `ops/lib/runway-ground.mjs` 读取 `standProfile` 的横向通道、接入距离、引导线和后退距离。无配置时使用常规 36 m。 | build-runway-ground --check、build-arrival-taxi、arrival-taxi |
| 默认跑道机场 switch 和方向扇区 | `airports/procedures.js` 保存来源、跑道端、航点、转弯、限制和目的地方位区间。大兴、萧山、关西按顺序匹配扇区。`missions/departure-procedures.js` 复制航段供单次飞行使用。未配置跑道用模拟航向引导，配置爬升许可的布局沿用分段雷达引导。 | departures、multi-runway |
| 虹桥至浦东 16L 短进近许可 | `missions/airline-navigation.js` 校验当前目的地框架，按跑道端和起点读取 `approachOffers`。保留 3000 ft、220 kt、短/标准/延长距离及可飞性检查。 | departures、continuous-flight |
| 默认录音、备选跑道号与本地准备通话 | `radioProfile` 声明资源组和整句录音适用端。`comms/runway-radio.js` 统一解析其他端，队列与预加载共用选择，字幕读取同一脚本。香港各端均用跑道语块。 | radio-phrases、multi-runway、modern-airport-architecture |
| 历史任务与回放布局 | 哈德逊事件注册独立接触探针、障碍和跑道海拔策略。国泰 780 的 2010 机坪与旧版香港资源由 `replay/recorded-airports.js` 验证摘要并注册。普通流程不按历史版本选择数据。地方建筑、机场模型、历史对白与任务入口各自保留。 | replay、cx780、modern-airport-architecture |

新增机场时在注册数据中提供所需能力。共用分支由 `modern-airport-architecture` 的语法树检查和合成场景测试约束，覆盖常量别名、拼接、集合、正则、跑道端与版本比较。资源目录、航线清单、程序表和模型注册表允许使用业务标识作为数据键。
