export const normalize = text => String(text).toLowerCase().replace(/两/g,'二').replace(/〇/g,'零').replace(/[^\p{L}\p{N}]/gu,'');
export const statuses = {draft:'待听审',approved:'已通过','needs-record':'需补录','keep-whole':'保留整句'};
export function validateReview(body,item,version) {
  const errors=[];
  if (body?.datasetVersion!==version || body?.id!==item.id || body?.sourceSHA256!==item.source.sha256 || body?.pcmSHA256!==item.pcmSHA256) errors.push('录音版本不匹配');
  if (!Number.isSafeInteger(body?.baseRevision)||body.baseRevision<0) errors.push('保存版本无效');
  if (!Object.hasOwn(statuses,body?.status)) errors.push('审核状态无效');
  if (typeof body?.notes!=='string'||body.notes.length>4000) errors.push('备注限 4000 字');
  const segments=body?.segments;
  if (!Array.isArray(segments)||!segments.length||segments.length>96) errors.push('语块数量须为 1～96');
  let last=0;
  for (const [i,s] of (Array.isArray(segments)?segments:[]).entries()) {
    if (!s||!Number.isInteger(s.startFrame)||!Number.isInteger(s.endFrame)||s.startFrame<last||s.endFrame>item.frames||s.endFrame-s.startFrame<960) {errors.push(`第 ${i+1} 块时间需顺序排列、无重叠且至少 40 毫秒`);if (!s) continue;}
    if (typeof s.text!=='string'||s.text.length>2000) errors.push(`第 ${i+1} 块文字无效`);
    if (!['continue','end'].includes(s.intonation)||!['phrase','callsign','runway'].includes(s.tag)) errors.push(`第 ${i+1} 块类型无效`);
    last=s.endFrame;
  }
  const checks={complete:body?.checks?.complete===true,edges:body?.checks?.edges===true,joined:body?.checks?.joined===true};
  if (!errors.length && body?.status==='approved') {
    if (normalize(segments.map(s=>s.text).join(''))!==normalize(item.text)) errors.push('语块文字与原文不一致，请核对漏字或重复');
    for (const [token,name] of [[item.callsign,'呼号'],[item.runwaySpeech,'跑道号']]) {
      if (token&&normalize(item.text).includes(normalize(token))&&!segments.some(s=>normalize(s.text).includes(normalize(token)))) errors.push(`${name}需要完整保留在同一块中`);
    }
    if (!Object.values(checks).every(Boolean)) errors.push('请完成三项听审确认后通过');
    if (segments.some(s=>!normalize(s.text))) errors.push('每个语块都需要对应文字');
  }
  if (['needs-record','keep-whole'].includes(body?.status)&&!body.notes?.trim()) errors.push('请填写需补录或保留整句的原因');
  return {errors:[...new Set(errors)],value:errors.length?null:{schema:1,datasetVersion:version,id:item.id,clipKey:item.clipKey,sourceSHA256:item.source.sha256,pcmSHA256:item.pcmSHA256,sampleRate:item.sampleRate,frames:item.frames,language:item.language,actor:item.actor,role:item.role,status:body?.status,notes:body?.notes,checks,segments:segments.map(s=>({startFrame:s.startFrame,endFrame:s.endFrame,text:s.text,tag:s.tag,intonation:s.intonation}))}};
}
