import*as THREE from'three';
export function buildRunwayExitSigns(group,records,heightAt,{atlas=false}={}){
 const geometry=new THREE.PlaneGeometry(1,1),backing=new THREE.BoxGeometry(1,1,.13),support=new THREE.BoxGeometry(.1,.55,.1),frameMaterial=new THREE.MeshStandardMaterial({color:'#2b2d29',roughness:.9}),materials=new Map();
 function material(sign){const key=[sign.label,sign.side,sign.arrow].join(':');if(materials.has(key))return materials.get(key);const canvas=document.createElement('canvas');canvas.width=512;canvas.height=160;const c=canvas.getContext('2d');c.fillStyle='#edc83e';c.fillRect(0,0,512,160);c.strokeStyle='#181b17';c.lineWidth=7;c.strokeRect(6,6,500,148);c.fillStyle='#151a15';c.font='bold 83px Arial, sans-serif';c.textBaseline='middle';c.textAlign='center';const left=sign.side<0;c.fillText(sign.label,left?300:210,85,330);
  const x=left?85:427,from={x:x+(left?29:-29),y:sign.arrow==='ahead'?110:sign.arrow==='back'?50:80},to={x:x+(left?-29:29),y:sign.arrow==='ahead'?50:sign.arrow==='back'?110:80},angle=Math.atan2(to.y-from.y,to.x-from.x);c.strokeStyle='#151a15';c.lineWidth=12;c.lineCap='square';c.beginPath();c.moveTo(from.x,from.y);c.lineTo(to.x,to.y);c.moveTo(to.x-Math.cos(angle-.65)*30,to.y-Math.sin(angle-.65)*30);c.lineTo(to.x,to.y);c.lineTo(to.x-Math.cos(angle+.65)*30,to.y-Math.sin(angle+.65)*30);c.stroke();const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;const value=new THREE.MeshBasicMaterial({map:texture,toneMapped:false});materials.set(key,value);return value;
 }
 const root=new THREE.Group();root.name='runway-exit-signs';group.add(root);
 let atlasMaterial=null,atlasLocations=null;
 if(atlas&&records.length){
  for(const sign of records)material(sign);
  const entries=[...materials.entries()],columns=4,rows=Math.ceil(entries.length/columns),canvas=document.createElement('canvas');canvas.width=columns*512;canvas.height=rows*160;const context=canvas.getContext('2d');atlasLocations=new Map();
  entries.forEach(([key,value],i)=>{const x=i%columns,y=Math.floor(i/columns);context.drawImage(value.map.image,x*512,y*160);atlasLocations.set(key,{x:x/columns,y:1-(y+1)/rows,width:1/columns,height:1/rows});value.map.dispose();value.dispose();});
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;atlasMaterial=new THREE.MeshBasicMaterial({map:texture,toneMapped:false});
 }
 for(const sign of records){const node=new THREE.Group();node.name='runway-exit-'+sign.runwayId+'-'+sign.label;node.position.set(sign.x,heightAt(sign.x,sign.z)+.55+sign.height/2,sign.z);node.rotation.y=sign.rotation;node.userData.exitSign=sign;const box=new THREE.Mesh(backing,frameMaterial);box.scale.set(sign.width+.12,sign.height+.1,1);node.add(box);let faceGeometry=geometry;if(atlasMaterial){faceGeometry=geometry.clone();const uv=faceGeometry.getAttribute('uv'),tile=atlasLocations.get([sign.label,sign.side,sign.arrow].join(':'));for(let i=0;i<uv.count;i++)uv.setXY(i,tile.x+uv.getX(i)*tile.width,tile.y+uv.getY(i)*tile.height);}const face=new THREE.Mesh(faceGeometry,atlasMaterial||material(sign));face.scale.set(sign.width,sign.height,1);face.position.z=.075;node.add(face);for(const x of[-sign.width*.32,sign.width*.32]){const leg=new THREE.Mesh(support,frameMaterial);leg.position.set(x,-sign.height/2-.275,0);node.add(leg);}root.add(node);}
 return root;
}
