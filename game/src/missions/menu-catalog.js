// Single display and progression order for the training catalog.
export const trainingStages=[
 ['基础操纵',['taxi','takeoff','handling','energy','basic-landing','goaround']],
 ['进阶操作',['autopilot','ils-approach','circuit','night-landing','crosswind','low-visibility']],
 ['应急处置',['rejected-takeoff','athr-failure','flap-jam','windshear','engine-out','dual-glide']]
];
export const trainingOrder=trainingStages.flatMap(([,ids])=>ids);
export function trainingSelection(recommended,saved,requestedId){
 return [requestedId,saved?.selected,recommended?.id].find(id=>trainingOrder.includes(id))??trainingOrder[0];
}

const all=['全部',()=>true];
export const historyCategories=[
 all,['事件重现',l=>l.category==='历史重现'],['历史改编',l=>l.category==='历史改编']
];

export const trainingCovers={
 taxi:'apron',handling:'clouds',energy:'glide','basic-landing':'final',takeoff:'takeoff',autopilot:'clouds','night-landing':'final','rejected-takeoff':'takeoff','ils-approach':'final',goaround:'climb',circuit:'circuit',
 crosswind:'rain','low-visibility':'low-visibility','athr-failure':'athr-failure','flap-jam':'flap-jam',
 'engine-out':'engine-out',windshear:'windshear','dual-glide':'glide'
};

export function catalogSelection(levels,categories,recommended,saved,requestedId){
 const requested=levels.find(l=>l.id===requestedId);
 let category=categories[saved?.category]?saved.category:0;
 if(requested&&!categories[category][1](requested))category=0;
 const visible=levels.filter(categories[category][1]);
 const selected=requested??visible.find(l=>l.id===saved?.selected)??visible.find(l=>l.id===recommended?.id)??visible[0];
 return {category,selected:selected.id};
}
