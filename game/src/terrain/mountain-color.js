import {Color} from 'three';

const clamp=value=>Math.max(0,Math.min(1,value));
function smooth(low,high,value){const t=clamp((value-low)/(high-low));return t*t*(3-2*t);}

// Visual estimates for the shared Sichuan mountain world, not a surveyed snow
// map. Work only on colour: the DEM, normals and collision surface stay intact.
export function createMountainColoring(runwayHeading){
 const lowland=new Color('#9ba18b'),forest=new Color('#728064');
 const stone=new Color('#8d8278'),darkStone=new Color('#75695f'),snow=new Color('#f2f5fa'),rock=new Color();
 const angle=runwayHeading*Math.PI/180,northX=-Math.sin(angle),northZ=-Math.cos(angle);
 return(color,x,z,altitude,nx,ny,nz)=>{
  const broad=Math.sin(x*.00042+Math.sin(z*.00031))*Math.cos(z*.00035);
  const grain=Math.sin(x*.0021+Math.sin(z*.0018))*Math.cos(z*.0027);
  const up=clamp(ny),north=nx*northX+nz*northZ;
  color.copy(lowland).lerp(forest,smooth(1000,1650,altitude));
  rock.copy(stone).lerp(darkStone,.4+broad*.18+grain*.1);
  // Exposed mountain bodies become warm grey/brown before snow is applied.
  // Steep lower slopes expose rock earlier; low valleys keep their vegetation.
  const elevationRock=smooth(1450+broad*100,2350+broad*100,altitude);
  const slopeRock=smooth(.12,.55,1-up)*smooth(1100,2100,altitude);
  color.lerp(rock,1-(1-elevationRock)*(1-slopeRock));
  // Sheltered high slopes retain snow; steep faces continue to show bare rock.
  // North is transformed into the airport's actual runway coordinate frame.
  const snowLine=2550+broad*220-north*140;
  const retention=.16+.84*smooth(.22,.82,up);
  const snowCover=smooth(snowLine,snowLine+1050,altitude)*retention;
  return color.lerp(snow,snowCover).multiplyScalar(1+grain*.04);
 };
}
