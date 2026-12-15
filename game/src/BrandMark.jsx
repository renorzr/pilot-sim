import {siteUrl} from './urls.js';

export function GameIcon(){
 return <img className="game-icon" width="340" height="340" src={siteUrl('assets/brand/cloudline_air_icon.svg')} alt=""/>;
}

export function AirlineMark({dark=false}){
 const file=dark?'cloudline_air_horizontal_white.svg':'cloudline_air_horizontal.svg';
 return <img className="airline-brand" width="1120" height="180" src={siteUrl('assets/brand/'+file)} translate="no" alt="云际航空 CLOUDLINE AIR"/>;
}
