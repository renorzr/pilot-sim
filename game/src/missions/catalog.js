import kaiTak from '../history/kai-tak/manifest.json' with {type:'json'};
import {taxiRange,TAXI_SPEED_POLICY as taxi} from './taxi-speed.js';
import {trainingOrder,trainingStages} from './menu-catalog.js';
import {flightIdentity,trainingIdentity} from './flight-identity.js';
import {geoDistance} from './route-geography.js';
import {AIRPORTS,airportOf,airportBaseId,runwayOf} from '../airports/registry.js';
// Fictional game curriculum. Speeds, heights and minima are task presets.
import {missionSupportsAircraft} from './aircraft-selection.js';
const base={aircraftModel:'a320',revision:1,mode:'landing',scenario:'short',kind:'landing',difficulty:2,category:'程序进阶',keys:'I 进近预位 · A AP1 · F / G 构型 · B / M / C 检查'};
const basic={category:'基础操纵',difficulty:1};
const entries=[
 {...basic,id:'taxi',title:'地面滑行',airportId:'daxing',mode:'takeoff',kind:'taxi',duration:'约 2–3 分钟',
  goal:'跟随引导车，在跑道外等待点停稳。',focus:'跟车、转向与制动',
  description:`在大兴跟随 FOLLOW ME，直线建议地速 ${taxiRange}，转弯前减速。超过 ${taxi.reminderKt} kt 空管提醒，连续超过 ${taxi.penaltyKt} kt 满 ${taxi.duration} 秒扣 ${taxi.points} 分，冷却 ${taxi.cooldown} 秒，最多扣 ${taxi.maximum} 分。仅撞上引导车会失败。在等待点前 12 m 内按住空格停稳 3 秒。`,
  objectives:['平稳起步','跟车控速，沿标线转弯','等待点前制动停稳 3 秒'],keys:'W / S 推力 · ← / → 转向 · 空格刹车'},
 {id:'takeoff',title:'正常起飞',...basic,mode:'takeoff',kind:'takeoff',duration:'约 1–2 分钟',goal:'建立第一次稳定爬升。',focus:'推力、后拉、收轮',description:'按 F 设置起飞襟翼，按住 W 或用推力杆推至 TOGA。125 kt 后拉至约 12° 并松键，正爬升后收轮，在 500 ft 以上保持稳定。',objectives:['沿跑道加速并抬轮','正爬升后收起落架','500 ft 以上稳定 3 秒'],keys:'按住 W 至 TOGA · ↓ 后拉 · G 收轮',targetAltitude:500},
 {...basic,id:'handling',title:'空中操纵',kind:'handling',mode:'enroute',duration:'约 3–4 分钟',
  goal:'手飞穿过六道蓝色引导门。',focus:'转弯、爬升与下降',
  description:'从海面上空平飞开始，自动推力保持 200 kt。跟随 FD 小幅侧倾，提前回平机翼。依次穿过蓝门中央，漏门或反向穿越会结束训练。',
  objectives:['左转穿过前两道门','右转并爬升至 3,600 ft','下降穿过最后两道门'],keys:'← / → 滚转 · ↓ / ↑ 俯仰'},
 {...basic,id:'energy',title:'速度与高度管理',kind:'energy',mode:'enroute',duration:'约 3 分钟',
  goal:'手动协调推力与俯仰，保持速度和高度。',focus:'空速、高度与配平',
  description:'从 180 kt、海拔 2,600 ft 开始。加推力并轻拉爬升，接近目标时收小推力、改平。两项同时达标 160 秒，出窗重新计时。严重偏差持续 15 秒会失败。',
  objectives:['空速 200 ±10 kt','海拔 3,000 ±120 ft','同时保持 160 秒'],keys:'W / S 推力 · ↓ / ↑ 俯仰'},
 {...basic,id:'basic-landing',title:'基础着陆',finalDistance:4100,duration:'约 1–2 分钟',
  goal:'从稳定五边手动拉平、接地并停稳。',focus:'拉平、接地与制动',
  description:'已对正跑道，起落架、襟翼、扰流板预位和检查单就绪。跟随下滑道，30 ft 附近轻拉，Z 收至慢车。接地后沿中线制动。复飞不会完成本关。',
  objectives:['保持稳定下滑','拉平并在跑道内接地','沿中线制动停稳'],keys:'↓ 轻拉 · Z 慢车 · V 反推 · 空格刹车'},
 {...basic,id:'goaround',revision:2,title:'中止着陆与复飞',kind:'goaround',finalDistance:8000,targetAltitude:3000,duration:'约 2–3 分钟',
  goal:'听到指令后中止着陆，重新建立稳定爬升。',focus:'TOGA、正爬升与构型清理',
  description:'从稳定进近开始。800 ft 收到指令后 10 秒内选 TOGA，跟随 FD。正爬升收轮，150 kt 后逐档收襟翼，L 选择 CL。保持爬升通过 3,000 ft。',
  objectives:['收到指令后选择 TOGA','正爬升收轮，襟翼收至 1 或以下','150–220 kt，爬升至 3,000 ft 并稳定 3 秒'],keys:'点击复飞 · G 收轮 · Shift+F 收襟翼 · L 选择 CL'},
 {id:'short-landing',title:'转入五边着陆',category:'操纵基础',difficulty:1,duration:'约 2–3 分钟',goal:'从跑道侧方建立进近，自行完成着陆准备。',focus:'对正、构型、拉平与停稳',description:'从跑道侧方、1500 ft / 195 kt 开始，初始收轮、襟翼 0。I 预位后按 FD 转向截获，逐级放襟翼、放轮，B / M 预位并 C 检查。30 ft 附近拉平、Z 怠速，接地后制动。',objectives:['转向对正、减速并完成着陆构型','轻柔拉平并在跑道接地','制动至完全停稳'],keys:'I / A · F / G · B / M / C · Z / V / 空格'},
 {id:'autopilot',title:'自动驾驶入门',kind:'autopilot',mode:'enroute',duration:'约 3–4 分钟',
  goal:'用 FCU 控制航迹与能量，平稳接回操纵。',focus:'AP1、航向、高度、速度与垂直速度',
  description:'从 3000 ft 平飞开始。接通 AP1，用面板加减键依次选择 HDG 250°、ALT 4000 ft 和 SPD 210 kt。再选 V/S −600 ft/min、ALT 3000 ft。改平后断开 AP1，保持稳定 15 秒。',
  objectives:['接通 AP1，转至 250°','爬升至 4000 ft，选择 210 kt','按垂直速度下降、改平并手动接管'],keys:'A 接通或断开 AP1 · FCU + / − · L CL · U 自动推力'},
 {id:'night-landing',title:'夜间着陆',kind:'night',airportId:'changi',timeOfDay:'night',landingConfig:3,duration:'约 3–4 分钟',
  goal:'凭灯光判断跑道位置和目视条件。',focus:'进近灯、入口灯与跑道边灯',
  description:'在夜间进近樟宜 02L。沿进近灯列找跑道，辨认绿色入口灯和两侧边灯。200 ft 未建立目视参考就复飞，保持目视时手飞拉平、制动停稳。',
  objectives:['沿进近灯对正，完成着陆检查','辨认绿色入口和两排边灯','200 ft 判断目视条件，安全着陆停稳']},
 {id:'ils-approach',title:'完整 ILS 进近',scenario:'full',duration:'约 4–6 分钟',goal:'完成仪表引导、构型和稳定检查。',focus:'ILS、构型、检查单',description:'可选标准切入、偏高偏快或较晚切入。I 预位 APPR，保持切入航向，提前减速并从下方截获下滑道。逐级完成构型、检查单和 1000 / 500 ft 稳定检查。AP1 可辅助，200 ft 以下手动着陆。',objectives:['截获 LOC / G/S 并完成构型','通过 1000 / 500 ft 稳定检查','手动接管并落地停稳']},
 {id:'circuit',title:'完整五边飞行',kind:'circuit',mode:'takeoff',landingConfig:3,duration:'约 6–8 分钟',goal:'从起飞、绕场一直飞到着陆。',focus:'五段航线、高度、构型',description:'起飞后正爬升收轮，300 ft 后 L 选择 CL。按 ND 左转至海侧五段训练航线绕场，保持 1500 ft；不要继续向陆侧山地飞行。A 可辅助。三边放襟翼，四边放轮并完成检查，五边手动落地。',objectives:['依次飞过一至五边，不跳段','管理 1500 ft 航线高度和着陆构型','返回跑道并停稳'],keys:'按住 W 起飞 · L CL · A 航线辅助 · 三边 F · 四边 G / C'},
 {id:'crosswind',title:'侧风湿跑道',kind:'crosswind',landingConfig:3,difficulty:3,category:'天气进阶',duration:'约 3–4 分钟',goal:'建立进近后保持地面航迹，修正接地方向。',focus:'侧风修正、方向舵、制动',description:'侧风和阵风伴随湿滑跑道。进近中修正风偏，拉平时用 Q / E 小幅对正机头；接地后保持中心线、及时制动。',objectives:['保持跑道延长线和目标速度','对正接地方向，保持跑道内','湿跑道制动停稳'],keys:'I / A · F / G / B / M / C · Q / E 方向舵 · Z / V / 空格'},
 {id:'low-visibility',revision:2,title:'雨雾决断',kind:'low-visibility',landingConfig:3,difficulty:3,category:'天气进阶',duration:'约 4–6 分钟',goal:'及时复飞，等待能见度改善后返场着陆。',focus:'仪表进近、最低高度、复飞',description:'从已建立的末进近开始。200 ft 未目视时立即复飞，正爬升收轮、收襟翼至 1，选 CL 爬升至 1200 ft。沿 ND 短航线返场，重新构型、检查，恢复目视后着陆停稳。',objectives:['未目视时及时复飞至 1200 ft','天气改善后按海侧航线重新进近','完成构型、目视着陆并停稳'],keys:'I / A · F / G / B / M / C · 200 ft 未目视时点击复飞 · G / Shift+F / L',targetAltitude:1200},
 {id:'ils-loss',revision:2,title:'ILS 信号丢失',optional:true,optionalFor:'ils-approach',kind:'ils-loss',landingConfig:3,difficulty:3,category:'系统异常',duration:'约 3–4 分钟',goal:'识别引导丢失，最终完成目视着陆。',focus:'信号有效性、目视或复飞',description:'进近中 LOC / G/S 信号丢失，AP 断开，FD 不再提供失效的 ILS 引导。C 确认后可目视对正落地；也可点击复飞，按 ND 海侧返场后重新目视着陆。复飞不通关，I 不会恢复信号。',objectives:['识别信号失效并接管','保持目视航迹或选择复飞','最终目视着陆并制动停稳'],keys:'I / A · F / G / B / M / C · 失效后手飞或点击复飞',targetAltitude:3000},
 {id:'rejected-takeoff',title:'中断起飞',kind:'rejected-takeoff',mode:'takeoff',difficulty:3,category:'应急处置',duration:'约 1–2 分钟',goal:'故障后及时中断起飞，在跑道内停稳。',focus:'识别故障、收推力、方向与制动',description:'F 设置起飞襟翼，按住 W 至 TOGA，保持中线。游戏会在可停稳的速度区间内随机触发轮刹效能下降。警告后立即 Z 收至怠速，持续按住空格制动，不要抬轮。',objectives:['保持中线加速，等待故障警告','警告后收至怠速并持续制动','保持方向，在跑道内完全停稳'],keys:'F 起飞襟翼 · W 加速 · Z 怠速 · 按住空格刹车 · ← / → 修正方向'},
 {id:'athr-failure',title:'自动推力失效',kind:'athr-failure',landingConfig:3,difficulty:3,category:'系统异常',duration:'约 3–4 分钟',goal:'手动管理推力和进近能量。',focus:'THR LK、人工接管、控速',description:'进近中自动推力失效。C 确认后，将推力杆移到提示的匹配位置，解除 THR LK，再用 W / S 手动保持速度并着陆。U 无法修复故障。',objectives:['识别并确认 A/THR 故障','匹配推力杆，手动控速至少 10 秒','完成构型、着陆和停稳'],keys:'I / A · F / G / B / M / C · W / S 手动推力 · Z IDLE'},
 {id:'flap-jam',title:'襟翼卡阻',kind:'flap-jam',landingConfig:4,difficulty:3,category:'系统异常',duration:'约 3–4 分钟',goal:'按实际构型重新建立进近。',focus:'实际位置、速度重设、检查',description:'从侧方、收轮和襟翼 0 开始，先建立进近。襟翼实际到达 CONF 2 后继续放出时发生卡阻。C 确认后按实际 CONF 2 和任务预设 165 kt 进近，提前放轮、完成检查后着陆；故障不会因重复按 F 消失。',objectives:['选择 F 后识别襟翼卡阻','按实际 CONF 2 / 165 kt 完成检查','稳定进近并落地停稳'],keys:'I / A · F / G 构型 · B / M 预位 · C 确认 / 检查'},
 {id:'windshear',revision:3,title:'进近风切变',kind:'windshear',landingConfig:3,difficulty:3,category:'应急处置',duration:'约 2–3 分钟',goal:'脱离风切变，恢复稳定爬升。',focus:'能量、脱离、恢复爬升',description:'建立进近，警告后选择 TOGA，跟随 FD 并保持构型。脱离后收轮、逐级收襟翼，选择 CL 继续向 3000 ft 爬升。通过 2000 ft 后稳定爬升 5 秒即完成，也可提前复飞避让。',objectives:['警告后选择 TOGA 或提前避让','脱离后收轮，襟翼收至 1 或以下','2000 ft 以上保持 150–220 kt 稳定爬升 5 秒'],keys:'I / A · F / G / B / M / C · 遇切变时点击复飞 · 脱离后 G / Shift+F / L',targetAltitude:2000},
 {id:'engine-out',revision:2,title:'单发失效返场',kind:'engine-return',mode:'takeoff',landingConfig:3,difficulty:3,category:'综合异常',duration:'约 6–9 分钟',goal:'起飞后失效，使用剩余动力返场落地。',focus:'单发爬升、五边返场、着陆',description:'约 180 ft 左发失效。C 确认并保持操纵，保持跑道方向爬升，1100 ft 以上按 ND 左转海侧返场，航线高度 1500 ft；故障持续到着陆，左发没有可用反推。方向舵辅助默认开启，A 可辅助航线飞行。',objectives:['识别失效，建立稳定单发爬升','依次完成返场航线和着陆检查','使用剩余发动机落地停稳'],keys:'按住 W 至 TOGA · C 确认 · L CL · A 可辅助 · F / G / C'},
 {id:'dual-glide',title:'双发无动力着陆',kind:'dual-glide',landingConfig:1,difficulty:3,category:'应急挑战',duration:'约 3–4 分钟',goal:'管理有限的高度与速度，滑翔至跑道。',focus:'滑翔速度、可达性、构型时机',description:'从跑道侧方、收轮和襟翼 0 开始，需手动转向对正。两台发动机失效后，C 确认、Z 收杆，按滑翔 FD 保持约 185 kt。观察 ND 预计可达距离，约 3 km 放轮、2 km 放至 CONF 1 后目标 165 kt。接近 80 ft 时提前柔和拉平。没有推力、反推或复飞机会。此关简化应急电源并保留基本操纵。',objectives:['识别双发失效并保持滑翔速度','管理可达性，按时机放轮与襟翼','无动力接地，使用制动停稳'],keys:'C 确认 · Z IDLE · 手飞跟随 FD · G / F · 空格刹车'},
];
const lessons=entries.map(l=>({...base,...l,requiresLanding:l.id!=='basic-landing'&&!['takeoff','goaround','taxi','handling','energy','autopilot','rejected-takeoff','windshear'].includes(l.kind)}));
export const OPTIONAL_CHALLENGES=lessons.filter(l=>l.optionalFor).map(l=>({...l,flight:trainingIdentity(l.optionalFor)}));
export const AIRPORT_MISSIONS=[
 {...base,id:'daxing-takeoff',revision:2,airportId:'daxing',stage:'airline',order:1,title:'大兴 · 17L 起飞',category:'真实机场练习',mode:'takeoff',kind:'takeoff',difficulty:1,targetAltitude:500,duration:'约 3–6 分钟',goal:'从真实 107 机位出发，滑行、对正并起飞。',focus:'自动离位、手动滑行与跑道许可',description:'先展示始发机场，自动推出，按 F 设置起飞襟翼。沿 Y7 / G 低速滑行，也可跳至 17L 外等待点。听到进入许可后，手动进入并对正跑道停稳；再等起飞许可，按住 W 或用推力杆推至 TOGA，125 kt 后拉抬轮，正爬升后 G 收轮。',objectives:['在跑道外等待点停稳，取得进入许可','手动进入并对正 17L，等待起飞许可','正爬升收轮，500 ft 以上稳定 3 秒'],keys:'W / S 推力 · ← / → 转向 · 空格刹车 · 按住 W 起飞 · G 收轮',requiresLanding:false},
 {...base,id:'daxing-landing',airportId:'daxing',stage:'airline',order:2,title:'大兴 · 17L 进近着陆',category:'真实机场练习',kind:'landing',scenario:'full',duration:'约 4–6 分钟',goal:'从跑道侧方建立进近，在大兴 17L 着陆停稳。',focus:'离轴截获、构型、手动着陆',description:'从 17L 北侧约 22 km、左侧 1500 m，机场以上 3000 ft / 210 kt 开始。起落架收起、襟翼 0。I 预位简化 ILS，逐级完成构型与检查；AP1 可选，200 ft 以下手动接管。复飞后按 ND 左侧返场，最终仍需落地停稳。',objectives:['截获 17L 进近，完成实际着陆构型','通过 1000 / 500 ft 稳定检查','手动接管，在 17L 接地并制动停稳'],requiresLanding:true},
 {...base,id:'xiaoshan-takeoff',airportId:'xiaoshan',stage:'airline',order:3,title:'萧山 · 07 起飞',category:'真实机场练习',mode:'takeoff',kind:'takeoff',difficulty:1,targetAltitude:500,duration:'约 3–6 分钟',goal:'从萧山真实停机位出发，滑行、对正并起飞。',focus:'真实机场、地面导航与起飞许可',description:'从真实机位开始，自动推出，按 F 设置起飞襟翼。按地面导航滑行，或跳至 07 跑道外等待点。取得进入许可后手动进入、对正并停稳，等待起飞许可。按住 W 或用推力杆推至 TOGA，125 kt 后拉，正爬升后 G 收轮。',objectives:['在跑道外停稳，取得进入许可','手动进入并对正 07，等待起飞许可','正爬升收轮，500 ft 以上稳定 3 秒'],keys:'W / S 推力 · ← / → 转向 · 空格刹车 · 按住 W 起飞 · G 收轮',requiresLanding:false},
 {...base,id:'xiaoshan-landing',airportId:'xiaoshan',stage:'airline',order:4,title:'萧山 · 07 进近着陆',category:'真实机场练习',kind:'landing',scenario:'full',duration:'约 4–6 分钟',goal:'从跑道侧方建立进近，在萧山 07 着陆停稳。',focus:'钱塘江平原、离轴截获与手动着陆',description:'从 07 西侧约 22 km、跑道左侧 1500 m，机场以上 3000 ft / 210 kt 开始。初始收轮、襟翼 0。I 预位简化 ILS，逐级完成构型和检查；AP1 可选，200 ft 以下手动着陆。复飞后继续返场，最终落地停稳。',objectives:['截获 07 进近，完成实际着陆构型','通过 1000 / 500 ft 稳定检查','手动接管，在 07 接地并制动停稳'],requiresLanding:true},
 {...base,id:'changi-takeoff',airportId:'changi',stage:'airline',order:5,title:'樟宜 · 02L 起飞',category:'真实机场练习',mode:'takeoff',kind:'takeoff',difficulty:1,targetAltitude:500,duration:'约 3–6 分钟',goal:'从樟宜真实机位出发，滑行、对正并起飞。',focus:'国际机场、地面许可与海岸离场',description:'自动推出，按 F 设置起飞襟翼。沿地面导航滑行，也可跳至 02L 跑道外等待点。听到进入许可后手动进入、对正并停稳；取得起飞许可后按住 W 或用推力杆推至 TOGA，125 kt 后拉，正爬升 G 收轮。',objectives:['在跑道外停稳，取得进入许可','手动进入并对正 02L，等待起飞许可','正爬升收轮，500 ft 以上稳定 3 秒'],keys:'W / S 推力 · ← / → 转向 · 空格刹车 · 按住 W 起飞 · G 收轮',requiresLanding:false},
 {...base,id:'changi-landing',airportId:'changi',stage:'airline',order:6,title:'樟宜 · 02L 进近着陆',category:'真实机场练习',kind:'landing',scenario:'full',duration:'约 4–6 分钟',goal:'从跑道侧方建立进近，在樟宜 02L 着陆停稳。',focus:'海岸进近、构型与手动着陆',description:'从 02L 南侧约 22 km、跑道左侧 1500 m，机场以上 3000 ft / 210 kt 开始。起落架收起、襟翼 0。I 预位进近，完成构型和检查；AP1 可选，200 ft 以下手动接管。复飞后继续返场，最终着陆停稳。',objectives:['截获 02L 进近，完成实际着陆构型','通过 1000 / 500 ft 稳定检查','手动接管，在 02L 接地并制动停稳'],requiresLanding:true},
];
// Append airports without changing existing mission IDs, revisions or order.
for(const ap of AIRPORTS.slice(3)){
 const r=ap.runway.id;
 AIRPORT_MISSIONS.push(
 {...base,id:`${ap.id}-takeoff`,airportId:ap.id,stage:'airline',order:AIRPORT_MISSIONS.length+1,title:`${ap.shortName} · ${r} 起飞`,category:'真实机场练习',mode:'takeoff',kind:'takeoff',difficulty:1,targetAltitude:500,duration:'约 3–6 分钟',goal:`从${ap.name}真实机位出发，滑行、对正并起飞。`,focus:'真实机位、地面许可与手动起飞',description:`先观看机场展示，自动推出，按 F 设置起飞襟翼。沿指示路线滑行，也可略过至 ${r} 跑道外等待点。取得进入许可后手动进入、对正并停稳；等待单独的起飞许可，按住 W 或用推力杆推至 TOGA，125 kt 后拉，正爬升 G 收轮。`,objectives:['在跑道外停稳，取得进入许可',`手动进入并对正 ${r}，等待起飞许可`,'正爬升收轮，500 ft 以上稳定 3 秒'],keys:'W / S 推力 · ← / → 转向 · 空格刹车 · 按住 W 起飞 · G 收轮',requiresLanding:false},
 {...base,id:`${ap.id}-landing`,airportId:ap.id,stage:'airline',order:AIRPORT_MISSIONS.length+2,title:`${ap.shortName} · ${r} 进近着陆`,category:'真实机场练习',kind:'landing',scenario:'full',duration:'约 4–6 分钟',goal:`从跑道侧方建立进近，在${ap.name}着陆停稳。`,focus:'离轴截获、构型、手动着陆',description:`从 ${r} 进近侧约 22 km、跑道左侧 1500 m，机场以上 3000 ft / 210 kt 开始。起落架收起、襟翼 0。I 预位简化进近，逐级完成构型与检查；AP1 可选，200 ft 以下手动接管。复飞后继续返场，最终仍需着陆停稳。`,objectives:[`截获 ${r} 进近，完成实际着陆构型`,'通过 1000 / 500 ft 稳定检查',`手动接管，在 ${r} 接地并制动停稳`],requiresLanding:true}
 );
}
const previousPairs=[['daxing','xiaoshan'],['xiaoshan','daxing'],['daxing','changi'],['xiaoshan','changi'],['changi','daxing'],['changi','xiaoshan']];
const previousKeys=new Set(previousPairs.map(p=>p.join(':')));
const existingAirports=AIRPORTS.slice(0,6);
// Preserve the first six airports' published route order and progress IDs.
const appendedPairs=AIRPORTS.slice(6).flatMap((a,i)=>AIRPORTS.slice(0,6+i).flatMap(b=>[[a.id,b.id],[b.id,a.id]]));
const orderedPairs=[...previousPairs,...existingAirports.flatMap(a=>existingAirports.filter(b=>a.id!==b.id&&!previousKeys.has(`${a.id}:${b.id}`)).map(b=>[a.id,b.id])),...appendedPairs];
export const AIRLINE_ROUTES=orderedPairs.map(([origin,destination])=>{const a=AIRPORTS.find(x=>x.id===origin),b=AIRPORTS.find(x=>x.id===destination);return[`${a.iata.toLowerCase()}-${b.iata.toLowerCase()}`,origin,destination,`${a.shortName} → ${b.shortName}`,Math.ceil((geoDistance(a.data.airport,b.data.airport)/1000/830*60+20)/5)*5];}).map(([id,origin,destination,title,minutes],i)=>({...base,id,origin,destination,airportId:origin,stage:'airline',flight:flightIdentity(origin,destination),order:i+1,title,category:'城市间航班',mode:'takeoff',scenario:'full',kind:'airline',landingConfig:4,difficulty:2,estimatedMinutes:minutes,duration:minutes<60?`全程约 ${minutes} 分钟`:`全程约 ${Math.floor(minutes/60)} 小时 ${minutes%60} 分钟`,goal:'从始发机位出发，在目的机场着陆并停靠机位。',focus:'离场转向、按来向到港、进近与到港滑行',description:'从真实停机位开始，离港滑行可跳过。取得许可后手动进入、对正并起飞。正爬升 G 收轮，500 ft 后 L 选择 CL；按 ND / FD 执行本机场初始离场，遵守海拔高度、转弯条件和限速，爬升中也可能需要转弯。完成初始离场后默认连续飞往目的机场。同城短航线沿用低空转场许可，长航线继续爬升、航路飞行并下降；稳定飞行后可主动跳过剩余航程。按导航衔接目的机场进近；提示后 I 预位，完成构型、检查与手动着陆。低速脱离跑道后滑行至机位，也可跳过剩余滑行。AP1 可选。',objectives:['完成地面许可与起飞，按程序完成初始离场','按始发来向到港，通过两个稳定进近检查点','实际着陆、脱离跑道并停靠机位，剩余滑行可跳过'],keys:'W / S · ← / → · 空格 · 按住 W 起飞 · G 收轮 · L CL · A 可选 · I / F / G / B / M / C 进近',requiresLanding:true,targetAltitude:3000}));
// Historical scenarios have their own completion store and control/physics
// lifecycle; none of the normal training objectives are reused for ditching.
export const HISTORICAL_MISSIONS=[{...base,eventDate:'2009-01-15',id:'history-us1549',revision:4,stage:'history',airportId:'us1549',order:1,title:'全美航空 1549 · 哈德逊河迫降',category:'历史重现',kind:'historical',mode:'historical',scenario:'historical',landingConfig:2,difficulty:3,duration:'约 5～8 分钟',goal:'在双发失去推力后完成机组决策、手动迫降与可撤离漂浮。',focus:'机组协作、无动力能量与水上迫降',description:'基于调查报告改编的简化模拟。鸟击后副驾驶操纵，你选择处置与着陆策略；确认水上迫降后接管。收轮，按能量选择 CONF 2，保持机翼平稳并轻柔入水。提前接管和末进近为练习，不计正式成绩。',objectives:['评估机场候选并明确迫降决策','手动管理空速、航迹与入水构型','完成水上减速，保持可撤离的漂浮条件'],keys:'决策按钮 · ↓ / ↑ 俯仰 · ← / → 滚转 · F 襟翼 · G 起落架',requiresLanding:false}];
HISTORICAL_MISSIONS.push({...base,eventDate:'2010-11-04',id:'history-qf32',revision:1,aircraftModel:'a380',stage:'history',airportId:'changi',order:2,title:'澳航32 · 受损巨无霸返场',category:'历史重现',kind:'qf32',mode:'enroute',scenario:'qf32',massTonnes:450,landingConfig:3,difficulty:3,duration:'约 15–20 分钟',goal:'评估受损A380的剩余能力，返场停稳并安全组织下机。',focus:'多系统损伤、着陆性能与地面安全',description:'基于澳航32调查资料改编。离场后遭遇二号发动机严重故障，在机组协作下确认剩余能力、检查操纵、计算着陆性能，返回樟宜20C跑道。停稳后仍需检查发动机、燃油和下机路线。历史损伤与随机挑战分开记录；随机挑战为历史事件改编。',objectives:['稳定飞行，评估损伤并完成操纵检查','按实际构型返场，手动接地并在跑道内停稳','核对地面危险，组织安全受控下机'],keys:'处置按钮 · A 自动驾驶 · W / S 推力 · F 襟翼 · 备用放轮 · V 反推 · 空格制动',requiresLanding:true});
HISTORICAL_MISSIONS.push({...base,eventDate:'2018-05-14',id:'history-sichuan8633',revision:8,aircraftModel:'a319',stage:'history',airportId:'shuangliu',order:3,title:'川航8633 · 高原失压备降',category:'历史重现',kind:'sichuan',mode:'enroute',scenario:'sichuan',massTonnes:64.5,landingConfig:3,difficulty:3,duration:'核心操作约15分钟 · 可连续飞行',goal:'权衡供氧与下降时机，脱离山区，在双流02R手动备降并组织救护。',focus:'风挡脱落、失压、地形与手动飞行',description:'基于2018年川航8633调查报告改编。风挡脱落后，选择专心操纵并寻找安全下降通道，或冒险完成面罩佩戴。缺氧通过视野变化表现，寒冷独立影响操作；失能后可能在险情中苏醒。备降成都双流02R。',objectives:['保持飞机，权衡面罩与下降并组织机组协作','沿安全航路离开高地，逐步下降','手动着陆停稳，机组自动组织地面救援'],keys:'O 面罩 · 处置按钮 · W / S 推力 · F / G 构型 · 空格制动',requiresLanding:true});
// Retain these presets for flight records, replay and simulation fixtures only.
export const AIRCRAFT_MISSIONS=[
 {...base,id:'a380-takeoff',aircraftModel:'a380',stage:'training',title:'A380 · 四发起飞',category:'A380 机型体验',mode:'takeoff',kind:'takeoff',massTonnes:450,targetAltitude:500,difficulty:1,duration:'约 2 分钟',requiresLanding:false,goal:'驾驶双层四发客机完成起飞与稳定爬升。',focus:'大质量、柔和抬轮与收轮',description:'450 t 起飞练习。按住 W 或用推力杆推至 TOGA，150 kt 后柔和后拉至约 10° 并松杆。A380 的发动机和姿态响应较慢，提前规划；正爬升 G 收轮，在 500 ft 以上稳定。使用简化驾驶舱，四台发动机独立显示。',objectives:['四台发动机建立起飞推力，150 kt 后抬轮','正爬升后收起五组起落架','500 ft 以上保持空速、航向与稳定爬升'],keys:'按住 W 至 TOGA · ↓ 柔和后拉 · G 收轮'},
 {...base,id:'a380-landing',aircraftModel:'a380',stage:'training',title:'A380 · 进近着陆',category:'A380 机型体验',kind:'landing',scenario:'full',massTonnes:380,landingConfig:4,difficulty:2,duration:'约 4–6 分钟',requiresLanding:true,arrivalProfile:{x:-900,z:24000,altitude:3000,speed:220,heading:12},goal:'提前减速、配置双层客机，并手动着陆停稳。',focus:'能量管理、四发仪表与内侧反推',description:'380 t 进近练习。从跑道侧方 3000 ft / 220 kt 开始，收轮、襟翼 0。I 预位，A 可辅助截获；提前减速、逐级放襟翼和起落架，B / M 预位并 C 检查。FULL 目标 150 kt；200 ft 以下手飞，30 ft 附近轻柔拉平并 Z 怠速。接地后 V 使用 2、3 号发动机反推，配合刹车停稳。',objectives:['完成构型与检查，通过 1000 / 500 ft 稳定门','手动拉平并在跑道接地','使用内侧两台发动机反推及刹车停稳'],keys:'I / A · F / G · B / M / C · Z / V / 空格'},
 {...base,id:'a380-engine-out',aircraftModel:'a380',stage:'training',title:'A380 · 一发失效',category:'A380 机型体验',mode:'takeoff',kind:'engine-out',massTonnes:430,difficulty:3,targetAltitude:1000,duration:'约 2–3 分钟',requiresLanding:false,goal:'一台发动机失效后，使用其余三台保持稳定爬升。',focus:'外侧发动机失效、不对称推力与方向',description:'430 t 起飞练习。150 kt 后柔和抬轮，正爬升收轮。180 ft 后 1 号外侧发动机失效；C 确认，保持 TOGA，并适当减小爬升姿态以保留空速。其余三台发动机继续工作；跟随 FD，在 1000 ft 以上保持 155–250 kt、航向与稳定爬升 5 秒。',objectives:['识别并确认 1 号发动机失效','使用其余三台发动机保持空速与方向','收轮，在 1000 ft 以上稳定爬升 5 秒'],keys:'按住 W 起飞 · ↓ / ↑ 俯仰 · G 收轮 · C 确认 · Q / E 方向舵'},
];
const byId=new Map(lessons.map(l=>[l.id,l]));
export const TRAINING_MISSIONS=trainingOrder.map((id,i)=>({
 ...byId.get(id),flight:trainingIdentity(id),order:i+1,category:trainingStages.find(([,ids])=>ids.includes(id))[0]
}));
export const LEVELS=TRAINING_MISSIONS;
const retired=[byId.get('short-landing'),...AIRCRAFT_MISSIONS];
HISTORICAL_MISSIONS.push({...base,eventDate:'2009-06-01',id:'history-af447',revision:2,aircraftModel:'a330-203',stage:'history',airportId:'af447',order:4,title:'法航447 · 识别失速并挽救航班',category:'历史改编',kind:'af447',mode:'enroute',scenario:'af447',massTonnes:205,difficulty:3,duration:'约 2–5 分钟',goal:'识别空速异常与失速，降低迎角并持续恢复可控飞行。',focus:'高空手飞、失速识别与能量管理',description:'基于BEA调查资料的改变结局模拟。引导从夜间高空空速异常、自动系统断开开始；挑战从已明显恶化的失速状态开始。实际航班坠海，228人遇难。两个起点为可玩性校准，不是事故精确状态。',objectives:['识别空速异常、自动驾驶断开与飞控降级','降低迎角，允许损失高度并管理推力','持续20秒保持安全空速、姿态与稳定飞行'],keys:'↑ 前推降低机头 · ↓ 后拉抬头 · ← / → 坡度 · W / S 人工推力',requiresLanding:false});
HISTORICAL_MISSIONS.push({...base,eventDate:'2010-04-13',id:'history-cx780',revision:2,aircraftModel:'a330-342',stage:'history',airportId:'hongkong-2010-v1',recordedAirport:true,order:5,title:'国泰780 · 推力失控下的高速迫降',category:'历史改编',kind:'cx780',mode:'landing',scenario:'cx780',massTonnes:173.6,landingConfig:2,difficulty:3,duration:'约 4 分钟',goal:'手飞切入香港历史 07L，在跑道铺面内停稳。',focus:'不对称推力、侧风手飞与高速制动',description:'2010 年 4 月 13 日 · A330-342 / B-HLL。燃油污染阻碍两台发动机的燃油计量。从跑道海侧开始，在推力受限时手飞转入并管理能量。',objectives:['手飞转入 07L，接地前去蟹','在 07L 接地并在铺面内停稳','控制高速滚跑的轮刹热负荷'],keys:'Q / E 方向舵 · J / N 发动机主开关 · X 空中减速板 · Y 驻车',requiresLanding:true});
import {layout as michoud} from '../history/taca110/layout.js';
HISTORICAL_MISSIONS.push({...base,eventDate:'1988-05-24',id:michoud.levelId,aircraftModel:'737-300',stage:'history',
 airportId:michoud.airportId,order:6,title:'TACA 110 · 雷暴失推与草堤迫降',category:'历史重现',
 kind:'off-field',offField:michoud,scenario:'taca110',massTonnes:51,difficulty:3,duration:'约 2 分钟',
 goal:'穿出雷暴，在新奥尔良米舒德草堤无动力着陆。',focus:'滑翔、选场与方向控制',
 description:'1988.05.24 · N75356 · 737-300',
 objectives:['暴雨冰雹中保持控制','双发重启未果，出云选场','在草堤顶面接地并滑停'],
 keys:'↑ ↓ PITCH · ← → ROLL · Q/E YAW · G GEAR · F FLAPS · SPACE BRAKE'});
