// Serialise camera selections. A new selection cancels outstanding reads;
// completed cells stay reusable until the next pass evicts them.
export function cityCellStream(isCurrent=()=>true){
 let pending=Promise.resolve(),controller,disposed=false;
 function schedule(work){
  if(disposed||!isCurrent())return;
  controller?.abort();
  controller=new AbortController();
  const {signal}=controller;
  const current=()=>!signal.aborted&&isCurrent();
  pending=pending.then(()=>current()?work(current,signal):undefined);
 }
 return {schedule,settled:()=>pending,dispose(){disposed=true;controller?.abort();}};
}
