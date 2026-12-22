// In runway-local metres. Callers supply the surveyed projection and grade.
export function runwayStripes(w,len,rectangle){
 for(const cross of [-w/2+1.5,w/2-1.5])rectangle(len/2,cross,.7,len-50);
 for(let along=160;along<len-150;along+=65)rectangle(along,0,1.2,30);
}
export function runwayEdgeLights(w,len,lamp){
 for(let along=0;along<=len;along+=60)for(const cross of [-w/2-3,w/2+3])lamp(along,cross);
}
export function runwayEndLights({width,length},lamp){
 for(let x=-width/2+4;x<=width/2-4;x+=4.3){
  lamp(x,3,true);
  lamp(x,-length,false);
 }
}
