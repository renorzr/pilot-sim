// Store only times of the matched prefix. A third 7 starts a later pair.
export function createTrigger(){
 let times=[];
 function reset(){times=[];}
 function press(e,now){
  const target=e.composedPath?.()[0]??e.target;
  if(e.defaultPrevented||e.isComposing||e.keyCode===229||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||
    target?.isContentEditable||target?.closest?.('input,textarea,select,[role="textbox"],[contenteditable]:not([contenteditable="false"])')){
   reset();return false;
  }
  if(e.repeat)return false;
  if(now-times[0]>3000){
   if(times.length===2&&now-times[1]<=3000)times.shift();
   else reset();
  }
  if(e.key==='7'){
   if(times.length===3)reset();
   if(times.length===2)times.shift();
   times.push(now);
  }else if(e.key==='0'&&times.length>=2){
   if(times.length===3){reset();return true;}
   times.push(now);
  }else reset();
  return false;
 }
 return {press,reset};
}
