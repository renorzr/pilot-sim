# Asset provenance

## 云际 · Cloudline

游戏名为「云际」，英文界面使用 Cloudline。公司名为「云际航空 CLOUDLINE AIR」。
品牌口号为「越过云际。BEYOND THE CLOUDS.」。

首页、菜单、载入窗口、飞行报告与浏览器标签使用云际原版[独立图标](public/assets/brand/cloudline_air_icon.svg)，保留正方形画布与原色。

[首页机坪](public/assets/brand/home-apron.webp)为项目场景的离线 WebGL 渲染（2560 × 1440）。使用 `game/src/world.js` 的海岸训练机场、航站楼、山地与云层，以及项目 Skyline 320（`skyline-320-uv1.glb`，云际 v2 涂装、鲨鳍小翼）。取景时将模型摆在机坪，使用低机位、暖光、投影和带沥青纹理的湿地反射。游戏首页只加载导出的静态 WebP。

`public/assets/brand/apron.webp` 用于其他菜单顶部的淡色背景，由 ImageGen 以首页参考图为底图移除界面后生成。原有品牌目录下的插图和机外截图仍保留原路径。

飞行训练的 18 张[封面](public/assets/brand/training/)按[关卡 ID](game/src/missions/menu-catalog.js)命名，卡片与详情共用同一张 1600 × 900 WebP。飞机使用项目 `skyline-320-uv1-v2.glb`、鲨鳍小翼、`yunji/v2/paint-4096.png` 原始 UV 和游戏的舵面、起落架动画绑定离线渲染。左右侧由机位决定，机身字样及尾徽均来自原涂装。ImageGen 仅制作不含飞机的环境底图。机场和气象为场景示意，无法从外观直接辨认的故障通过飞行阶段、姿态和构型表现。所有课程、航班、时间和成绩均由游戏单独绘制。

历史重现的前 7 张[封面](public/assets/brand/history/)由 ImageGen 参照各关的机型、年代涂装与场景创作，统一导出为 1440 × 810 WebP。[事件 ID 映射](game/src/missions/menu-catalog.js)独立于分类和展示顺序。画面是情景示意，航空公司标识归各自权利人所有。日期、标题和成绩由界面单独绘制。

[华航 605 封面](public/assets/brand/history/ci605.webp)由本项目 B747-400 v1 模型和华航 B-165 涂装在 WebGL 中渲染。机体、UV、1993 年色带、尾标和过渡页标识均以程序绘制，照片仅供目视比对。机型资料、参考影像、字体和重建步骤见 [B747-400](docs/B747-400.md)。

航空公司涂装沿用[独立标识](public/assets/brand/cloudline_air_icon.svg)。
[标准横版](public/assets/brand/cloudline_air_horizontal.svg)用于浅底，
[反白横版](public/assets/brand/cloudline_air_horizontal_white.svg)用于深底。
[对照页](public/assets/brand/review.html)可查看原尺寸 SVG 和 16、32 像素图标。
保留母版的完整画布和留白。三条路径按云朵、上波纹、下波纹的顺序绘制，
色值依次为 `#A8D7E5`、`#2587B9`、`#102C46`。反白版只将填色改为白色。

两份原始 SVG 来自项目 0cd2ea74-19dd-44b5-9184-a6b9e2cd076e 的用户附件，是唯一母版。

| 原文件 | 附件 ID | SHA-256 |
| --- | --- | --- |
| [独立图标](authoring/brand/cloudline_air_icon.svg) | 93aa8168-cda8-4fba-94dc-15079c81d5be | `0c0deee4a887134f1321f36cd4ef0a0224a0d5873abf1c2f0d64b3c771a97a6f` |
| [横版](authoring/brand/cloudline_air_horizontal.svg) | e49d20d0-5bd5-42f3-a170-0f7c868c5fbe | `d74e75ff003d5f02cac26063a333b582bebb6d2021c5ba8d43e4ff25f467b67c` |

转曲使用 SIL Open Font License 1.1 下的 Noto Sans CJK SC Bold 2.004
（NotoSansCJK-Bold.ttc，索引 2）和 Inter SemiBold 4.001
（`@fontsource/inter@5.3.2/files/inter-latin-600-normal.woff2`）。
[生成脚本](authoring/brand/outline.py)校验输入文件摘要，按母版的两组起点
(275,110)、(582,106)，字号 56、32，字距 5、4.5 和 `skewX(-8)`
生成路径。网页无需安装或加载这些字体。

在仓库根目录用 Python 3、fonttools 4.69.1、brotli 1.2.1 和 uharfbuzz 0.57.0 重新生成：

```sh
python authoring/brand/outline.py /path/to/NotoSansCJK-Bold.ttc /path/to/inter-latin-600-normal.woff2
```

## 历史重现简报转场

[七套转场图文](public/assets/brand/history-transition/)只用于历史菜单进入简报时的黑色遮罩。
按[事件 ID](game/src/missions/menu-catalog.js)选择，包含「历史改编」。表中名称也是对话框的无障碍名称和图像加载中的文字。
照片仅用于核对，未嵌入游戏。图形和字标根据项目历史涂装与照片重新绘制为路径，属于时期风格近似，商标归各自权利人。
机身上的分散元素按屏幕空间组合，不含注册号、口号或小字。白色字标用于黑底，深色尾徽以原色底或提亮的色带保留轮廓。
最后一列是本项目画布尺寸与徽标占总宽的近似比例，并非官方尺寸规范。