HISTORICAL_MISSIONS.push({...base,eventDate:'2019-08-15',id:"history-ural178",revision:1,aircraftModel:"a321-211",stage:"history",airportId:"ural178-2019-v4",recordedAirport:true,order:7,title:"乌拉尔航空 178 · 玉米田迫降",category:"历史重现",kind:"off-field",mode:"takeoff",scenario:"ural178",massTonnes:82.167,difficulty:3,duration:"约 3 分钟",goal:"从茹科夫斯基 12 跑道起飞，双发鸟击后保护机上乘员。",focus:"残余推力、机腹滑停与撤离",description:"2019-08-15 · A321-211 / VQ-BOZ。起飞后遭遇鸟击，左发接近慢车，右发推力不稳。机上共有 233 人。",objectives:["遵守塔台许可","控制接地姿态与下沉率","停稳关车，组织撤离"],keys:"W / S 推力 · 方向键操纵 · 空格刹车",requiresLanding:false});
HISTORICAL_MISSIONS.push({
 ...base,id:'history-ci605',eventDate:'1993-11-04',stage:'history',airportId:'training',order:8,category:'历史改编',
 aircraftModel:'b747-400',fixedAppearance:{model:'b747-400',definitionVersion:1,assetVersion:1,
  variant:'winglets',uvLayout:'b747-400-uv1',livery:'china-airlines-b165-1993',liveryVersion:1},
 title:'华航 605 · B-165 湿跑道着陆',focus:'四发推力响应、接地与减速',
 goal:'驾驶 B-165 稳定进近，在湿跑道上着陆并停稳。',
 description:'根据华航 605 着陆滑跑改编，使用沿海训练跑道和简化仪表。襟翼 30，目标 152 kt，扰流板与 MED 已预位。约 30 ft 拉平收油，主轮接地后反推，70 kt 收反推。可用脚刹接管，低速滑行后停稳。',
 objectives:['保持下滑道与 152 kt','收至慢车并手动拉平','反推和刹车减速，沿中线滑行停稳'],
 keys:'↓ 拉平 · Z 慢车 · V 反推 · 空格 刹车 · W / S 推力 · ← / → 转向',
 finalDistance:3350,massTonnes:265,landingConfig:4,duration:'约 1–2 分钟',
 requiresLanding:true,weather:{runwayFriction:.29,rain:.58,overcast:.72,visibility:9500},
});
HISTORICAL_MISSIONS.push({
 ...base,id:kaiTak.levelId,eventDate:'1993-11-04',stage:'history',airportId:kaiTak.id,
 recordedAirport:true,ci605Story:true,revision:2,order:9,category:'历史改编',scenario:'kai-tak',difficulty:3,
 aircraftModel:'b747-400',fixedAppearance:HISTORICAL_MISSIONS.find(l=>l.id==='history-ci605').fixedAppearance,
 title:'风雨启德 · 华航605',focus:'偏置 IGS、目视右转与风切变',
 goal:'飞越维港，手飞落地或复飞。控制湿跑道滑跑，随副驾驶滑入 21 号机位。',
 description:'1993 年 11 月 4 日，华航 605 在启德 13 跑道着陆后冲入海中，296 人全部获救。复飞、备降受限、燃油调度和安全入位均为虚构。棋盘山前接管，必要时推至 TOGA，正爬升后接通 CMD 和 A/T。接地后检查四杆、反推与刹车。',
 objectives:['截获 088° IGS 和 3.1° 下滑道','观察维港雨幕和雷达，准备复飞','沿弧形灯手飞右转约 47°，对正 13，制动停稳后滑入机位'],
 keys:'方向键 手飞 · R 雨刷 · W 加推力至 TOGA · A / U 自动驾驶与自动油门 · Z 慢车 · 空格 刹车',
 massTonnes:265,landingConfig:4,duration:'约 7–15 分钟',requiresLanding:true,
 weather:{runwayFriction:.29,cloudBase:650}
});
export const ALL_MISSIONS=[...TRAINING_MISSIONS,...OPTIONAL_CHALLENGES,...AIRPORT_MISSIONS,...AIRLINE_ROUTES,...HISTORICAL_MISSIONS];
export const playableLevel=id=>ALL_MISSIONS.find(l=>l.id===id)??null;
export const getLevel=id=>playableLevel(id)??retired.find(l=>l.id===id)??null;
export const nextLevel=(id,model,options={})=>{const list=AIRLINE_ROUTES.some(l=>l.id===id)?AIRLINE_ROUTES:AIRPORT_MISSIONS.some(l=>l.id===id)?AIRPORT_MISSIONS:TRAINING_MISSIONS,i=list.findIndex(l=>l.id===id);return i<0?null:list.slice(i+1).find(l=>(!model||missionSupportsAircraft(l,model,options)))||null;};
export const starsFor=score=>score>=90?3:score>=75?2:1;

// Display the actual selected runway while retaining stable mission/progress IDs.
export function flightLevel(state){
 const level=getLevel(state?.levelId);if(!level||!airportOf(state).baseAirportId)return level;
 const original=airportOf(airportBaseId(state)).runway.id,actual=runwayOf(state).id,replace=text=>text.replaceAll(original,actual);
 return{...level,title:replace(level.title),goal:replace(level.goal),objectives:level.objectives.map(replace)};
}
