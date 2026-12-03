// Correlated, authored game damage. The historical combination follows ATSB
// AO-2010-089; magnitudes are game estimates, not certified A380 performance.
export const QF32_REVISION=1;
const groups=[
 {id:'green-wing',slats:0,flapRate:.5,flapMax:4,rollAuthority:.72,spoilers:.55,brakes:.43,normalGear:false,engineOneStuck:true,leakKgS:1.1,jettison:false},
 {id:'brake-wiring',slats:.55,flapRate:.75,flapMax:4,rollAuthority:.85,spoilers:.45,brakes:.40,normalGear:true,engineOneStuck:true,leakKgS:.65,jettison:false},
 {id:'leading-edge',slats:0,flapRate:.55,flapMax:3,rollAuthority:.65,spoilers:.7,brakes:.52,normalGear:false,engineOneStuck:false,leakKgS:1.5,jettison:false},
];
export const newDamageSeed=()=>{if(globalThis.crypto?.getRandomValues)return crypto.getRandomValues(new Uint32Array(1))[0];return Math.floor(Math.random()*4294967296);};
export function qf32Damage(mode='historical',seed=0){
 let n=seed>>>0;const random=()=>{n+=0x6D2B79F5;let t=Math.imul(n^n>>>15,1|n);t^=t+Math.imul(t^t>>>7,61|t);return((t^t>>>14)>>>0)/4294967296;};
 if(mode==='historical')return{...groups[0],id:'atsb-2010',seed:0,mode,leakKgS:1.1};
 if(mode!=='random')throw new Error('Unknown QF32 damage mode');
 const g=groups[Math.floor(random()*groups.length)];return{...g,seed:seed>>>0,mode,leakKgS:g.leakKgS*(.9+random()*.2),brakes:g.brakes*(.96+random()*.08),rollAuthority:g.rollAuthority*(.96+random()*.08)};
}
export const qf32DamageGroups=groups.map(g=>g.id);
