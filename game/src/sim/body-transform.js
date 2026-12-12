// Authored local metres: X right, Y up, Z aft; renderer Euler order YXZ.
export function bodyTransform(s){
 const cr=Math.cos(s.roll),sr=Math.sin(s.roll),cp=Math.cos(s.pitch),sp=Math.sin(s.pitch),cy=Math.cos(s.yaw),sy=Math.sin(s.yaw);
 return{x:s.x,y:s.y,z:s.z,xx:cr*cy+sr*sp*sy,xy:sr*cy-cr*sp*sy,xz:-cp*sy,yx:-sr*cp,yy:cr*cp,yz:-sp,zx:cr*sy-sr*sp*cy,zy:sr*sy+cr*sp*cy,zz:cp*cy};
}
export function bodyPoint(s,p,t=bodyTransform(s)){
 return{x:t.x+p.x*t.xx+p.y*t.xy+p.z*t.xz,y:t.y+p.x*t.yx+p.y*t.yy+p.z*t.yz,z:t.z+p.x*t.zx+p.y*t.zy+p.z*t.zz};
}
export function normalJacobian(s,p){
 const y=-p.x*Math.sin(s.roll)+p.y*Math.cos(s.roll);
 return{pitch:-y*Math.sin(s.pitch)-p.z*Math.cos(s.pitch),roll:(-p.x*Math.cos(s.roll)-p.y*Math.sin(s.roll))*Math.cos(s.pitch)};
}
export function interpolatePose(a,b,t){const p={};for(const k of ['x','y','z','pitch','roll','yaw'])p[k]=a[k]+Math.atan2(Math.sin(b[k]-a[k]),Math.cos(b[k]-a[k]))*t;for(const k of ['x','y','z'])p[k]=a[k]+(b[k]-a[k])*t;return p;}
