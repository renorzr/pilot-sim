// Single display and progression order for the training catalog.
export const curriculum=[
 ['基础操纵',[[1,'taxi'],[2,'takeoff'],[3,'handling'],[4,'energy'],[5,'basic-landing'],[6,'goaround']]],
 ['进阶操作',[[7,'autopilot'],[8,'ils-approach'],[9,'circuit'],[10,'night-landing'],[11,'crosswind'],[12,'low-visibility']]],
 ['应急处置',[[13,'rejected-takeoff'],[14,'athr-failure'],[15,'flap-jam'],[16,'windshear'],[17,'engine-out'],[18,'dual-glide']]],
 ['A380 机型体验',[[19,'a380-takeoff'],[20,'a380-landing'],[21,'a380-engine-out']]],
 ['进近着陆练习',[[22,'short-landing']]],
];
export const trainingStages=curriculum.map(([title,items])=>[title,items.map(([,id])=>id)]);
export const trainingOrder=trainingStages.flatMap(([,ids])=>ids);
export function trainingSelection(recommended,saved,requestedId){
 return [requestedId,saved?.selected,recommended?.id].map(id=>id==='ils-loss'?'ils-approach':id).find(id=>trainingOrder.includes(id))??trainingOrder[0];
}

const all=['全部',()=>true];
export const historyCategories=[
 all,['事件重现',l=>l.category==='历史重现'],['历史改编',l=>l.category==='历史改编']
];

export const trainingCovers={
 taxi:'apron',handling:'clouds',energy:'glide','basic-landing':'final',
 autopilot:'clouds','night-landing':'final',takeoff:'takeoff','rejected-takeoff':'takeoff','short-landing':'coast','ils-approach':'final',goaround:'climb',circuit:'circuit',
 crosswind:'rain','low-visibility':'low-visibility','athr-failure':'athr-failure','ils-loss':'ils-loss','flap-jam':'flap-jam',
 'engine-out':'engine-out',windshear:'windshear','dual-glide':'glide','a380-takeoff':'heavy','a380-landing':'heavy-final','a380-engine-out':'a380-engine-out'
};

export function catalogSelection(levels,categories,recommended,saved,requestedId){
 const requested=levels.find(l=>l.id===requestedId);
 let category=categories[saved?.category]?saved.category:0;
 if(requested&&!categories[category][1](requested))category=0;
 const visible=levels.filter(categories[category][1]);
 const selected=requested??visible.find(l=>l.id===saved?.selected)??visible.find(l=>l.id===recommended?.id)??visible[0];
 return {category,selected:selected.id};
}
