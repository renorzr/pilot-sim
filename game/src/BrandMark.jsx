import {useLanguage} from './i18n/hooks.js';
import {siteUrl} from './urls.js';

export function GameIcon(){
 return <img className="game-icon" width="340" height="340" src={siteUrl('assets/brand/cloudline_air_icon.svg')} alt=""/>;
}

export function AirlineMark({dark=false}){
 if(useLanguage()==='en')return <span className="airline-brand airline-brand-en">
  <img src={siteUrl('assets/brand/cloudline_air_icon.svg')} alt="CLOUDLINE AIR"/>
  <span aria-hidden="true">CLOUDLINE AIR</span>
 </span>;
 const file=dark?'cloudline_air_horizontal_white.svg':'cloudline_air_horizontal.svg';
 return <img className="airline-brand" width="1120" height="180" src={siteUrl('assets/brand/'+file)} alt="云际航空 CLOUDLINE AIR"/>;
}

export function CloudlineMark(){
 const english=useLanguage()==='en';
 return <span className="cloudline-mark">
  <img width="340" height="340" src={siteUrl('assets/brand/cloudline_air_icon.svg')} alt=""/>
  {!english&&<span>云际</span>}CLOUDLINE
 </span>;
}
