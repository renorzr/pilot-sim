import {crossingRestrictionDetail} from '../src/missions/airline-navigation.js';
import test from 'node:test';import assert from 'node:assert/strict';import {readFile,stat} from 'node:fs/promises';import {join} from 'node:path';
import {ALL_MISSIONS,TRAINING_MISSIONS,AIRPORT_MISSIONS,AIRLINE_ROUTES,HISTORICAL_MISSIONS} from '../src/missions/catalog.js';
import {aircraftRegistry} from '../src/aircraft/registry.js';
import {aircraftLiveries,aircraftResources} from '../src/aircraft/catalog.js';
import inventory from './fixtures/i18n-inventory.json' with {type:'json'};
import {t,radioLineText,localizeProps,setLanguage,getLanguage} from '../src/i18n/index.js';
import {createRadio,queueRadio,updateRadio,setRadioLanguage,clipUrl} from '../src/comms/radio.js';
import englishClean from '../src/comms/english-pilot-clean.json' with {type:'json'};
import script from '../src/comms/script.json' with {type:'json'};import english from '../src/comms/script.en.json' with {type:'json'};import durations from '../src/comms/durations.en.json' with {type:'json'};
test('all existing interface and model messages have English catalog coverage',async()=>{

 for(const text of [...inventory.strings,...inventory.templates]){checkEnglish(t(text,'en'),text);assert.equal(t(text,'zh'),text);}
 assert.equal(t('THR LK · W / S 将推力杆匹配至约 24%','en'),'THR LK · W / S match levers to about 24%');
 assert.equal(t('进入三边 · 下风边 · 按航线指引飞行','en'),'Entering Downwind · Follow route guidance');
 assert.equal(t('02 · 大兴 · 17L 进近着陆','en'),'02 · Daxing · Runway 17L Approach');
 assert.equal(t('01 · 大兴 · 17L 起飞','en'),'01 · Daxing · Runway 17L Takeoff');
});
test('JSX boundary localizes text and accessible names without changing handlers or control data',()=>{
 setLanguage('en');const click=()=>{},props={children:['起落架',12],title:'操作说明',onClick:click,'data-level-id':'起飞',style:{color:'red'}};const out=localizeProps(props);
 assert.deepEqual(out.children,['Gear',12]);assert.equal(out.title,'Help');assert.equal(out.onClick,click);assert.equal(out['data-level-id'],'起飞');assert.equal(props.title,'操作说明');setLanguage('zh');assert.equal(getLanguage(),'zh');
});
test('turn transition fragments translate after trimming and inside joined navigation status',()=>{
 assert.equal(t(' · 转弯过渡 ','en'),' · Turn transition ');
 assert.equal(t('NAV · 航迹已建立 · 转弯过渡','en'),'NAV · Track established · Turn transition');
 assert.equal(t(' · 转弯过渡 ','zh'),' · 转弯过渡 ');
});
test('English dialogue covers every event and keeps role/count and initial signal groups',async()=>{
 assert.deepEqual(Object.keys(english),Object.keys(script));const root=process.env.PILOT_SIM_RADIO_ASSETS||new URL('../../public/assets/radio/',import.meta.url).pathname;
 for(const [key,lines]of Object.entries(script))for(let i=0;i<lines.length;i++){
  assert.equal(english[key][i][0],lines[i][0]);assert(!/\p{Script=Han}/u.test(english[key][i][1]));assert.equal(t(lines[i][1],'en'),english[key][i][1]);assert(durations[`${key}-${i}`]>0);assert((await stat(join(root,'en',`${key}-${i}.mp3`))).size>1000);
  if(lines[i][1].startsWith('MAYDAY'))assert(english[key][i][1].startsWith('MAYDAY, MAYDAY, MAYDAY.'));if(lines[i][1].startsWith('PAN PAN'))assert(english[key][i][1].startsWith('PAN PAN, PAN PAN, PAN PAN.'));
 }
});
test('switching an active line preserves flight and emergency state and allows the full localized clip',()=>{
 const s={time:0,x:123,y:500,velocity:{x:1,y:2,z:3},radio:createRadio()};queueRadio(s,'dual',true);s.time=3;updateRadio(s);const active=s.radio.active,pending=structuredClone(s.radio.pending),emergency=structuredClone(s.radio.emergency);s.time=4;setRadioLanguage(s,'en');
 assert.equal(s.radio.active.id,active.id);assert(Math.abs(s.radio.active.until-(4+(englishClean.clips[active.clip]?.duration??durations[active.clip])+.2))<1e-8);assert.equal(s.x,123);assert.deepEqual(s.velocity,{x:1,y:2,z:3});assert.deepEqual(s.radio.pending,pending);assert.deepEqual(s.radio.emergency,emergency);assert(s.radio.fired.dual);assert.equal(s.radio.language,'en');
 assert(clipUrl('dual-0','en').startsWith('/assets/radio/en/dual-0.mp3'));assert.equal(clipUrl('call-h50','en'),clipUrl('call-h50','zh'));
});

