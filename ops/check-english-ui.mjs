import assert from 'node:assert/strict';

// Inspect rendered text and accessible names, never resource URLs or data IDs.
export async function checkEnglishUI(browser,screen){
 const issues=await browser.evaluate(`(()=>{
  const errors=[];
  function check(field,text){
   if(!text)return;
   const match=/\\p{Script=Han}|yunji|\\blessons?\\b|\\blevels? (?:select|complete|start|end|unlock)|\\b(?:next|retry|restart|select|previous) level\\b/iu.exec(text);
   if(match&&errors.length<5)errors.push([field,text.slice(Math.max(0,match.index-24),match.index+60)]);
  }
  check('title',document.title);
  check('description',document.querySelector('meta[name=description]')?.content);
  check('body',document.body.innerText);
  for(const el of document.querySelectorAll('option,svg text,[aria-label],[aria-valuetext],[title],[alt],[placeholder]')){
   if(el.matches('option,svg text'))check(el.tagName,el.textContent);
   for(const name of ['aria-label','aria-valuetext','title','alt','placeholder'])check(el.tagName+'.'+name,el.getAttribute(name));
  }
  for(const source of window.__flightSim?.missingTranslations()??[])check('translation input',source);
  return errors;
 })()`);
 assert.equal(issues.length,0,screen+' '+JSON.stringify(issues));
}