| 事件 · 机号与参考照片 | 固定名称与排布 | 时期标识与项目来源 | 画布 · 徽宽 |
| --- | --- | --- | --- |
| 2009 全美 1549 · [N106US](https://commons.wikimedia.org/wiki/File:2008_Las_Vegas_N106US_US_Airways.jpg) | US AIRWAYS，英文衬线大写单行 | [合并后涂装](public/assets/aircraft/liveries/us-airways-n106us-2009/v1/paint.svg)，按照片取左侧五道横纹旗，反白 | 600×92 · 22% |
| 2010 澳航 32 · [VH-OQA](https://www.faa.gov/lessons_learned/transport_airplane/accidents/VH-OQA) | QANTAS，英文粗斜体大写单行 | [当时的红尾白袋鼠](public/assets/aircraft/liveries/qantas-vh-oqa-2010/v1/paint.svg)在左，平面红色 | 540×140 · 32% |
| 2018 川航 8633 · [B-6419](https://commons.wikimedia.org/wiki/File:B-6419_-_Sichuan_Airlines_-_Airbus_A319-133_-_CAN_%2814907017282%29.jpg) | 四川航空 SICHUAN AIRLINES，保留两种机身标题，中文在上、英文斜体大写在下，便于竖屏阅读 | [红尾蓝白鸟与水纹](public/assets/aircraft/liveries/sichuan-b6419-2018/v1/paint.svg)在左 | 512×152 · 28% |
| 2009 法航 447 · [F-GZCP](https://commons.wikimedia.org/wiki/File:2008-02-21_14-49-16_F-GZCP.jpg) | AIR FRANCE，法文品牌分词大写单行 | [旧款蓝白红斜条](public/assets/aircraft/liveries/air-france-fgzcp-2009/v1/paint.svg)在右，按实机保留宽窄变化 | 640×98 · 18% |
| 2010 国泰 780 · [B-HLL](https://www.flickr.com/photos/darylchapman/4517878108/) | CATHAY PACIFIC，英文单行，C 和 P 较大的小型大写 | [旧款翡翠绿底白笔刷翼](public/assets/aircraft/liveries/cathay-bhll-2010/v1/paint.svg)在左，保留白顶红边 | 640×118 · 23% |
| 1988 TACA 110 · [N75356，1989 年同机照片](https://commons.wikimedia.org/wiki/File:N75356_Boeing_737-300_TACA_International_Airlines,_Miami,_FL,_June_1989.jpg) | TACA，西语简称方形大写，尾翼字样水平排一行 | [机头红金蓝飞鸟](ops/aircraft/737-paint.cjs)在左，提亮深蓝羽纹 | 430×100 · 46% |
| 2019 乌拉尔 178 · [VQ-BOZ](https://commons.wikimedia.org/wiki/File:Ural_Airlines_Airbus_A321-211_VQ-BOZ.jpg) | URAL AIRLINES，取机身主标题英文斜体大写单行 | [蓝、浅蓝、红三道缎带](public/assets/aircraft/liveries/ural-vq-boz-2019/v1/paint.svg)在左，提亮深蓝 | 650×148 · 26% |

## Visuals

The following raster assets were generated for this project with ImageGen.
The repository's MIT grant applies to original project materials to the extent
of the contributors' rights. Third-party package rights are documented in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

| File | Dimensions | Use |
| --- | --- | --- |
| `public/assets/cockpit-frame.png` | 1585 × 992 RGBA | Selected realistic cockpit concept. Local ImageGen diffuse-light edits on the right post and left glare shield preserve the original windshield alpha and instrument panel pixels |
| `public/assets/cockpit-fcu-recess.png` | 1586 × 992 RGBA | ImageGen-authored empty inset bezel matching the lower instrument bays; transparent padding surrounds the horizontal aperture |
| `public/assets/cockpit-frame-fcu.svg` | 1585 × 992 | Registered cockpit background: inset FCU aperture and original texture replacing the old decorative lamp; preserves the windshield alpha and lower instrument registration |
| `public/assets/737-classic-v1.svg` | 1585 × 992 | The same full-size `cockpit-frame.png` supplies both posts, header, seals, windshield alpha and glare shield. `ops/assets/737-classic-frame.svg` overlays the Classic MCP and nameplate below the shield, with blue-grey trim, gauge openings and labels from row 578 down |
| `public/assets/asphalt.jpg` | 1254 × 1254 | Seamless, evenly lit airport asphalt texture without markings |
| `public/assets/grass.jpg` | 1254 × 1254 | Seamless olive/sage airfield grass texture |
| `public/assets/sky.jpg` | 1774 × 887 | Equirectangular sunny sky and cloud panorama |
| `public/assets/tree.png` | 1024 × 1536 RGBA | Isolated coastal pine with transparent background |
| `docs/images/*.png` | Various | Screenshots of the running game |

The cockpit frame is pre-rendered; instruments and controls are live. Exterior
terrain, runway markings, lights, buildings, static aircraft and vegetation
placement are generated by Three.js code. The training airport is fictional;
the Daxing airport scene uses the geographic data described below. UI icons come
from Phosphor Icons.

Rebuild both registered cockpit backgrounds with
`node ops/build-cockpit-fcu-frame.mjs`. The Airbus recess crop is recorded in
`ops/assets/cockpit-fcu-recess.json`. The live FCU has explicit +/- keys and
mode buttons inside this background aperture; no decorative rotary knobs or
separate raised faceplate are rendered. Autoflight mode keys with green state
indicators are mounted inside the aperture. The former decorative amber lamp
is replaced with adjacent original panel texture by the SVG composition.
The SVG and live controls share `game/src/views/fcu-layout.json` coordinates.
The transparent virtual stick remains independent in the lower-left gutter.
`node ops/check-fcu-fit.mjs` checks the actual components against the measured
black interior in the source artwork at multiple viewport sizes and languages,
including +/- actions, mode indicators and the vertical stick arrangement.

## Speech

### Boarding announcements

Each airline briefing plays a random offset of the stereo terminal loop.
The first chime starts five seconds into that loop. Each route's single MP3
follows the chime, with another chime 30 seconds after the announcement ends.
The two shared FLACs and route MP3s live in `public/assets/boarding-announcements/`.
The origin determines the languages. `ops/boarding-script.mjs` uses the airport
registry, translations and published passenger numbers. It spells out letters
and digits independently of ATC. Xiaoxiao and Jenny read Chinese and English.

Run `python3 ops/generate-boarding-announcements.py [flight numbers...]` with
NumPy, SciPy and FFmpeg with Rubber Band. Unchanged v2 clips are reused.
The initial migration takes the verified v1 language segments. New lines use
edge-tts. Each take is stretched once at 0.81 tempo with unchanged pitch,
then processed with a light PA filter and a diffuse hall response matched to
the supplied YJ1101 approval mix. Pass `--sounds TERMINAL_MP3 CHIME_MP3`
to rebuild the shared tracks from the supplied Dec 28 09:20 and Dec 27 20:40
recordings respectively. The generator crossfades the terminal recording
over one second and removes the chime's leading and trailing silence.

`boarding-clips.json` records the script identity and measured language
offsets. It and `boarding-sounds.json` include decoded durations in seconds,
byte lengths and SHA-256. Remove unreferenced predecessors after replacing
assets. Run `node --test game/tests/boarding-announcement.test.mjs`. For
real playback checks use `node ops/check-boarding-announcement.mjs URL loop`,
then `change` and `failure` on a local static build with Chromium CDP.

### Flight audio

Whole-line speech sources are self-hosted as mono MP3 at 24 kHz / 48 kbps:

- `public/assets/radio/` and `en/` retain base/legacy dialogue and the shared
  English height/safety callouts. Historical files remain available to open sessions.
- `public/assets/radio/pilots/` supplies the five Chinese cast members in both
  roles, plus separate unfiltered pilot recordings.
- `public/assets/radio/en/pilots/` supplies unfiltered English Guy recordings.

The airport, airline and ground dialogue extensions are described below. These are
synthetic recordings of fictional exchanges. Callsigns, training frequency,
clearances and emergencies are game scenarios.

| Role | Chinese dialogue | English dialogue |
| --- | --- | --- |
| Tower | E / G / H / J / Xiaoxiao, chosen per airport | `en-US-AriaNeural`, +22%, −6 Hz |
| Pilot | Same five-speaker pool; different from the tower | `en-US-GuyNeural`, +24%, −10 Hz |
| Shared safety/height calls | `en-US-GuyNeural`, +6%, 0 Hz | Same files |

Chinese radio uses Fish Audio E/G/H/J and Edge Xiaoxiao (+24%, −12 Hz).
English and legacy clips use edge-tts. Both pipelines normalize with FFmpeg; legacy radio sources also have baked band limiting. New pilot dry sources preserve the full speech band.
They are outputs, not voice models. Provider software, voice-model rights and
service terms are not conveyed by this repository's MIT license. See
[third-party notices](THIRD_PARTY_NOTICES.md).

Text, measured durations and cache fingerprints are in `game/src/comms/`.
The optional `ops/generate-radio.py` tool can regenerate recordings. Initial
MAYDAY/PAN PAN declarations contain three complete units from the same pilot
voice as the following report; `ops/verify-radio-prefixes.py` checks waveforms.

Runtime playback is entirely self-hosted. Web Audio adds radio band limiting,
compression, distortion, gated static and PTT clicks; clean safety calls have
priority. Engine, wind, rolling, reverse-volume and contact effects are
procedurally synthesized in `game/src/audio/soundscape.js`.

Routine gameplay radio uses shared phrase recipes in
`game/src/comms/phrase-catalogue.json`, authored from the existing approved
performances and the accepted audition takes. Phrase WAVs and independent donor
recordings are under `public/assets/radio/phrases/`. Runtime PCM assembly keeps
the original actor and speech rate, then applies the existing live effects. Old
whole takes remain available as complete fallbacks. New recipes can generate a
whole fallback from shared phrases without another recording. See
[Radio phrases](docs/RADIO-PHRASES.md) for authoring, validation and cache limits.

## Daxing airport scene

`game/src/airports/data/daxing.json` contains real OSM geographic geometry,
OurAirports runway endpoints and Mapzen/USGS terrain heights. Data sources and
their separate licenses are documented in [the pack notes](game/src/airports/data/README.md)
and [third-party notices](THIRD_PARTY_NOTICES.md). The build supplies the same
database as `assets/maps/daxing-source.json` for attribution and data sharing.
No public OSM raster tiles are scraped or included.

The continuous city layer additionally combines the pinned 2026-11-20 Hebei /
Beijing OSM extract with Shi et al. (2023) CC BY 4.0 East Asian building outlines
for Beijing, Langfang and Baoding. Self-hosted Copernicus Sentinel-2 imagery from
2025-10-13 supplies native 10 m ground pixels and footprint-weighted roof colours.
Northern village/estate/logistics heights and neutral facades are estimates when
source tags are missing. Shared templates, advance preparation and IndexedDB
reuse follow the other city worlds. [Sources and rebuilding](game/src/airports/data/DAXING-CITY.md).

The Daxing terminal is an original procedural mesh built from its OSM outer
footprint. Bronze roof shape, height, glazing, jet bridges, parked aircraft,
support buildings and runway-area grading are simplified visual estimates.
Architectural photographs and commercial airport models are not bundled.
The roof palette follows the user's selected
[CCTV aerial photograph](https://p1.img.cctvpic.com/cportal/img/2019/9/16/1568613858629_341_1000x1174.jpg)
and [China Daily photograph](https://img3.chinadaily.com.cn/images/201909/25/5d8afdfba31099ab43d18ba3.jpeg):
orange-copper metal, golden highlights, red-brown shade and dark blue-grey
glazing. These photographs are references only and are not distributed assets.

Eight Chinese and eight English `daxing-*.mp3` clips cover runway 17L takeoff,
approach, missed-approach return and final. They use the same voice profiles
and normalization as the training radio; measured durations and a separate
cache fingerprint are in `game/src/comms/daxing-radio.json`. They are fictional
game exchanges, not recordings or operational instructions from Daxing ATC.

Twelve Chinese and twelve English `ground-*.mp3` clips cover push/start approval,
taxi clearance, holding, runway entry, taxi-speed reminders and hold-short
corrections. They retain the existing pilot/tower voice profiles and radio DSP.
`game/src/comms/ground-radio.json` supplies scripts, per-language durations and
the cache fingerprint. Ground uses the tower voice to avoid adding another
character. The crew handles all radio actions automatically.

The derived departure route is in `game/src/airports/data/daxing-departure.json`,
with source feature IDs and explicitly labelled game holding/lineup positions.
It is also downloadable as `assets/maps/daxing-departure.json` (ODbL).

## Xiaoshan and route selection

`game/src/airports/data/xiaoshan.json` and `xiaoshan-departure.json` contain the
second real airport pack and stand 251/taxi derivative. The build supplies
`assets/maps/xiaoshan-source.json` and `assets/maps/xiaoshan-departure.json`.
See [source and rebuild notes](game/src/airports/data/XIAOSHAN.md).

`xiaoshan-scene.js` is an original native mesh following OSM terminal/bridge/
tower footprints. White/silver curved roofs and dark rooflights follow the
[CSCEC T4 completion report](https://english.cscec.com/CompanyNews/CorporateNews/202209/3580909.html).
Photos were references only and are not bundled. Heights and architectural
surface details remain visual estimates; [asset notes](game/src/airports/xiaoshan-scene-notes.md).

The offline map uses Natural Earth 1:110m land outlines, simplified/rounded in
`world-land.json`; its source URL is embedded. Natural Earth data are public
domain ([terms](https://www.naturalearthdata.com/about/terms-of-use/)). No online
map tile service or runtime API is required.

Forty Xiaoshan clips (20 ZH/20 EN) cover ground and runway 07 exchanges. Sixteen
route clips (8 ZH/8 EN) cover departure climb, cruise readiness, destination
briefing and approach contact. Scripts, measured durations and separate cache
fingerprints are in `xiaoshan-radio.json` / `airline-radio.json`. Existing voice
profiles, serious delivery, radio DSP and all prior clips remain unchanged.
Totals with Changi: 151 Chinese/shared and 130 English clips.

## Changi airport

Original code-built terminal, Jewel dome and control-tower geometry in `changi-scene.js` uses source footprints and documented visual estimates; no reference photographs are bundled. Geographic sources and licenses are in [Changi pack notes](game/src/airports/data/CHANGI.md) and [scene notes](game/src/airports/changi-scene-notes.md). Forty additional Changi clips (20 per language) use the established pilot/tower voices, fast delivery and runtime radio effects. Before the three-airport expansion, this brought the total to 281 clips (151 Chinese/shared, 130 English); the current network totals are below.

## Kansai, Kennedy and Los Angeles

Three independent airport packs extend the network to six airports. Their original
code-built terminal and landmark meshes use attributed source footprints and
visual estimates, with no bundled reference photographs. Their source/DEM/coast
and departure derivatives are distributed under `assets/maps/`, separately from
MIT game code. See [Kansai](game/src/airports/data/KANSAI.md),
[JFK](game/src/airports/data/JFK.md) and [LAX](game/src/airports/data/LAX.md).
Each adds 40 recordings with the established fast, serious pilot/tower voices:
20 Chinese and 20 English, with measured durations and cache fingerprints.
Network totals: 401 MP3 clips (211 Chinese/shared, 190 English).

## Flyable exterior aircraft

`public/assets/aircraft/skyline-320-uv1.glb` is the original code-authored airframe
with stable UVs, named animation joints and selectable sharklet/small-fence
wingtips. External, mipmapped KTX2 paint atlases supply the original YUNJI AIR
appearance and period-inspired US Airways N106US markings for Flight 1549. Only
the chosen livery and resolution are loaded. The geometry remains an authored
approximation; no commercial aircraft mesh or third-party paint texture is used.
The older `skyline-320.glb` remains available to existing sessions.

UV layout, source SVG/PNG artwork, versioned runtime assets, the self-hosted Basis
transcoder, exact rebuilding steps and measured rendering budgets are documented
in [the aircraft asset notes](game/src/aircraft/ASSET.md). Historical identity uses
the [FAA's aircraft photograph and Flight 1549 account](https://www.faa.gov/lessonslearned/transportairplane/accidents/N160US).
Decoder and historical-marking notices appear in [third-party notices](THIRD_PARTY_NOTICES.md).

## LAX city imagery and landmarks

`public/assets/cities/lax/` contains nine genuine USDA NAIP RGB orthophoto
WebPs captured11 May2022 (overview4000×2650 plus eight1024² details), totalling
6,242,846 bytes. These are public-domain source imagery with attribution, not
generated photographs. `imagery.json` records all31 source COGs, acquisition
dates, source/output hashes, bounds and reprojection/resampling. Original COG
reads are build-time only; no imagery provider is contacted during gameplay.

`sea-mask.png` is a16,020-byte north-up grayscale derivative of the existing
LAX OSM ocean polygon, including its island holes. It masks coarse submerged
terrain triangles without changing the land DEM. The original nine colour images use about
101MB of GPU memory including mipmaps; the single-channel mask adds10.6MB.

The current LAX loader uses the separately fingerprinted `imagery-lod.json`:
a2048² outer-region base, the original city overview, nineteen2048² detail
WebPs and two source-derived sea masks. Its114 NAIP catalog records span
24 April–13 May2022, with exact per-source dates retained. Eighteen detail
tiles extend across the airport and22km arrival corridor, and one covers
Downtown. Only three detail slots are sampled, with a four-texture cache;
estimated imagery/mipmap/mask residency stays below200MiB. Original images
and their manifest remain available for reproducibility. Build with
`ops/build-lax-imagery-lod.py`; gameplay uses no external imagery service.

Original source-aligned SoFi/Forum/skyline recognition geometry is documented
in [landmark notes](game/src/airports/lax-city-landmarks-notes.md). The16
landmarks use16,031 triangles before shared-material batching, including
metre-scaled tower glazing and recessed floor belts.

The continuous city pack covers available source footprints across the full
60 km LAX terrain: 1,894,606 source buildings in 947 source chunks and 263
shared far draw batches. `buildings-v2.bin.gz` is 160.4 MiB and loads only at
LAX; its manifest records
exact count/bytes, source/output hashes, ODbL attribution and height provenance.
Repeated homes share original flat/hip/gable templates, with compact 39-byte
instance parameters and shared vertex arrays. Near complex outlines/courtyards
retain source geometry; middle-distance ordinary buildings share boxes; distant
low buildings use source-derived district massing while towers stay individual.
All middle/far chunks prepare before flight, nearby detail warms in every
direction, and all prepared variants remain cached until world disposal.
GPU buffers are managed independently. Full source contact geometry remains
resident and separate from render LOD. Template architecture and inferred
heights/colours are visual estimates, not surveyed reconstructions.
Roof colours sample NAIP, nearby roofs share the terrain's high-resolution
image cache, and facade colours vary by stable neighbourhood/source-ID seeds.
No additional bitmap facade textures are created; tower glazing retains its
128 KiB procedural map. The original airport/terminal models remain intact.
The former v1 pack is retained for reproducibility/cached earlier previews.

The old1,507-building sample remains as a legacy source/physics regression
fixture and is not rendered together with the continuous pack. Geographic
derivatives retain ODbL; original generation/rendering code remains MIT.
[Data/rebuild notes](game/src/airports/data/LAX-CITY.md).

The LAX terminal realism pass is original code-authored geometry with five
procedural DataTextures (448KiB raw before mipmaps). It adds curtain walls,
panel joints, roof seams and services, skylights, structural piers, canopies
and detailed jet bridges. No reference photo, purchased mesh or third-party
terminal texture is bundled. [Terminal notes](game/src/airports/lax-scene-notes.md).

## Xiaoshan city scenery

The shared city renderer now also serves Hangzhou/Xiaoshan, using781,740
source footprints: updated OSM buildings/context and Shi et al.2023 East Asian
footprints (CC BY4.0, DOI10.5281/zenodo.8174931). OSM polygons take priority,
with duplicate/water/airport/road conflicts removed. The combined geographic
database retains ODbL and CC BY attribution, independently of MIT code.
Building data are53.2MiB, loaded only at Xiaoshan. Most missing heights/types
use documented stable neighbourhood estimates. Source IDs distinguish eab/
from OSM ways/relations. Apartments, factories and village homes share original
templates; complex near outlines remain source-based. All prepared models
persist until world exit, with airport-keyed contact/camera/obstacle indexing.

Ground images contain modified Copernicus Sentinel data2025, processed by
ESA/Microsoft Planetary Computer:51RTP,2025-09-16, native10m RGB. A2048²
regional base,4096² overview and twenty1024² details total15.3MiB; they do not
claim sub-metre aerial detail. Runtime requests are entirely self-hosted, with
no Esri or credentials. Native image/source/output hashes and selected archive
member CRC/SHA256 are retained in the manifests. The original white/silver T4
complex gains local shadows without changing its source plan or stand route.
[Detailed sources and rebuilding](game/src/airports/data/XIAOSHAN-CITY.md).


Xiaoshan building revision 2 samples colours inside the original footprints
from native 10 m pixels, retaining blue/red roof panels. A conservative RGB
vegetation screen excludes 18,745 estimated EAB outlines, retaining every OSM
outline. Full before/after comparison verifies identical positions, source
rings, shared frames and physical heights for all 781,740 retained buildings.
The v1 pack remains available for cached previews; only v2 loads in the updated
scene. This screen is a visual estimate, not confirmed demolition.

## Changi city scenery

The Singapore/Changi city layer adds 176,208 source buildings in 577 chunks
(13.7 MiB download, approximately 26.4 MiB decoded contact data), using the pinned 2026-11-20 OSM footprint and
context database, with source heights/floors where available and deterministic
apartment-estate, landed-house and logistics estimates elsewhere. It reuses the
compact shared templates, persistent model caches and airport-keyed collision
index. Courtyard/source geometry remains separate from render LOD.

The self-hosted ground/roof imagery contains modified Copernicus Sentinel data
2025–2026: four dated 10 m RGB acquisitions for each of tiles 48NUG and 48NVG.
Cloud/shadow classification screens the composite; approximately 99.61% of its
pixels have a screened valid observation, with a recorded observed-pixel fallback
elsewhere. The 2048² base, 4096² overview and 36 1024² details total 12.3 MiB
before the small OSM-derived marine masks. No aerial-resolution claim, Esri
integration or external runtime map request is involved. Original glazed bridge
detail and airport sun shadows preserve source terminal/stand paths.
[Source dates, interpretation and rebuild notes](game/src/airports/data/CHANGI-CITY.md).

## JFK continuous city scenery

`assets/cities/jfk/` contains 1,759,833 OSM-derived buildings in 1,084 chunks
(124.2 MiB compressed, 173.8 MiB uncompressed binary; 221.1 MiB expanded source arrays), marine masks and self-hosted NAIP
imagery (281.5 MiB before small masks). Geofabrik NY/NJ sources are pinned to
2026-11-20; all 174 original NAIP items date from 2022-07-10 to 2022-10-07.
Native 0.6 m imagery is reduced to 1.2/2.4 m working pixels and approximately
1.4/2.8 m rendered detail. Manifests retain source identities, dates and hashes.
Shared houses, estimated facades, roof services and glazed bridge detail are
original code-built assets. Height tags/floors take priority over stable estimates.
[JFK city source and processing notes](game/src/airports/data/JFK-CITY.md).

## Osaka Kansai continuous city scenery

`assets/cities/kansai/` contains 1,107,260 buildings (602,428 OSM and 504,832
supplemental Microsoft outlines) in 1,035 chunks: 75.5 MiB compressed and
132.3 MiB expanded source/contact arrays. Original shared Japanese pitched-house
templates and facade estimates reuse the mapped-city rendering/caching pipeline.
Source OSM heights/floors take priority. Four explicit underground outlines are
excluded; conservative vegetation-only screening removes 225 Microsoft estimates.

The 98.5 MiB local GSI imagery pack has 115 detail tiles plus overview/regional
images and original marine masks with 258 island holes. Source tile pixel spacing
is approximately 0.99 m airport / 1.97 m coastal / 3.94 m regional; original survey
resolution and capture dates are not supplied by the JPEG endpoint. All source
URLs, retrieval information, image/working-raster hashes and Microsoft source
partition fingerprints remain in the manifests. Original glazed bridge details
and sun shadows preserve the source terminal/stand/bridge geometry.
[Sources, limitations and rebuilding](game/src/airports/data/KANSAI-CITY.md).

## Airline arrival and parking routes

The six `game/src/airports/data/*-arrival.json` files derive taxiway geometry
from the already attributed bundled OSM airport packs, generated by
`ops/build-arrival-taxi.mjs`. Each route retains source way identifiers.
Stand handoffs, center-of-gravity stop offsets and waypoint/clearance rules
are game estimates; they are not operational airport charts. The derivatives
retain the source ODbL terms. New bilingual route/taxi/parking dialogue uses
the existing recorded-role profiles and radio DSP; generation and measured
clip durations are maintained in `ops/generate-journey-radio.py` and the
airline radio pack. No external speech service is needed during play.

## Climb-to-cruise dialogue

`airline-cruise-climb-*.mp3` provides a pilot request to climb to FL330, the
controller's clearance, and the pilot's readback in both languages. At roughly
3000 ft, the aircraft has not reached cruise: the remainder of climb, cruise
and most descent is explicitly skipped. All three recorded lines play at their
normal speed; if they outlast the camera, speech and captions continue under
black before the airport switch. Measured durations, actual browser media end
and content/version fingerprints keep playback complete. Older
`cruise-entry` files remain solely for sessions using historical bundles.


### Active Chinese radio cast

The approved Fish Audio voices are E (温和日常男声,
`41aafb356afe4d46925ab37fbb588c79`), G (从容雅致男声,
`0a86f2f473514783a93b37dad673613e`), H (Jimmy 男中音,
`09f2e5951ea543319af82e7d2219a92c`) and J (金,
`048222d36be842f199ec8ac71993dce4`). Edge Xiaoxiao
(`zh-CN-XiaoxiaoNeural`, +24%, −12 Hz) is the fifth speaker. Each has 203
pre-generated Chinese pilot/tower lines covering training, emergencies, ground
and all real airports. Each flight keeps one pilot and independently selects a controller at origin
and destination. Controllers may match each other, but neither matches the
pilot. The per-airport mapping survives retries, go-arounds and transitions. English retains its existing actors.
`game/src/comms/pilot-voices.json` records source IDs, text, actual durations,
roles, service-model names and content hashes for all current files, including
510 unfiltered Chinese pilot variants. Its historical
filename and `assets/radio/pilots/` directory now serve both Chinese roles.
English retains the Guy/Aria profiles; clean safety/height callouts are unchanged.

`ops/generate-radio-cast.py` stages both-role packs, reads its Fish credential
through hidden stdin, and uses only `s2.1-pro-free` for new Fish takes. It reuses
all previously approved E/G/H pilot and Xiaoxiao tower files and caches new takes.
Ten same-speaker three-MAYDAY / three-PAN-PAN WAV sources and their fingerprints
are preserved in `ops/assets/pilot-voices/`. J's MAYDAY source comes from its
approved continuous take, without inter-MAYDAY pauses. Its pinned original and
edit metadata are retained as `ops/assets/pilot-voices/j-mayday-source.mp3` and
`j-mayday-source.json`. Emergency
reports use the same speaker as their signal. The VHF preset in
`game/src/comms/radio-presets.js` supplies the runtime VHF treatment; controllers
always receive its narrower speech band, compression, gated
hiss/crackle and PTT clicks. Pilots use unfiltered recordings with a true live
bypass in cockpit view and live VHF in exterior views; view changes do not
replace or seek the media. `ops/generate-pilot-clean.py` reuses original Chinese
takes and exports dry English pilot speech with the existing Guy profile.
`english-pilot-clean.json` records English dry scripts, durations and hashes.
Cockpit callouts remain on a separate clean path.
`ops/check-pilot-voices.mjs` verifies current dialogue coverage and every audio
hash before tests/builds. Runtime playback is self-hosted with no API request.

### Regional woodland scenery

Original code-authored crown/trunk templates and procedural foliage shading are
shared across the six mapped airport regions. JFK and US1549 additionally
share the NYC vegetation derivative described below; the other airport packs
retain their pinned OSM features. LAX ships a source-coordinate woodland derivative under
ODbL from the same attributed Los Angeles extract. No purchased tree models or
external runtime imagery service are used. Positions within woodland areas,
missing heights and inferred canopy appearance are visual estimates. See
[woodland source and implementation notes](game/src/airports/data/WOODLANDS.md).

## Airport roads and moving ground traffic

The self-hosted road networks at LAX, Xiaoshan, Changi, JFK, Kansai and Daxing are OpenStreetMap derivatives (© OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright)), extracted from the pinned BBBike Los Angeles and Geofabrik regional PBFs already used by the airport packs. Source way/node IDs, retained tags, checksums, estimated bridge heights and traffic assumptions are distributed with `public/assets/cities/<airport>/traffic-v1.json` and its compressed source database. Five shared vehicle models are original programmatic geometry; no third-party vehicle models are used. See [road data and runtime notes](game/src/airports/data/ROAD-TRAFFIC.md) for coverage, rebuilding, caching and limitations.

Regional traffic additionally uses `traffic-region-v1.json` and the immutable source tiles in `public/assets/cities/<airport>/traffic-region-v1/`. They preserve original OpenStreetMap way identities and source attribution under ODbL 1.0; the JFK regional network includes both pinned New York and New Jersey PBFs. Road/lane geometry, shared vehicles and their motion are generated by the project.

The shared NYC derivative at `public/assets/cities/new-york/` includes
31,704 clipped forest/park/garden polygons, distributed as a compressed source
with checksum/provenance metadata, plus 275 regional road tiles. It uses the same
pinned New York and New Jersey snapshots/hashes as the JFK building pack under
ODbL 1.0. Unchanged road tiles and NAIP/river masks are referenced at their original
paths. Park canopy coverage, road/path clearances, tree positions/sizes and car
flows are estimates; this modern source is not a surveyed 2009 reconstruction.
The shared, offline-prepared tree array pack references these same inputs and
uses one MSL placement with per-scene datum offsets. Winter branch/evergreen
geometry is original project code. See the shared NYC
section in [Development](docs/DEVELOPMENT.md#shared-new-york-region) for rebuilds.

## US Airways 1549 historical scenario

The scenario reuses the self-hosted JFK NAIP/building source in a shared horizontal
frame. River level is MSL 0. Source references, acquisition dates and explicit
estimates are published in `public/assets/maps/us1549-source.json`; this is not a
2009 photographic reconstruction. The bridge, static ferries, birds, splash,
rafts and presentation-only rescue boats are original programmatic geometry.
Physical aircraft contact anchors remain shared with the existing authored model.

Original bilingual dialogue is in `game/src/history/radio-script.json`.
`voice-assets.json` identifies 282 self-hosted dry MP3 clips, measured
durations, texts, roles, providers and SHA-256 hashes. Chinese uses the approved
E/G/H/J/Xiaoxiao pool: the captain is fixed to H and the first officer to G,
with an independent controller from the remaining actors. Fish
clips use only `s2.1-pro-free`, Xiaoxiao uses the approved Edge profile. English
retains Guy/Aria and adds Andrew as the distinct first officer. Retries retain
identities. MAYDAY is recorded as one continuous same-speaker source. Captain
radio is dry in cockpit and VHF outside; controllers always use VHF, first-officer
intercom stays dry, and cabin announcements use a separate PA preset.

`ops/generate-us1549-radio.py` generates resumable takes; Fish credentials default
to the Git-ignored local file and are never runtime dependencies. The fixed
Chinese first officer uses a separate brisk source-delivery profile; measured
durations and rescue closing mixes use those same takes at normal playback speed.
`ops/check-us1549.mjs --audio` verifies all files and their measured formats.

### Failure-scene radio montage

`game/src/failure/script.json` contains original bilingual field reports and
instructor lines. Emergency-role casting is explicit in
`game/src/failure/cast.json`: Chinese field reports/instructor use Xiaoxiao,
dispatch uses Yunxi and responding units use Yunjian. English uses Andrew for
field reports/instructor, Guy for dispatch and Aria for responding units.
Yunxi and Yunjian are additional Edge voices for this emergency scene; the
normal crew and airport controller casts retain their established identities.
Controller calls and short
acknowledgements are curated excerpts of the existing approved recordings;
`game/src/failure/voice-assets.json` records source paths, hashes and excerpt
ranges. The flight's selected controller is retained. These are game
performances, not historical accident or police recordings.

The failure manifest contains 196 mixes. Four instructor-only cues remain dry.
The other 192 share field-recorded vehicle beds with the TACA 110 incident
mixes and US1549 rescue sequence. Earlier published versions remain available
to open sessions. Each mix retains
normal speech speed while combining distinct voices, narrow-band distortion,
carrier dropouts, synthetic noise and distant siren/boat ambience. The final
confirmation has less masking as the background continuously fades. Field
reports and final confirmations have their own narrow-band, saturated radio
channel with carrier noise and opening/closing squelch, in addition to the scene
ambience. Dispatch includes brief noisy dropouts while a slightly wider radio
band preserves the distinction between the three principal speakers. Runtime
streams a single mix and uses its measured cue timeline for captions.

[Recording credits, licenses, versions and excerpt times](THIRD_PARTY_NOTICES.md#emergency-vehicle-field-recordings)
cover both premixed and flight-number-specific audio. Police alternate high
notes, the fire engine uses a lower horn with the 30 Hz cab rumble filtered
out, and the ambulance has a natural passing pitch change. The excerpts
contain no discernible speech or music. Kevin.B’s [Edinburgh ambulance video](https://commons.wikimedia.org/wiki/File:Ambulance_responding_sirens_in_Edinburgh_%282019%29.webm)
(2020-04-01 upload) was auditioned and excluded. Its late peak overloads
on decode and the existing speech rights do not establish permission to
release the combined mix under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
The Sichuan subjective blackout is a separate in-flight effect, outside
the incident and rescue sequences.

`game/src/failure/sirens.json` pins three uninterrupted stereo MP3 stems.
Each cue lists vehicle, entrance, closest approach, exit, initial and final
pan, level, and distant and near filter cutoffs. The runway engine arrives
first. On water, vehicles stay on the far bank under the boat and wash.
A shared envelope leads transmissions by 160 ms, holds at 36% gain across
overlaps and recovers over 420 ms. The dynamic route mixer applies it after
resolving the flight number and moving the cues. Each result plays through
one media clock. TACA's ten dialogue sources in `authoring/taca110/` were
recovered from the 2bb3ba89 mixes by subtracting the original deterministic
siren (1,105 samples of MP3 delay, measured gain 0.95063), trimming at the
caption boundaries and fading 4 ms at each edge. The original cast, carrier
texture and cue offsets are retained.

To update the beds, install FFmpeg, ffprobe and `ops/requirements-tts.txt`,
prepare the pinned assets and put the three source files above in a local
input folder with their original filenames. The script verifies SHA-256
before editing. Run from the repository root.

```sh
node ops/qa/run.mjs run -- python3 ops/rescue_sirens.py INPUT_FOLDER
node ops/qa/run.mjs run -- python3 ops/build-failure-mixes.py --changed-sources-only
node ops/qa/run.mjs run -- python3 ops/generate-rescue-audio.py
node ops/qa/run.mjs run -- python3 ops/build-taca-failure.py
node ops/lock-cloudline.mjs --sirens
node ops/check-failure-audio.mjs
node ops/check-rescue-audio.mjs
python3 ops/check-siren-mixes.py
```

The profile keys include the stem hashes, timeline and duck settings. Bump
the profile for changes to the mixing algorithm. Existing speech can be
reused without TTS. Regenerate changed failure lines separately with
`ops/generate-failure-audio.py`. Normal play reads only self-hosted media.

### Fixed historical crew and successful water rescue

US1549 captain and first-officer casting is fixed in
`game/src/history/crew-cast.json`: Chinese H / G and English Guy / Andrew.
The established synthetic actors were selected for a restrained, lower captain
and a distinct, brighter procedural first officer, with public interviews as
casting references ([Sullenberger, 2009](https://abcnews.com/video/47427104/),
[Skiles, 2009](https://charlierose.com/videos/14176)). This is an artistic
casting direction, not a measured voice match or a voice clone. These existing
actors remain available to ordinary missions; historical retries and language
changes keep the same role mapping. Controllers remain separate from both crew.

`game/src/history/rescue-script.json` and `rescue-assets.json` define original
successful-ditching field reports, dispatch and responding units. They reuse
the emergency cast in `game/src/failure/cast.json`, the selected controller's
existing rescue call and the fixed first officer's existing closing line.
Eight 19-second mixes cover both languages, eligible controllers and controlled /
damaged survival. The active source/mix set is about 1.5 MiB. Distant recorded
shore sirens, water wash and approaching boat engines fade under the dry closing
line. Other transmissions have individual radio band-limiting, distortion,
carrier noise and squelch; dispatch contains a short interference burst.
The scene confirms flotation and evacuation in progress, without inventing an
all-passengers-rescued outcome. Rebuild with `ops/generate-rescue-audio.py` using
the existing TTS requirements, then run `node ops/check-rescue-audio.mjs`.

### Historical opening dialogue and bird-ingestion effects

`history/opening-script.json` / `opening-assets.json` contain six normal
departure calls for the fixed captain and eligible controllers. Chinese calls
join approved same-actor performances: the existing Cactus 1549 prefix and the
routine planned-route dialogue, omitting the unrelated fictional callsign.
The manifest preserves every source fingerprint and measured excerpt range.
English retains the existing Guy/Aria profiles. All clips play at normal speed;
no real accident audio or new cloned voices are used. Regenerate with
`ops/generate-history-opening.py`, then validate with
`node ops/check-history-opening.mjs`.

`audio/bird-strike.js` synthesizes original low-frequency, closely spaced dull
strikes followed by two decelerating engine-shaft layers and fading airflow.
Its bounded stereo buffer is prepared during normal climbing, resumes at the
current flight-time offset after pause and remains continuous across the cockpit
cut. It does not replace the established engine bed or change engine physics.
`history/engine-smoke.js` adds one bounded, camera-facing instanced puff system
at the shared authored nacelle anchors. The gray ingestion trails fade over time,
use no bitmap assets, and never enter collision geometry or recorded state.

Historical upper-Hudson water: OSM tidal-water relations
[1845135](https://www.openstreetmap.org/relation/1845135),
[14141926](https://www.openstreetmap.org/relation/14141926), and
[17066325](https://www.openstreetmap.org/relation/17066325), © OpenStreetMap
contributors / ODbL-1.0. Pinned source XML, versions and hashes are retained under
`ops/assets/us1549-water/` and `game/src/history/tidal-water.json`. The derived
river faces and event-only masks retain source banks/islands and use the existing
MSL-zero water model. Source modern shorelines are a historical scenery estimate.
`public/assets/cities/us1549/imagery-river-v1.json` references the existing JFK
NAIP photographs without copying or changing them; its two new masks are rebuilt
by `ops/build-us1549-water.py` and checked offline by `ops/check-us1549-water.mjs`.

LGA operations use the local `game/src/airports/data/lga.json` supplement from the
same pinned Geofabrik New York source and OurAirports (ODbL/public domain). NYC
photography, buildings, woodland and road payloads remain shared. Terminal details,
holding/alignment offsets and radar-vector extent are game estimates; see
[LGA source notes](game/src/airports/data/LGA.md). No new third-party aircraft or
terminal model was introduced.

## Original A380 exterior

`public/assets/aircraft/skyline-380-uv1-v2.glb`, its v1 predecessor and the YUNJI A380 paint atlases are
original code-authored game assets. The Blender template, independent UV contract,
paint generator, references, dimensions and limitations are documented in
[A380 notes](docs/A380.md). No external aircraft mesh or airline paint is bundled.

The continuous-flight fallback reuses the bundled Natural Earth land polygons
(`world-land.json`) as a coarse, locally generated land/sea texture beyond the
authored airport DEMs. It adds no external service or higher-resolution source.
See [continuous flight](docs/CONTINUOUS-FLIGHT.md) for coverage limits.

### Qantas 32 historical scenario

Original bilingual reconstruction audio is under `public/assets/radio/qf32/`, with
script, measured durations, fixed cast and SHA256 identities in
`game/src/history/qf32/`. `ops/generate-qf32-radio.py` uses the approved Chinese
Fish actors (free profile, local ignored credential) and the documented Edge
actors for English/additional emergency roles. No historical audio or cloned
crew voices are used. Chinese callsign 32 is synthesized as 三二. The original
procedural turbine-failure sound and source-derived runway geometry introduce no
external runtime dependency. See [scenario notes](docs/HISTORICAL-QF32.md) for
investigation sources, scene/model limits and authored damage estimates.

### QF32 historical exterior paint

`public/assets/aircraft/liveries/qantas-vh-oqa-2010/v1/` contains original SVG artwork and generated 2K/4K PNG authoring atlases plus mipmapped KTX2 runtime atlases. `ops/build-qf32-livery.py` reconstructs the period appearance from the [FAA QF32 overview photograph](https://www.faa.gov/lessons_learned/transport_airplane/accidents/VH-OQA). No photograph or third-party aircraft texture is redistributed. QANTAS lettering, the red tail/white kangaroo motif and VH-OQA identify the historical aircraft; airline names and marks remain their owners’ trademarks. Artwork is an approximation and uses the existing immutable A380 UV1 geometry; no runtime font or external imagery service is required.

### Sichuan 8633 scenario

Independent original A319 exterior (`skyline-319-uv1.glb`), UV1 contract and B-6419 paint are authored by `ops/aircraft/a319.py` and `ops/build-sichuan-livery.py`, using the existing original family geometry tools. The short-body conversion retains the wing/engine centre section and owns its contacts and eye point. Airline lettering and bird motif are original approximate reconstructions; marks remain their owners’ property. New bilingual recordings under `assets/radio/sichuan/` are original fixed-cast performances generated by `ops/generate-sichuan-radio.py`; two non-crash black-scene mixes use those sources. Procedural impact, airflow and breathing are original Web Audio synthesis. Version 2 adds original cockpit-registered vector glazing/breakage and mask controls, estimated snow/rock terrain colours and revised fixed-cast injury/recovery dialogue, without character models. Shuangliu airport OSM/OurAirports geometry and local Mapzen/Tilezen DEM provenance, constraints and rebuild instructions are documented in [Sichuan 8633](docs/HISTORICAL-SICHUAN8633.md). No runtime source downloads, external scenery service or historical original audio is required.

### Chengdu Shuangliu / CTU

The shared routine/historical Shuangliu scenery uses local attributed OSM/Geofabrik, East Asian building footprints (Shi et al. 2023, CC-BY-4.0, DOI 10.5281/zenodo.8174931), Copernicus Sentinel-2 RGB from 2026-05-05 (native 10 m) and the existing Mapzen/USGS DEM. Original terminal details, estimated heights and short recorded radio phrases are authored for this project. See [source notes](game/src/airports/data/SHUANGLIU.md) and the city manifests for hashes, dates, estimates and licenses.

Sichuan 8633 revision 3 subjective incapacitation audio is rebuilt with
`ops/build-sichuan-incapacitation.py` from the existing fixed-cast recordings and
original procedural wind/static/siren layers. Content hashes, durations and source
paths are in `game/src/history/sichuan/incapacitation-assets.json`; the four mixes
are local assets (~0.3 MiB total). Background dispatch fragments are intentionally
unintelligible subjective sounds, not factual reports of a crash. These mixes
have no caption timeline. Frost and breath mist are original SVG/CSS effects.

Shanghai Hongqiao/Pudong share attributed OSM/OurAirports/Mapzen and Copernicus Sentinel-2 derivatives; source dates, licenses, estimates and rebuilding are documented in [Shanghai source notes](game/src/airports/data/SHANGHAI.md).

Additional runway speech uses complete runway-number recordings and same-role instruction units in `game/src/comms/runway-catalogue.json`. Asset hashes, complete-utterance audit receipts and generation requests are preserved in `ops/assets/runway-radio/`. See [multi-runway scope and estimated exit signage](docs/MULTI-RUNWAY.md).

AF447: original A330-203 mesh (`ops/aircraft/a330-203.py`), independent `a330-uv1` atlas and period-inspired Air France F-GZCP paint (`ops/build-af447-livery.py`). Airline identity is for historical identification; no third-party CAD or aircraft texture is redistributed. AF447 crew dialogue is original bilingual interpretation, not CVR audio; manifests pin actors, text, provider, durations and hashes. See [AF447 notes](docs/AF447.md).

## Hong Kong modern and 2010 airport

VHHH/HKG uses independent full modern/2010 snapshots, dated Landsat RGB and shoreline, pinned CAD runway/navigation tables, modern OSM geometry and shared historical SRTM terrain. Whole new runway/ground recordings retain the established voices. Sources, editions, licensing, accuracy limits, hash locking, historical exclusions and rebuilding are in [Hong Kong notes](game/src/airports/data/HONGKONG.md). Original reference charts and photographs are not bundled.
### A330-342

Independent original A330-300 / Trent 700 model and two original vector paints:
`public/assets/aircraft/skyline-a330-342-uv1.glb`, `yunji-a330-342/v1` and
`cathay-bhll-2010/v1`. The external 2K/4K KTX2 atlases include complete mipmaps
and pinned hashes in `game/src/aircraft/a330-342-livery-manifest.json`.
[Aircraft notes](docs/A330-342.md) distinguish official dimensions/ratings,
dated historical references and visual/game estimates. Reference photos are
not redistributed. AF447 resources are unchanged and hash-pinned separately.

### Regional flight terrain

Run `python ops/build-region-terrain.py` with Node, NumPy, Pillow and rasterio.
Only authoring needs network access. The source lock in
`ops/assets/region-sources-v1.json` records SHA-256 of Terrarium PNGs and of the
decoded WorldCover v200 16× overview bytes, plus the hashes of the Copernicus
GLO-30 Water Body Mask GeoTIFFs. The per-source audit counts all formerly
raised marine nodes, the subset surrounded by eight flat water neighbours,
dry-centre candidates, corrected coastal classifications and mixed cells. Use a clean `qa/region-sources`
for a fresh acquisition. Check for source lock changes before accepting updates.
[Attribution](THIRD_PARTY_NOTICES.md#regional-flight-terrain).

The display-only atlas is rebuilt with `python3 ops/build-terrain-cover.py`
(NumPy, rasterio and Pillow with WebP). It uses the same 2021 ESA WorldCover
v200 16× overview and checks the decoded bytes against the regional source lock.
The two offshore entries without a raster are omitted. The ordered WGS84
southwest corners in `game/src/terrain/data/cover-v1.json` index 3° cells
in row-major order. Each 250² north-up tile averages 9×9 samples per texel
by class (trees, scrub, grass, cropland, settlement, bare ground, snow,
wetland, mangrove and moss). Water and no-data reduce confidence rather than
adding a second shoreline. RGB is premultiplied in sRGB by this confidence
and the outer 20-texel fade. Each side takes three pixels from its neighbours
for bilinear filtering. The 1536² lossless WebP is named by version and digest
under `public/assets/terrain/cover/`, outside the city, radio and map packs.
The runtime shares one atlas and one 120×60 R8 lookup per world. It uses
the widest already loaded city image (coarser for equal extent) and its
mipmaps over that base. Beyond the pinned coverage the relief palette remains
an approximation. No class or colour value is a flight-surface input.

Each v1 record pins three WGS84 points (origin, +1 km X, +1 km Z), symmetric
half extents in metres, spacing and the digest of the unpacked binary. Rows go
from negative to positive source Z, columns from negative to positive X. Each
little-endian uint16 stores whole metres above mean sea level in the upper
14 bits, permanent water in bit 0 and sea in bit 1. Only word 3 represents
sea. The source lock describes this encoding. 65535 is reserved for missing data and
rejected. Heights use the source DEM's nominal MSL datum without a local
geoid adjustment. Submerged terrain is raised to sea level. The water vote
requires at least four class-80 pixels in a 3×3 neighbourhood. Where offshore
coverage is absent the compiler requires nonpositive Terrarium elevations.
A permanent-water node classified as ocean by GLO-30 (WBM 1) is set to
0 m MSL regardless of DEM value. Missing offshore WBM tiles are accepted only
when every sampled node is WorldCover water. A dry WBM centre within the
marine shoreline stencil overrides a broad water vote to retain small islands.
Lake and river classes do not trigger the ocean rule. Small islands, narrow
rivers and tidal flats may still be unresolved at 500 m. Mixed triangles
split at the midpoints of edges crossing the marine boundary. The renderer
and contact sampler use the same diagonal and zero-height shore vertices.
The last shared row retains the regional ocean mask, even when the global
atlas puts land there. In overlapping airport grids, each mesh keeps its
own measured shore vertices. Flight probes follow the displayed departure
or arrival lattice through the first outside row. For remote overflights
where two grids disagree about the coast, the closer grid observation
determines the shore classification.

Source checks at the affected lattice nodes follow. The four decoded Terrarium
pixels and bilinear weights are in row-major order from the top-left pixel.
None is nodata (−32768 m). All four nodes have nine WorldCover class-80 votes
and WBM 1. Each now encodes as 3. Raw pixel values and weights are rounded
for display.

| Source X/Z (km) | Tile and pixel | Metres | Weights | Old MSL (m) |
|---|---|---|---|---:|
| Kansai −35 / 4.5 | 9/447/203 (238,109) | −67.938, −72.031, 1815, −84.098 | .347737, .121512, .393312, .137438 | 670 |
| Kansai −40 / 11 | 9/447/203 (205,110) | −1800, 1019, −15.594, −15.074 | .210563, .637481, .037729, .114226 | 268 |
| Kansai −43 / 14.5 | 9/447/203 (187,109) | −19.164, −19.469, 1378, 2861 | .241016, .227633, .273263, .258089 | 1106 |
| Changi −23 / 21 | 9/403/254 (128,54) | 13, 7, −7.156, 73 | .074816, .292196, .129036, .503951 | 39 |

The synchronous source grid is bundled for navigation before world activation.
10 km display tiles are built around the camera. The near airport mesh and
dated coast remain separate, with a 1.5 km overlap for the DEM and imagery.
The Sichuan mesh retains its own 250 m detail patch. The grid also supplies
missing corners outside original DEM rectangles. No building, road or lighting
radius follows the new terrain bounds.

Run `REGION_REPORT=1 node --test game/tests/region-terrain.test.mjs` to save
`qa/departures.ndjson` with source, leg IDs, signed 10 km tile indices and
minimum margin in metres for each planned route. The baseline digest includes
ordered horizontal points and vector headings. Advisory altitudes depend on
terrain. Coverage applies to planned tracks and corridors, not arbitrary
off-route flight or actual wind drift.

### Global flight terrain

Run `python3 ops/build-global-terrain.py` with NumPy, h5py, Pillow and pyshp.
The compiler verifies downloaded inputs in `qa/global` against
`ops/assets/global-terrain-sources-v1.json`. [Source credits](THIRD_PARTY_NOTICES.md#global-flight-terrain).
Use a new version for changed inputs or encoding.

The synchronous atlas in `game/src/terrain/data/global-v1.json` is a
3600 × 1801 grid of WGS84 sample locations. Rows increase northward from
90° S, columns eastward from 180° W in 0.1° steps, wrapping at 180° E.
The high 14 bits of each decoded little-endian uint16 hold nonnegative
whole metres (nominal MSL, no geoid correction). Low bits 0, 1 and 2 mean
land, sea and inland water. Missing value 65535 is rejected. In the base64
stream, words with bit 15 set encode runs of sea in their low 15 bits.
The DEM is smoothed, with one median level per connected lake. Narrow
straits, small islands, steep peaks and below-sea-level basins are approximate.

The manifest pins SHA-256 of the decoded atlas and each self-hosted
`assets/terrain/v1/column-row.bin` display block. Each spans 10° × 10° with
101 × 101 nodes including the shared north and east borders. Absent keys
are solid ocean. These small static files travel with the application via
`siteUrl`; no new OSS pack or external runtime service is required.
Display blocks refine mid-range terrain and add directional relief shading. Failures leave the synchronous
mesh, water mask and contact heights intact.

The view keeps a 450 km radius around the camera. The global mesh uses
50 km blocks with 500 m perimeters and 500 m, 1 km or 2.5 km interiors.
The last 15 km of the regional grid blend height and water votes at vertices.
Regional and global triangles share the boundary positions, colours and
central-difference normals. Flight probes follow the live navigation anchor.
Use `node --test --test-concurrency=1 game/tests/{global-terrain,region-terrain}.test.mjs`
to verify data, frame changes, contact, coverage and seams.

## 茹科夫斯基 · 乌拉尔航空 178

[2019 年调查资料、坐标、高程和估算范围](ops/assets/airports/zhukovsky/README.md)。
历史专用布局 `uubw/2019-v1` 采用随 Git 保存的小型 JSON 和程序化网格，
由独立清单校验，不依赖在线地图或城市资源包。运行
`node --test game/tests/ural178-scenery.test.mjs` 核对布局、回放及普通目录隔离。

## 香港启德 · 1993

历史地景入口为游戏根地址加 `?history=kai-tak-1993`。点击播放、切换机内外或拖动时间轴，可从九龙西观察至接地。固定视角包含格仔山、楼顶、机场及维港。使用项目现有客机、驾驶舱、沥青和天空素材。浏览器通过真实操纵输入在本地计算一次晴天示范进近并回放，未复刻某架飞机或事故经过。历史任务可调用 `prepareKaiTakScene`。独立清单 `game/src/history/kai-tak/manifest.json` 校验 Git 内的小型布局文件，无 OSS 包或现代香港地形依赖。修改已发布布局时应新增版本并保留旧版。

| 依据 | 取用与估算 |
| --- | --- |
| [香港民航处 1/95 调查报告](https://www.baaa-acro.com/sites/default/files/2020-10/B-165.pdf#page=33) §1.8、1.10 及附录 1、9、12、14、15，针对 1993-11-04 | 水平跑道标高 15 ft、长 3331.5 m、宽 61 m、13 端 LDA 2786 m。平行滑行道中心相距 111 m，标准堤段宽 242.3 m。末端照片可见黄黑方格和石砌护岸。按图估算铺面末端距岸约 12 m，误差约 5 m。跑道头尾混凝土约 150、91 m，其余为沥青。 |
| [香港环保署历史航拍，Sheet 4 左下 1993 年图](https://www.epd.gov.hk/eia/files/applications/en/pp_191/eia_1790/progress/action_2328/EIA/pdf/Appendices/Section%2011/Appendix%2011.3%20-%20Sediment%20Sampling%20and%20Testing%20Plan.pdf#page=58)及上表附录 9 | 以跑道宽长为尺绘制陆桥、南坪、内港、两侧海岸和旧客运大楼。航拍未涵盖的堤端采用报告。站坪、塔台、机库、消防站的平面位置约有 20–100 m 误差。按 1993 年图保留当时的维修区和货运区。 |
| [2013 年模拟航图](https://vathk.com/pdf/VHHX_ALL.pdf#page=1)辅助配准 | 经纬度按 WGS84 近似。13 内移入口取 114°11′47.21″ E、22°19′18.35″ N，31 内移入口取 114°12′53.51″ E、22°18′18.93″ N，估计约 10–50 m 误差。按 1993 年报告长度及图示 31 端内移约 152 m 校准入口间距 2634 m，真航向约 134.1°。局部米制 [x,z] 以 13 入口为原点，右为 +x，沿 13 前进为 −z，站距 s = −z。机位编号、引入线及出口取示意子集，非完整运行图。 |
| [民航处回顾第 2 页](https://www.cad.gov.hk/reports/CADLink/Issue75.pdf#page=2)、[香港工程师学会历史进近图第 77 页](https://hkie.org.hk/wp-content/uploads/hkie/file1/316a816/Talk%20on%20Back%20to%20Kai%20Tak%20by%20Ir%20James%20NG.pdf?x85968=#page=77)及 1/95 报告 | 088° 磁航向转 135°、下滑角 3.1°。白色顺序闪光、五道横排与最外横排橙色端灯，距入口 315 m 双侧 PAPI。灯位按附录 9 曲线近似，估算切点 1150 m、半径 1630 m，弯段误差量级 100–250 m。灯高、间距、闪动周期为演示值。 |
| [山顶资料](https://en.wikipedia.org/wiki/Checkerboard_Hill)、[格仔山标志位置及近年照片](https://commons.wikimedia.org/wiki/Category:Checkerboard_at_Checkerboard_Hill)、[格数参考](https://www.checkerboardhill.com/what-the-hill/) | 山顶约 98 m，标志锚点取 114.184419° E、22.335016° N，位置误差估计几十米。按西、南两面各 11 × 6 格近似，格宽约 3 m。后期参考仅辅助定位和辨形。 |

机场以外的山脊、其余港岸和九龙街区按区域轮廓估算，平面误差可达数百米。住宅楼层、窗户、水箱、天线、商号、港船均为程序化创作，港岛高楼以当时已有的中环广场、中银大厦和合和中心为轮廓参考。近景建筑、塔台和屋顶构件用同源定向包围盒检测，圆罐按外接盒处理，装饰线条不单独参与碰撞。海面固定在平均海平面。未使用航拍、地图或照片贴图，不可用于导航。