test('runway subtitles retain the controller instruction and pilot readback matching their actual recordings',async()=>{const{radioLineText}=await import('../src/i18n/index.js'),{radioPhrasePlan}=await import('../src/comms/phrases.js');for(const runway of['16l','36r','06l'])for(const i of[0,1]){const clip=`rwy-${runway}-taxi-${i}`,zh=radioPhrasePlan(clip,'zh','h'),en=radioPhrasePlan(clip,'en');assert.equal(radioLineText({clip,text:zh.text},'zh'),zh.text);assert.equal(radioLineText({clip,text:zh.text},'en'),en.text);}assert.equal(radioLineText({text:'Autopilot on'},'en'),'Autopilot on');});

function checkEnglish(text,field){
 assert.doesNotMatch(text,/\p{Script=Han}|yunji|\blessons?\b/iu,field);
 // Keep aviation meanings of level, including roll guidance.
 const ui=text.replace(/\b(?:(?:flight|sea|wings|and|to) level|level (?:and stable|the aircraft))\b/gi,'');
 assert.doesNotMatch(ui,/\blevels?\b/i,field);
}

test('game, cockpit and airline names are independent of saved paint identities',()=>{
 assert.equal(t('云际','en'),'Cloudline');
 assert.equal(t('越过云际。BEYOND THE CLOUDS.','en'),'BEYOND THE CLOUDS.');
 assert.equal(t('云际 / FLIGHT EXPERIENCE','en'),'Cloudline / FLIGHT EXPERIENCE');
 assert.equal(t('云际航空 CLOUDLINE AIR','zh'),'云际航空 CLOUDLINE AIR');
 assert.equal(t('云际航空 CLOUDLINE AIR','en'),'CLOUDLINE AIR');
 for(const d of aircraftRegistry.list()){
  const heading=t(d.cockpit.title,'en');
  checkEnglish(heading,d.id);
  if(d.id==='b747-400')assert.equal(heading,'B-165 / BOEING 747-400');
  else if(d.id==='737-300')assert.equal(heading,'737-300 / N75356');
  else assert.ok(heading.startsWith(d.id==='a330-203'?'AIR FRANCE':'Cloudline'),d.id);
  for(const paint of aircraftLiveries(d.defaultAppearance)){
   checkEnglish(t(paint.name,'en'),paint.id);
   if(!paint.id.startsWith('yunji'))continue;
   const revisions=['yunji-a321-211','yunji-737-300','yunji-b747-400'].includes(paint.id)?[paint.version]:[1,2];
   for(const liveryVersion of revisions){
    const r=aircraftResources({...d.defaultAppearance,livery:paint.id,liveryVersion});
    assert.ok(r.paint.path.includes('/'+paint.id+'/v'+liveryVersion+'/'),r.paint.path);
   }
  }
 }
});

test('mission inventory covers every entry, briefing, objective and next action',()=>{
 const groups={training:TRAINING_MISSIONS,practice:AIRPORT_MISSIONS,routes:AIRLINE_ROUTES,history:HISTORICAL_MISSIONS};
 for(const [name,list] of Object.entries(groups))assert.deepEqual(list.map(m=>m.id),inventory.missions[name]);
 for(const m of ALL_MISSIONS){
  for(const [field,value] of Object.entries(m)){
   for(const text of [value].flat())if(typeof text==='string')checkEnglish(t(text,'en'),m.id+'.'+field);
  }
  if(m.optionalFor)continue;
  const prefix=String(m.order).padStart(2,'0')+' · ';
  assert.equal(t(prefix+m.title,'en'),prefix+t(m.title,'en'));
  assert.equal(t('下一关 · '+m.title,'en'),'Next Mission · '+t(m.title,'en'));
 }
 assert.equal(t('重飞本关','en'),'Restart Mission');
 assert.equal(t('关卡 03 已完成','en'),'Mission 03 completed');
 assert.match(t('本游戏采用真航向、海拔高度及简化飞行程序。','en'),/sea level/);
 assert.match(t('云际三二零，请求爬升至巡航高度三万三千英尺。','en'),/flight level/);
});

