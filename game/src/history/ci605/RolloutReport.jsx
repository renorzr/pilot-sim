import {radioLineText} from '../../i18n/index.js';

const labels={
 corrected:'有效处置',touchdown:'接地','lever-advance':'1 号推力杆前移',idle:'推力杆收回慢车',
 autobrake:'自动刹车生效',disarm:'自动刹车解除',pedals:'人工制动',
 reverse:'反推生效','roll-end':'滑跑结束',skipped:'未触发推力误增',
 'call-start':'副驾驶提醒','audio-start':'语音开始','call-cancel':'取消提醒',
};

export function RolloutReport({timeline}){
 if(!timeline.length)return null;
 return <details className="ci605-report">
  <summary>着陆滑跑记录</summary>
  <table>
   <thead><tr><th>进近 / 接地</th><th>动作</th><th>秒</th><th>米</th><th>kt</th></tr></thead>
   <tbody>{timeline.map((point,i)=>{
    const {action,clip,active,roll,seconds,distanceM,speedKt}=point;
    const label=action==='spoilers'?(active?'扰流板展开':'扰流板收回'):
     active===false?null:labels[action];
    if(!label)return null;
    return <tr key={i}>
     <td>{point.round??1} / {roll}</td><td><span>{label}</span>{clip&&<small translate="no">{radioLineText({clip})}</small>}</td>
     <td>{seconds.toFixed(2)}</td><td>{Math.round(distanceM)}</td><td>{speedKt.toFixed(1)}</td>
    </tr>;
   })}</tbody>
  </table>
 </details>;
}
