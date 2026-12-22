import {t} from '../i18n/index.js';

export function FireStatus({state:s}){
 const heat=s.offField?.heat;
 if(!heat?.peak)return null;
 const burning=Object.values(heat.zones).filter(z=>z.fire).length;
 return <div role="status">
  {t(heat.unsafe?'火势失控':burning>1?'火势蔓延':burning?'局部起火':'明火熄灭')}
  {s.result?.penalty>0&&<> · {t('火情扣分')} −{s.result.penalty}</>}
 </div>;
}