test('English catalogs, runtime prompts and accessible fields survive language changes',async()=>{
 for(const path of ['i18n/en',...['af447','sichuan','qf32','cx780'].map(id=>'history/'+id+'/text')]){
  const catalog=JSON.parse(await readFile(new URL('../src/'+path+'.json',import.meta.url),'utf8'));
  for(const [key,text] of Object.entries(catalog))checkEnglish(text,path+' '+key.slice(0,60));
 }
 try{
  for(const locale of ['en','zh','en','zh']){
   setLanguage(locale);
   for(const [screen,strings] of Object.entries(inventory.screens))for(const text of strings){
    const props=localizeProps({children:text,title:text,alt:text,'aria-label':text,'aria-valuetext':text,placeholder:text});
    for(const [key,value] of Object.entries(props)){
     if(locale==='en')checkEnglish(value,screen+'.'+key+' '+text);
     else assert.equal(value,text);
    }
   }
  }
 }finally{setLanguage('zh');}
});

test('historical radio and replay lines use the selected language',async()=>{
 for(const id of ['af447','sichuan','qf32','cx780']){
  const script=JSON.parse(await readFile(new URL('../src/history/'+id+'/radio-script.json',import.meta.url),'utf8'));
  for(const [key,{zh,en}] of Object.entries(script)){
   const line={clip:id+'-'+key,text:zh};
   checkEnglish(radioLineText(line,'en'),line.clip);
   assert.equal(radioLineText(line,'en'),en,line.clip);
   assert.equal(radioLineText(line,'zh'),zh);
  }
 }
});

test('airport, route, historical opening and emergency captions contain no untranslated lines',async()=>{
 const {RADIO_PACKS}=await import('../src/comms/radio-packs.js');
 const json=async name=>JSON.parse(await readFile(new URL('../src/'+name+'.json',import.meta.url),'utf8'));
 const runway=await json('comms/runway-catalogue'),hk=await json('comms/hongkong-radio');
 const packs={...RADIO_PACKS,us1549:await json('history/radio-script'),hongkong:hk.preparation};
 for(const [id,pack] of Object.entries({...runway.scripts,...hk.scripts}))packs['rwy-'+id.toLowerCase()]=pack;
 const opening=await json('history/opening-script');
 packs['us1549'].zh.opening=opening.zh;
 for(const [prefix,pack] of Object.entries(packs)){
  for(const [event,lines] of Object.entries(pack.zh)){
   for(const [i,[,text]] of lines.entries()){
    const clip=prefix+'-'+event+'-'+i,line={clip,text};
    checkEnglish(radioLineText(line,'en'),clip);
    assert.equal(radioLineText(line,'zh'),text,clip);
   }
  }
 }
 for(const path of ['failure/script','history/rescue-script']){
  for(const [key,line] of Object.entries(await json(path)))checkEnglish(t(line.zh,'en'),path+' '+key);
 }
});

test('gameplay source literals and JSX text are covered even outside the original inventory',async()=>{
 const {parse}=await import('@babel/parser');
 const {readdir}=await import('node:fs/promises');
 const root=new URL('../src/',import.meta.url);
 const han=/\p{Script=Han}/u;
 // The review tools are standalone authoring pages. Browser metadata has its
 // own locale branches and is checked by the browser at startup and on reload.
 for(const file of await readdir(root,{recursive:true})){
  if(!/\.jsx?$/.test(file)||file==='i18n/index.js'||file.endsWith('review.js'))continue;
  const source=await readFile(new URL(file,root),'utf8');
  if(!han.test(source)&&!file.endsWith('.jsx'))continue;
  function visit(node){
   if(!node||typeof node!=='object')return;
   if(node.type==='StringLiteral'||node.type==='JSXText'){
    const text=node.value.trim();
    if(han.test(text)||node.type==='JSXText')checkEnglish(t(text,'en'),file+':'+node.loc.start.line+' '+text.slice(0,60));
   }
   for(const [key,child] of Object.entries(node))if(key!=='loc')visit(child);
  }
  visit(parse(source,{sourceType:'module',plugins:['jsx']}).program);
 }
});

