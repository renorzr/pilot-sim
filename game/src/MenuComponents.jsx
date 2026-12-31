import {useLayoutEffect,useRef} from 'react';
import {ArrowLeft,Gear,Info,Pause,Play,SquaresFour,SpeakerHigh,SpeakerSlash,X} from '@phosphor-icons/react';
import {CloudlineMark} from './BrandMark.jsx';

export function MenuButton({className='',primary=false,...props}){
 return <button type="button" data-menu-focus className={`menu-button ${primary?'menu-primary':''} ${className}`} {...props}/>;
}

export function MenuSelect(props){
 return <select data-menu-focus className="menu-select" {...props}/>;
}

export function SoundButton({muted,toggleSound}){
 return <MenuButton className="sound-button" aria-label={muted?'开启声音':'静音'} onClick={toggleSound}>
  {muted?<SpeakerSlash/>:<SpeakerHigh/>}
 </MenuButton>;
}

export function MenuHeader({install,onHome,onReturn,onSettings,languageSwitch,...sound}){
 return <header className="menu-header">
  {onHome?<MenuButton className="menu-home" aria-label="返回首页" onClick={onHome}><CloudlineMark/><ArrowLeft/></MenuButton>:<CloudlineMark/>}
  {install}
  <nav aria-label="快捷操作">
   <SoundButton {...sound}/>
   <MenuButton className="menu-settings" aria-label="设置" onClick={onSettings}><Gear/></MenuButton>
   {languageSwitch}
   {onReturn&&<MenuButton className="menu-return" aria-label="返回当前任务" onClick={onReturn}><X/></MenuButton>}
  </nav>
 </header>;
}

// Keep the view selector and exterior camera live while flight controls are disabled.
export function PauseMenu({onExport,onResume,onHelp,onMenu}){
 const title=useRef(null);
 useLayoutEffect(()=>{title.current.focus({preventScroll:true});},[]);
 return <section className="menu-dialog pause-menu" role="dialog" aria-labelledby="pause-title">
  <h2 id="pause-title" ref={title} tabIndex={-1}><Pause weight="fill"/>飞行已暂停</h2>
  <MenuButton primary onClick={onResume}><Play weight="fill"/>继续飞行 <kbd>P / Esc</kbd></MenuButton>
  <div>
   <MenuButton onClick={onHelp}><Info/>操作说明 <kbd>H</kbd></MenuButton>
   <MenuButton onClick={onMenu}><SquaresFour/>选择关卡</MenuButton>
  </div>
  <MenuButton className="diagnostics-export" onClick={onExport}>导出诊断包</MenuButton>
 </section>;
}

// The native modal stack makes the covered window inert and restores its trigger.
export function MenuDialog({name,title,onClose,children}){
 const ref=useRef(null);
 useLayoutEffect(()=>{
  const dialog=ref.current;
  dialog.showModal();
  dialog.querySelector('h2').focus();
  return ()=>dialog.close();
 },[]);
 function keys(e){
  e.stopPropagation();
  if(e.key==='Escape'||(name==='help'&&e.code==='KeyH')){
   e.preventDefault();
   if(!e.repeat)onClose?.();
  }
  if(e.key!=='Tab')return;
  const buttons=ref.current.querySelectorAll('button:enabled,select:enabled,input:enabled,a[href]');
  if(e.shiftKey&&(e.target===buttons[0]||e.target.matches('h2'))){
   e.preventDefault();buttons[buttons.length-1]?.focus();
  }else if(!e.shiftKey&&e.target===buttons[buttons.length-1]){
   e.preventDefault();buttons[0]?.focus();
  }
 }
 return <dialog ref={ref} className={`menu-dialog ${name}-panel`} aria-labelledby={name+'-title'}
  onCancel={e=>{e.preventDefault();onClose?.();}} onKeyDown={keys}>
  <header><h2 id={name+'-title'} tabIndex={-1}>{title}</h2>
   {onClose&&<MenuButton className={'close-'+name} aria-label="关闭窗口" onClick={onClose}><X/></MenuButton>}
  </header>
  {children}
 </dialog>;
}

export function Settings({onExport,onClose,onHelp,cloudLimit,changeClouds,cabinScale,changeCabin,...sound}){
 return <MenuDialog name="settings" title="设置" onClose={onClose}>
  <div className="preference"><span>声音</span><SoundButton {...sound}/></div>
  <label className="preference">云层画质上限<MenuSelect value={cloudLimit} onChange={e=>changeClouds(e.target.value)}>
   <option value="medium">中</option><option value="low">低</option>
  </MenuSelect></label>
  <label className="preference">驾驶舱颠簸<MenuSelect value={cabinScale} onChange={e=>changeCabin(Number(e.target.value))}>
   <option value="1">标准</option><option value="0.35">减弱</option><option value="0">关闭</option>
  </MenuSelect></label>
  <MenuButton className="diagnostics-export" onClick={onExport}>导出诊断包</MenuButton>
  <MenuButton className="open-help" primary onClick={onHelp}>操作说明</MenuButton>
 </MenuDialog>;
}
