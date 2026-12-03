let timer=null;
self.onmessage=({data})=>{
 clearInterval(timer);timer=null;
 if(data.active)timer=setInterval(()=>self.postMessage(data.generation),100);
};