test('TACA levee terms and U6 river captions keep their own English wording',async()=>{
 const catalog=async id=>JSON.parse(await readFile(new URL('../src/history/'+id+'/text.json',import.meta.url),'utf8'));
 const levee=await catalog('taca110'),ural=await catalog('ural178');
 for(const [name,words] of Object.entries({levee,ural})){
  for(const [key,value] of Object.entries(words))checkEnglish(value,name+' '+key);
 }
 assert.equal(levee['草堤'],'Crest');
 assert.equal(t('草堤','en'),ural['草堤']);
 assert.equal(levee['未能稳定漂浮'],'Unstable flotation');
 assert.equal(t('未能稳定漂浮','en'),ural['未能稳定漂浮']);
 assert.equal(t('莫斯科河救援 · 假设结局','en'),'Moskva rescue · WHAT IF');
 assert.equal(t('新奥尔良 · 米舒草堤','en'),'New Orleans · Michoud levee');
});

test('crossing review switches languages without replacing the target with the observed altitude',()=>{
 const original=getLanguage(),e={point:'按航向爬升',kind:'altitude',targetMSL:3094,altitudeMSL:3101,speedKt:329,speedLimit:250};
 try{
  for(const locale of ['zh','en','zh']){
   setLanguage(locale);
   const detail=localizeProps({children:crossingRestrictionDetail(e,t)}).children;
   assert.equal(detail,locale==='en'?'Heading climb · Continue at 3094 ft MSL · Actual 3101 ft MSL · 329 kt / 250 kt':'按航向爬升 · 达到海拔 3094 ft 后继续 · 实际海拔 3101 ft · 329 kt / 250 kt');
  }
 }finally{setLanguage(original);}
});

test('retired T and R shortcuts stay absent except the Kai Tak wiper',async()=>{
 const catalog=JSON.parse(await readFile(new URL('../src/i18n/en.json',import.meta.url),'utf8'));
 for(const text of [...Object.keys(catalog),...Object.values(catalog),...inventory.strings,...inventory.templates]){
  const prompt=text.replace(/R 雨刷|R Wiper|雨刷 R|Wiper R/g,'WIPER');
  assert.doesNotMatch(prompt,/(?:^|[\s，。·]|按)[TR](?=\s|键|，|$)/u);
 }
 for(const file of ['App.jsx','CockpitPanels.jsx','replay/ReplayControls.jsx']){
  const source=await readFile(new URL('../src/'+file,import.meta.url),'utf8');
  const controls=file==='App.jsx'?source.replace("'KeyR'",'').replace("e.code==='KeyR'&&!flight.current.kaiTak||",'').replace('KeyR:toggleWiper,',''):source;
  assert(!/Key[TR]\b|<kbd>[TR]<\/kbd>/.test(controls),file);
 }
});

