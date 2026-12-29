// Single display and progression order for the training catalog.
export const trainingStages=[
 ['基础操纵',['taxi','takeoff','handling','energy','basic-landing','goaround']],
 ['进阶操作',['autopilot','ils-approach','circuit','night-landing','crosswind','low-visibility']],
 ['应急处置',['rejected-takeoff','athr-failure','flap-jam','windshear','engine-out','dual-glide']]
];
export const trainingOrder=trainingStages.flatMap(([,ids])=>ids);
export const trainingCovers=Object.fromEntries(trainingOrder.map(id=>[id,'training/'+id]));
export function trainingSelection(recommended,saved,requestedId){
 return [requestedId,saved?.selected,recommended?.id].map(id=>id==='ils-loss'?'ils-approach':id).find(id=>trainingOrder.includes(id))??trainingOrder[0];
}

export const historyCovers={
 'history-us1549':'history/us1549',
 'history-qf32':'history/qf32',
 'history-sichuan8633':'history/sichuan8633',
 'history-af447':'history/af447',
 'history-cx780':'history/cx780',
 'history-taca110':'history/taca110',
 'history-ural178':'history/ural178'
};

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
