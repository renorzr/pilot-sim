// WGS84 longitude, latitude and AMSL metres for both eras.
export const views={
 overview:[[113.897,22.277,3300],[113.922,22.312,0]],
 terminal:[[113.922,22.324,550],[113.931,22.314,16]],
 gate:[[113.9309,22.3142,40],[113.93155,22.31485,8]],
 satellite:[[113.9281,22.3194,180],[113.9303,22.3173,15]],
 lantau:[[113.889,22.291,1600],[113.94,22.245,650]],
 east:[[114.018,22.331,1400],[113.965,22.276,300]],
 west:[[113.835,22.275,1700],[113.909,22.307,10]]
};
export const editions=['modern','2010','modern-v1','2010-v1'];
export const galleryViews=editions.flatMap(edition=>
 (edition.endsWith('-v1')?['terminal']:Object.keys(views)).flatMap(shot=>
  (shot==='lantau'?['lit','unlit','wireframe']:['lit']).map(mode=>({
   edition,shot,mode,file:`${edition}-${shot}${mode==='lit'?'':'-'+mode}.png`
  }))));