test('LAX level 12 keeps the active runway through go-around, retry and final in both languages',async()=>{
 const {createFlight,advanceFlight,beginGoAround,restoreCheckpoint,RAD}=await import('../src/flight.js');
 const {flightLevel,getLevel}=await import('../src/missions/catalog.js');
 const {runwayOf,runwayHeading}=await import('../src/airports/registry.js');
 const {pilotInput}=await import('./pilot.mjs');
 const levelId='lax-landing';
 for(const runway of ['25R','7R']){
  let s=createFlight(null,runway==='25R'?{levelId}:{levelId,runwayId:runway});
  function check(kind){
   const level=flightLevel(s),c=s.atc.clearance;
   assert.equal(s.levelId,levelId);
   assert.equal(level.order,12);
   assert.equal(runwayOf(s).id,runway);
   assert.equal(c.kind,kind);
   for(const lang of ['zh','en']){
    const title=lang==='zh'?`洛杉矶 · ${runway} 进近着陆`:`Los Angeles · Runway ${runway} arrival`;
    assert.equal(t(level.title,lang),title);
    assert.equal(t(`${level.order} · ${level.title}`,lang),`12 · ${title}`);
    const label=t(c.label,lang);
    if(c.key==='approach')assert.equal(label,lang==='zh'?`进近 · 跑道 ${runway}`:`Approach · Runway ${runway}`);
    for(const [,id] of label.matchAll(/(?:跑道|Runway)\s*(\d+[LRC]?)/g))assert.equal(id,runway);
   }
   if(kind==='heading')assert.equal(c.heading,(runwayHeading(s)+s.goAroundHeading/RAD+360)%360);
   if(kind==='route')assert.equal(c.leg,s.route.index);
  }
  function flyUntil(done){
   for(let i=0;i<25000&&!s.result&&!done();i++)advanceFlight(s,pilotInput(s),.02);
   assert.ok(done(),`${runway} stopped at ${s.phase}`);
  }
  advanceFlight(s,{},.02);
  check('approach');
  assert.ok(beginGoAround(s));
  advanceFlight(s,{},.02);
  check('heading');
  flyUntil(()=>s.phase==='crosswind');
  assert.equal(s.mission.recovery.stage,'return');
  check('route');
  s=restoreCheckpoint(s);
  assert.ok(s.mission.practice);
  advanceFlight(s,pilotInput(s),.02);
  check('route');
  flyUntil(()=>s.route.inFinal);
  check('approach');
  assert.equal(getLevel(levelId).title,'洛杉矶 · 25R 进近着陆');
 }
});

test('return legs retain complete labels, instructions and clearances across live language changes',async()=>{
 const {createFlight,getInstruction}=await import('../src/flight.js');
 const {createRecoveryRoute}=await import('../src/missions/route.js');
 const {clearanceFor}=await import('../src/comms/atc.js');
 const {recoveryInstruction}=await import('../src/missions/recovery.js');
 try{
  for(const coast of [false,true]){
   const s=createFlight(null,coast?{levelId:'ils-approach'}:{levelId:'lax-landing',runwayId:'7R'});
   s.route=createRecoveryRoute(s);
   s.mission.recovery={stage:'return'};
   const legs=[
    coast?['复飞 · 左转海侧','Go-around · Left turn over coast']:['复飞 · 左转','Go-around · Turn left'],
    coast?['海侧 · 下降准备','Coast · Descent preparation']:['左侧 · 下降准备','Left side · Descent preparation'],
    ['三边 · 返场下风','Return downwind',coast?'三边 · 海侧返场下风':'三边 · 左侧返场下风',coast?'Coastal return · Downwind':'Left-side return · Downwind'],
    ['四边 · 返场截获','Base · Return intercept',coast?'四边 · 海侧返场截获':'四边 · 左侧返场截获',coast?'Coastal return · Base intercept':'Left-side return · Base intercept'],
    ['五边 · 再次进近','Final · New approach','五边 · 对正跑道','Final · Align with runway'],
   ];
   for(const [index,[zh,en,atcZh=zh,atcEn=en]] of legs.entries()){
    const r=s.route,point=r.points[index],feet=point.alt;
    r.index=index;r.targetAltitude=feet;r.inFinal=index===4;
    const c=clearanceFor(s);
    assert.equal(c.label,atcZh);
    if(!coast&&index===1){
     assert.equal(feet,2500);
     assert.equal(Math.round(c.altitude+c.elevationFt),2594);
    }
    if(index===2)assert.equal(t(getInstruction(s),'en'),'Return downwind · F select CONF 2, slow for route');
    if(index===3){s.gear=true;s.flaps=s.landingConfig;}
    if(index===2)s.flaps=2;
    const hint=getInstruction(s);
    for(const locale of ['zh','en','zh','en']){
     setLanguage(locale);
     const english=locale==='en',name=english?en:zh;
     assert.equal(t(point.name),name);
     assert.equal(t(c.label),english?atcEn:atcZh);
     assert.equal(t(`当前：${point.name}`),english?'Current: '+en:'当前：'+zh);
     assert.equal(t(`${point.name} / ${feet} FT`),`${name} / ${feet} FT`);
     assert.equal(t(`进入${point.name} · 按航线指引飞行`),english?`Entering ${en} · Follow route guidance`:`进入${zh} · 按航线指引飞行`);
     if(!r.inFinal)assert.equal(t(hint),english?`${en} · ${feet} ft · Land and stop to finish`:`${zh} · ${feet} ft · 复飞后仍需落地停稳`);
     else assert.equal(recoveryInstruction(s),null);
    }
   }
  }
 }finally{setLanguage('zh');}
});

