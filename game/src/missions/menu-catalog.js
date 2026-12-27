// Single display and progression order for the training catalog.
const curriculum=[
 ['基础操纵',[
  ['taxi','apron'],['takeoff','takeoff'],['handling','clouds'],['energy','glide'],['basic-landing','final'],['goaround','climb']
 ]],
 ['进阶操作',[
  ['autopilot','clouds'],['ils-approach','final'],['circuit','circuit'],['night-landing','final'],['crosswind','rain'],['low-visibility','low-visibility']
 ]],
 ['应急处置',[
  ['rejected-takeoff','takeoff'],['athr-failure','athr-failure'],['flap-jam','flap-jam'],['windshear','windshear'],['engine-out','engine-out'],['dual-glide','glide']
 ]]
];
export const trainingCovers=Object.fromEntries(curriculum.flatMap(([,items])=>items));
export const trainingStages=curriculum.map(([name,items])=>[name,items.map(([id])=>id)]);
export const trainingOrder=trainingStages.flatMap(([,ids])=>ids);
export function trainingSelection(recommended,saved,requestedId){
 return [requestedId,saved?.selected,recommended?.id].map(id=>id==='ils-loss'?'ils-approach':id).find(id=>trainingOrder.includes(id))??trainingOrder[0];
}

const all=['全部',()=>true];
export const historyCategories=[
 all,['事件重现',l=>l.category==='历史重现'],['历史改编',l=>l.category==='历史改编']
];

export function catalogSelection(levels,categories,recommended,saved,requestedId){
 const requested=levels.find(l=>l.id===requestedId);
 let category=categories[saved?.category]?saved.category:0;
 if(requested&&!categories[category][1](requested))category=0;
 const visible=levels.filter(categories[category][1]);
 const selected=requested??visible.find(l=>l.id===saved?.selected)??visible.find(l=>l.id===recommended?.id)??visible[0];
 return {category,selected:selected.id};
}
