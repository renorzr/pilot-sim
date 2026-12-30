import {aircraftDefinition} from '../aircraft/registry.js';
import layout from './fcu-layout.json' with {type:'json'};
import {siteUrl} from '../urls.js';
// Every rectangle is authored in the original background's pixel coordinates.
// The same data builds the SVG aperture and positions its actual controls.
export const FCU_LAYOUT=layout;
const rect=(r,parent)=>({left:`${(r.x-(parent.x||0))/parent.width*100}%`,top:`${(r.y-(parent.y||0))/parent.height*100}%`,width:`${r.width/parent.width*100}%`,height:`${r.height/parent.height*100}%`});
function panelLayout({aperture,artboard,targets,modes}){
 return {panel:rect(aperture,artboard),targets:rect(targets,aperture),modes:rect(modes,aperture)};
}
export const FCU_STYLES=panelLayout(layout);
const jumbo={
 revision:'2',artboard:layout.artboard,
 aperture:{x:337,y:501,width:910,height:67},
 targets:{x:355,y:508,width:490,height:52},
 modes:{x:871,y:512,width:358,height:44},
};
export const FCU_FRAME_ASSET=siteUrl(aircraftDefinition().cockpit.framePath+'?v='+layout.revision);

const cockpitLayouts=Object.freeze({'b747-mcp-v1':Object.freeze({layout:jumbo,styles:panelLayout(jumbo)}),'a320-fcu-v1':Object.freeze({layout:FCU_LAYOUT,styles:FCU_STYLES})}),frames=new WeakMap();
export function cockpitLayoutFor(source){const definition=aircraftDefinition(source);if(frames.has(definition))return frames.get(definition);const id=definition.cockpit.fcuLayout,value=cockpitLayouts[id];if(!value)throw new Error('Unsupported cockpit layout '+id);const frame=Object.freeze({...value,frameAsset:siteUrl(definition.cockpit.framePath+'?v='+value.layout.revision)});frames.set(definition,frame);return frame;}
export const cockpitFrameAsset=source=>cockpitLayoutFor(source).frameAsset+
 ((source?.aircraft??source)?.livery==='yunji-b747-400'?'#yunji':'');
