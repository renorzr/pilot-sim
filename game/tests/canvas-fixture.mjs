// Texture drawing is outside these geometry-only Node tests. Actual sign
// lettering and arrows are covered by the browser rendering fixture.
export const canvasDocument=()=>({createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},fillText(){},strokeRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){}})})});
