// Both continuous playback and random seeks use simulation seconds.
const fade=t=>{const u=Math.max(0,Math.min(1,t));return u*u*(3-2*u);};
export function storm(s){
 const h=s.taca110,t=s.time;
 const cloud=1-fade((t-39)/7),rain=1-fade((t-35)/11);
 h.hail=t>=2&&t<32;
 h.hailDensity=fade((t-2)/2)*fade((32-t)/3);
 h.cloud=cloud;
 Object.assign(s.weather,{rain,overcast:.45+.55*cloud,visibility:180+8500*(1-cloud)**2,
  cloudBase:1200-1150*cloud,ambientTurbulence:.35*rain});
 s.weather.gust.amplitude=1.25*rain;
}
