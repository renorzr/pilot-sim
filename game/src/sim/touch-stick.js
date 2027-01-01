// Per-axis travel in CSS pixels, independent of layout, zoom and device DPR.
const curve=[[3,0],[10,.06],[20,.16],[30,.32],[40,.52],[50,.75],[60,1]];

function deflection(delta){
 const distance=Math.abs(delta);
 if(distance<=curve[0][0])return 0;
 for(let i=1;i<curve.length;i++){
  const [end,high]=curve[i];
  if(distance<=end){
   const [start,low]=curve[i-1];
   return Math.sign(delta)*(low+(high-low)*(distance-start)/(end-start));
  }
 }
 return Math.sign(delta);
}

export function touchStick(dx,dy){
 return {roll:deflection(dx),pitch:deflection(dy)};
}
