import test from 'node:test';import assert from 'node:assert/strict';import {readFile,stat} from 'node:fs/promises';import {join} from 'node:path';
import {t,localizeProps,setLanguage,getLanguage} from '../src/i18n/index.js';
import {createRadio,queueRadio,updateRadio,setRadioLanguage,clipUrl} from '../src/comms/radio.js';
import englishClean from '../src/comms/english-pilot-clean.json' with {type:'json'};
import script from '../src/comms/script.json' with {type:'json'};import english from '../src/comms/script.en.json' with {type:'json'};import durations from '../src/comms/durations.en.json' with {type:'json'};
test('all existing interface and model messages have English catalog coverage',async()=>{
 const inventory=JSON.parse(await readFile(new URL('./fixtures/i18n-inventory.json',import.meta.url),'utf8'));
 for(const text of [...inventory.strings,...inventory.templates]){assert(!/\p{Script=Han}/u.test(t(text,'en')),text);assert.equal(t(text,'zh'),text);}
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

test('menu distinguishes the game name from the airline wordmark',()=>{
 assert.equal(t('云际','en'),'Yunji');
 assert.equal(t('越过云际。BEYOND THE CLOUDS.','en'),'BEYOND THE CLOUDS.');
 setLanguage('en');
 try{assert.equal(localizeProps({translate:'no',alt:'云际航空 CLOUDLINE AIR'}).alt,'云际航空 CLOUDLINE AIR');}
 finally{setLanguage('zh');}
 assert.equal(t('云际 / FLIGHT EXPERIENCE','en'),'YUNJI / FLIGHT EXPERIENCE');
 assert.equal(t('云际航空 CLOUDLINE AIR','zh'),'云际航空 CLOUDLINE AIR');
 assert.equal(t('云际航空 CLOUDLINE AIR','en'),'CLOUDLINE AIR');
});
