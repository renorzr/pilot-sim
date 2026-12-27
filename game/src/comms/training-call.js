import bank from './training-voices.json' with {type:'json'};

// Keep each two-digit group intact. Never coerce the final "01" to a number.
export function trainingCall(flight,actor,role,tone='continue'){
 const id=label=>{
  const key=bank.labels[actor+':'+role+':'+label];
  if(!key)throw Error('Missing training voice '+actor+' '+role+' '+label);
  return key;
 };
 const parts=[id('name'),id(flight.digits.slice(0,2)+':continue'),id(flight.digits.slice(2)+':'+tone)];
 return role==='police'?[id('lead'),...parts,id('tail')]:parts;
}

const numberParts=new Set(Object.entries(bank.labels)
 .filter(([label])=>/:\d{2}:/.test(label)).map(([,id])=>id));

// The takes already retain the attack and decay of each group. Leave only
// a small beat between groups, and preserve the normal gap around the call.
export function trainingGaps(parts,language){
 return parts.slice(1).map(key=>{
  if(numberParts.has(key))return language==='zh'?12:16;
  return language==='zh'?90:70;
 });
}
