// One source/cache region; airport mission and runway frames remain distinct.
export const SHANGHAI_REGION=Object.freeze({
  "id": "shanghai",
  "revision": 3,
  // Keep SHA (44 km from the PVG origin) inside the opaque district.
  "cityFadeStart": 0.82,
  "extent": 60000,
  "sourceAirportId": "pudong",
  "frame": {
    "threshold": [
      121.78316497802734,
      31.15483283996582
    ],
    "heading": 162.1104723497621
  },
  "buildingManifestPath": "assets/cities/pudong/buildings-v1.json",
  "imageryManifestPath": "assets/cities/pudong/imagery-v1.json",
  "woodlandSourcePath": "assets/cities/pudong/woodlands-v1.json",
  "trafficManifestPath": "assets/cities/pudong/traffic-v1.json",
  "regionalTrafficManifestPath": "assets/cities/pudong/traffic-region-v1.json",
  "trafficTilePrefixes": [
    "assets/cities/pudong/traffic-region-v1/"
  ]
});
