// Read the actual shader inputs in chart metres, including tile indirection.
export function damageAt({trail,trailOrigin,trailPages},x,station,channel=1){
 const pages=trailPages.value.image,{data,width}=trail.value.image;
 const i=Math.floor(x-trailOrigin.value.x),j=Math.floor(station-trailOrigin.value.y);
 const page=4*(Math.floor(j/128)*pages.width+Math.floor(i/128));
 if(!pages.data[page+3])return 0;
 const col=pages.data[page]*130+1+i%128,row=pages.data[page+1]*130+1+j%128;
 return data[4*(row*width+col)+channel];
}