test('selected runway titles and vector procedures stay distinct from mission numbers',async()=>{
 const {flightLevel}=await import('../src/missions/catalog.js');
 const {AIRPORTS,airportRunwayId,runwayOptions,airportOf}=await import('../src/airports/registry.js');
 const {initialDeparture}=await import('../src/missions/departure-procedures.js');
 const {departureOf}=await import('../src/missions/ground.js');
 const numeric=[],unavailable=[];
 let count=0;
 for(const ap of AIRPORTS)for(const {id} of runwayOptions(ap)){
  const airportId=airportRunwayId(ap,id);
  count++;
  if(!departureOf(airportId))unavailable.push(airportId);
  for(const kind of ['takeoff','landing']){
   const level=flightLevel({levelId:ap.id+'-'+kind,airportId});
   const number=String(level.order).padStart(2,'0');
   for(const text of [level.title,level.goal,...level.objectives])checkEnglish(t(text,'en'),airportId+' '+text);
   assert.ok(level.title.includes(' · '+id+' '));
   assert.equal(t(number+' · '+level.title,'en'),number+' · '+t(level.title,'en'));
   if(ap.id==='daxing')assert.equal(t(level.title,'en'),`Daxing · Runway ${id} ${kind==='takeoff'?'Takeoff':'Approach'}`);
   if(airportId==='lax@7R'&&kind==='landing')assert.equal(t(number+' · '+level.title,'en'),'12 · Los Angeles · Runway 7R arrival');
  }
  const procedure=initialDeparture(airportOf(airportId),90);
  checkEnglish(t(procedure.name,'en'),airportId+' '+procedure.name);
  if(/^\d{2} · 跑道方向雷达引导$/.test(procedure.name)){
   if(departureOf(airportId))numeric.push(ap.id+id);
   assert.equal(t(procedure.name,'en'),id+' · Radar vectors on runway heading');
  }
 }
 assert.equal(count,66);
 assert.deepEqual(unavailable,['lga@22','shuangliu@20L']);
 assert.deepEqual(numeric.sort(),['xiaoshan06','xiaoshan24','xiaoshan25','lga13','lga31','pudong15','pudong33'].sort());
});

test('live flight captions switch both ways while the recorded transmission keeps its language',async()=>{
 const {createFlight}=await import('../src/flight.js');
 const {FlightRecording}=await import('../src/replay/flight-recording.js');
 const s=createFlight(null,{levelId:'pkx-sha',randomEvents:false,aircraft:{model:'a330-342'},pilotVoice:'xiaoxiao',towerVoice:'g'});
 updateRadio(s);
 const line=s.radio.active,recording=new FlightRecording(),original=line.text;
 assert.match(original,/云际一一零一重型/);
 recording.observe(s);s.time+=.3;recording.observe(s);
 try{
  for(const locale of ['en','zh','en','zh']){
   setLanguage(locale);setRadioLanguage(s,locale);
   assert.equal(s.radio.active.id,line.id);
   const current=radioLineText(s.radio.active);
   if(locale==='zh')assert.equal(current,original);
   else{checkEnglish(current,'YJ1101');assert.match(current,/CLOUDLINE one one zero one HEAVY/);}
   const recorded=recording.sample(0,.2).radio;
   assert.equal(recorded.language,'zh');
   assert.equal(radioLineText(recorded.active),original);
  }
 }finally{setLanguage('zh');}
});

test('flight task labels distinguish ATC, crossing restrictions and rotation targets',()=>{
 for(const [label,english] of Object.entries({
  '许可高度':'Cleared altitude','许可限速':'ATC speed limit','过点限速':'Crossing speed limit',
  '过点高度':'Crossing altitude','管制航向':'Assigned heading','计划航迹':'Planned track',
  '按 ND 修正航迹':'Correct track using ND','尚无进入许可':'Entry NOT yet cleared',
  '转段高度':'Leg ends at','已获起飞许可':'Cleared for takeoff','抬轮参考':'Rotation speed',
  '滑行图与操作':'Taxi map and controls','飞行已暂停':'Flight paused','继续飞行':'Resume flight',
 })){
  assert.equal(t(label,'zh'),label);
  assert.equal(t(label,'en'),english);
 }
});
