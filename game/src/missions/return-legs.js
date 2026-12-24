// Keep checkpoint and ATC strings in the source language. Both the route and
// the translation catalog use the same leg boundaries, even with nested dots.
export const returnLegs={
 turn:{coast:'复飞 · 左转海侧',left:'复飞 · 左转'},
 descent:{coast:'海侧 · 下降准备',left:'左侧 · 下降准备'},
 downwind:{coast:'三边 · 返场下风',left:'三边 · 返场下风'},
 intercept:{coast:'四边 · 返场截获',left:'四边 · 返场截获'},
 approach:{coast:'五边 · 再次进近',left:'五边 · 再次进近'},
};
export function returnPoint(leg,side,position,alt){
 return {...position,alt,leg,side,name:returnLegs[leg][side]};
}
export function routeClearance(point){
 if(!point.side)return `${point.name} · 海侧航线`;
 if(point.leg==='downwind')return point.side==='left'?'三边 · 左侧返场下风':'三边 · 海侧返场下风';
 if(point.leg==='intercept')return point.side==='left'?'四边 · 左侧返场截获':'四边 · 海侧返场截获';
 // The turn and descent already identify the side.
 return point.name;
}
export const stopInstruction=(name,feet)=>`${name} · ${feet} ft · 复飞后仍需落地停稳`;
