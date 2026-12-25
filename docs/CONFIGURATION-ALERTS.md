# 起降构型告警

游戏按固定机型版本选择规则。下表用于复现模拟行为，不能用作飞行操作依据。所有关卡在 `advanceFlight` 末尾更新同一组告警，包括自带动力学的历史关卡。判定只读飞行和系统状态，不改推力、构型、评分或故障。

| 机型定义 | 起飞档（面板标记） | 起飞前缘检查 | 起落架主警告或喇叭 | 低襟翼速度上限 |
| --- | --- | --- | --- | --- |
| A319 v1 | 1+F、2、3 | 18°、22°、22° | A320 系列 | 160 kt |
| A320 v1 | 1+F、2、3 | 18°、22°、22° | A320 系列 | 160 kt |
| A321-211 v1 | 1+F、2、3 | 18°、22°、22° | A320 系列 | 160 kt |
| A330-203 v1 | 1+F、2、3 | 16°、20°、23° | A330 | 159 kt |
| A330-342 v1 | 1+F、2、3 | 16°、20°、23° | A330 | 159 kt |
| A380 v1 | 1+F、2、3 | 20°、20°、23° | A380 | 160 kt |
| 737-300 v1 | 5、15（索引 1、2） | 联动行程，只能区分收回、过渡和伸出 | Classic | 159 kt |
| 737-300 v2 | 1、5、15（索引 1、3、5） | 前缘襟翼伸出，缝翼半程、半程、全程 | Classic | 159 kt |

## 输入与简化

- 地面正推时任一实际杆位 `engine.lever ?? throttle` 达到 85% 触发，覆盖手推、空客 FLX 和 TOGA。85% 是游戏 CL 容差上方的门槛。737 复用推杆刻度，没有独立的 FLEX 计算。反推、收杆、离地或相应故障解除时退出。接地复飞仍在地面时按起飞推力检查，空中复飞和爬升退出进近判定。
- `flaps` 是手柄，`flapPosition` 是后缘行程。手柄在起飞档时实际行程必须与选档一致，空客 1 还须有后缘襟翼。前缘按机型 `slatAngle` 或 737 实际行程曲线检查。旧空客记录缺少独立缝翼时按耦合行程解释。两种卡阻源沿用 `flapsJammed`。物理档位沿用[项目 737 AFM 配置](737-300.md#flaps-and-leading-edge-devices)，与[部分机队的 5–15 告警范围](https://boredaviator.com/wp-content/uploads/2025/03/B737-300-FCOM-.pdf#page=1469)有差别。
- 实际扰流板 `spoilersDeployed` 以及可用时的 `cx780.speedBrakePosition` 表示伸出。独立减速板行程只在 CX780 可用。停留刹车只读 CX780、QF32、川航系统提供的 `parkBrake`。没有相应信号时该项不适用。八套定义均未模拟纵向安定面配平。预位、轮刹、方向舵配平和气动平衡迎角均不代替上述输入。参照 [Airbus 起飞监控](https://safetyfirst.airbus.com/takeoff-surveillance-monitoring-functions/)。
- 采用地形或水面相对高度 `terrainRadioAltitude`、实际 IAS 和三绿灯相同的 `gearPosition > .98` 门槛。未到位时按 `gear` 区分未放下和已选放下但未锁定。用同一位置代表全部支柱，未模拟各支柱独立锁信号。空客使用自动推力指令或手动杆位，失效发动机按无功率处理。
- 空客主警告在 750 ft 以下检查。[A319/A320 手册](https://data.ntsb.gov/Docket/Document/docBLOB?FileExtension=.PDF&FileName=Operations+2+-+United+Flight+Manual+Landing+Gear+Sys+Desc-Master.PDF&ID=40343266#page=7)的低功率或 3/FULL 逻辑用于整个 A320 系列，低功率归一化为不超过 65%。[A330 手册](https://cockpitseeker.com/wp-content/uploads/goodies/ac/A330/330FCOM1.pdf#page=720)采用 2/3 且两发均低于起飞推力，或 FULL，另按双发进近慢车（不超过 10%）检查。[A380 系统资料](https://preflightbase.com/en/a380/system-notes.html)采用 3/FULL 且至少三发低于起飞推力。无线电高度失效时保留对应选档和动力条件，取消低功率单独触发及 GPWS 高度判断。
- [737-300 喇叭](https://boredaviator.com/wp-content/uploads/2025/03/B737-300-FCOM-.pdf#page=1470)与 GPWS 独立。放襟翼后至 15 之前检查任一杆接近慢车，15 档还检查双杆减推，超过 15 不限推力。把 10° 和 30° 近似映射到 80° 行程的 12.5% 和 37.5%。起飞间歇、着陆持续音和空客重复主警告均为合成模拟声。
- 简化 [Mode 4A/4B](https://cockpitseeker.com/wp-content/uploads/goodies/ac/A330/330FCOM1.pdf#page=810) 和 [737 GPWS](https://boredaviator.com/wp-content/uploads/2025/03/B737-300-FCOM-.pdf#page=1476)。30 ft 起、500 ft 以下且小于 190 kt，起落架未锁定报 TOO LOW GEAR。已锁定、245 ft 以下且低于表列速度，实际襟翼不足报 TOO LOW FLAPS。空客要求至少实际 CONF 3 及相应前缘角度。737 通常要求 30，游戏中预选的认可减襟翼着陆档代替独立抑制开关。高速地形和失速仍由原系统负责。A380 使用 A320 系列低速 Mode 4 近似，未逐套复现设备软件版本。

## 发声与确认

C 和现有告警按钮对已开始播放的当前构型原因抑制重复声音。只要构型告警仍存在，本次确认就不再传给故障或检查单。未发声、重新出现及新增的原因独立发声。视觉原因持续到解除。回放沿用告警修订记录。普通告警、构型音和 GPWS 分开播放，保留原有安全喊话压低音量逻辑。

两条独立英语 GPWS 录音沿用 `ops/generate-radio.py` 的 en-US-GuyNeural、+6% 语速，清理首尾静音并归一化至 −16 LUFS。文件位于 `public/assets/gpws/`，单声道 24 kHz，解码时长分别为 1.20 s（gear）和 1.35 s（flaps）。资源 URL 以内容哈希区分版本。定向测试见 `game/tests/configuration-alerts.test.mjs`。
