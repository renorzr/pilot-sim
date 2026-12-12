// One continuous input map for the application and isolated contact QA scene.
export function flightInput(keys,touch={},stick=null){
 return{pitch:(keys.has('ArrowDown')||touch.down?1:0)-(keys.has('ArrowUp')||touch.up?1:0),steer:(keys.has('ArrowRight')||touch.right?1:0)-(keys.has('ArrowLeft')||touch.left?1:0),throttle:(keys.has('KeyW')?1:0)-(keys.has('KeyS')?1:0),brake:keys.has('Space')||touch.brake,precision:keys.has('ShiftLeft')||keys.has('ShiftRight'),rudder:(keys.has('KeyE')?1:0)-(keys.has('KeyQ')?1:0),stick};
}
