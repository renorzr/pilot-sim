import {setTimeout as delay} from 'node:timers/promises';

export const transientStatus=status=>[408,429,500,502,503,504].includes(status);

// Retry transient failures while opening public GETs within the caller's deadline.
// Receipt validation and response hashing stay outside this retry loop.
export async function fetchOSS(url,{headers,cache,signal}={}){
 for(let attempt=1;;attempt++){
  let reason;
  try{
   const response=await fetch(url,{headers,cache,signal});
   if(attempt===3||!transientStatus(response.status))return response;
   reason='HTTP '+response.status;
   await response.body?.cancel();
  }catch(error){
   const code=error.cause?.code;
   if(signal?.aborted||attempt===3||!['UND_ERR_CONNECT_TIMEOUT','UND_ERR_SOCKET','ECONNRESET','ETIMEDOUT','EAI_AGAIN'].includes(code))throw error;
   reason=code;
  }
  console.warn('[OSS] Retrying GET',new URL(url).pathname,reason,'attempt',attempt+1);
  await delay(500*attempt,undefined,{signal});
 }
}
