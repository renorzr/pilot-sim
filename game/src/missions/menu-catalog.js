// Filters overlap deliberately. For example, windshear is also an emergency.
const all=['全部',()=>true];
export const trainingCategories=[
 all,['基础操纵',l=>l.category==='操纵基础'],['起飞训练',l=>l.mode==='takeoff'],
 ['进近着陆',l=>l.mode==='landing'&&l.kind!=='dual-glide'],['特殊天气',l=>['crosswind','low-visibility','windshear'].includes(l.kind)],
 ['应急处置',l=>['系统异常','综合异常','应急挑战'].includes(l.category)||l.kind==='engine-out']
];
export const historyCategories=[
 all,['事件重现',l=>l.category==='历史重现'],['历史改编',l=>l.category==='历史改编']
];

export const trainingCovers={
 takeoff:'takeoff','short-landing':'coast','ils-approach':'final',goaround:'climb',circuit:'circuit',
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
