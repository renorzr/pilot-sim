import {Euler,MathUtils,Quaternion,Vector3} from 'three';

const {smoothstep:fade}=MathUtils;
const angles=new Euler(),inverse=new Quaternion(),local=new Vector3();

// Same YXZ basis as placeAircraft. The directional light and its target move
// together as the shadow volume follows the aircraft. Ignore camera shake.
export function cockpitLighting(s,sun,{twilight,overcast,rain},field,scenery){
 inverse.setFromEuler(angles.set(s.pitch,-s.yaw,-s.roll,'YXZ')).invert();
 local.subVectors(sun.position,sun.target.position).normalize().applyQuaternion(inverse);

 // The Atlantic scene has permanent night. Michoud uses a storm veil in
 // place of the normal cloud field. Above the deck coverage casts no shade.
 const night=scenery.oceanSky?1:twilight;
 const inside=Math.max(field?.inside??0,s.taca110?.cloud??0);
 const cover=field?fade(field.coverage,.48,.88)*(1-fade(field.level,.4,1)):0;
 const shade=Math.max(inside,cover,overcast,rain);
 const daylight=1-night;
 const warm=(scenery.lighting.dawn?daylight:4*night*daylight)*(1-shade);
 const cool=night+shade*daylight*.48;
 const brightness=.54+daylight*(.49-.26*shade-.09*rain);
 const transmission=(1-fade(night,.08,.7))*(1-fade(overcast,.18,.75))*
  (1-fade(rain,0,.12))*(1-fade(inside,0,.62))*(1-cover);
 // -Z is forward. The roof shields light from behind. A bank changes
 // which pillar faces the sun even at a constant heading.
 const direct=transmission*fade(local.y,-.12,.32)*(1-.86*fade(local.z,-.18,.65));
 return {brightness,warm,cool,direct,x:50+46*Math.tanh(2.8*local.x),y:39-20*local.y};
}

function set(style,key,value){
 if(style.getPropertyValue(key)!==value)style.setProperty(key,value);
}

// Write only to the decorative subtree. The mask remains fixed while its
// gradient moves on the compositor. A paused view requires no style writes.
export function applyCockpitLighting(element,light){
 if(!element||!light)return;
 const {brightness,warm,cool,direct,x,y}=light,style=element.style;
 const tint=.38*warm-.29*cool;
 // Rotate into and back out of the cool tint's colour space. Rotating
 // only after sepia flips the underlying steel blue even at zero strength.
 const sepia=`sepia(${Math.abs(tint).toFixed(3)})`;
 const filter=tint<0?`hue-rotate(-165deg) ${sepia} hue-rotate(165deg)`:`${sepia} hue-rotate(0deg)`;
 set(style,'--frame-light',`brightness(${brightness.toFixed(3)}) ${filter}`);
 set(style,'--sun-strength',direct.toFixed(3));
 if(direct<=0)return;
 set(style,'--glare-x',(x-50).toFixed(2)+'%');
 set(style,'--sun-position',`translate3d(${(x-50).toFixed(2)}%,${(y-25).toFixed(2)}%,0)`);
}
