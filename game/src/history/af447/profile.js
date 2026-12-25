// All numeric starting states are authored game presets, not FDR samples.
export const AF447_REVISION=2;
export const AF447_PRESETS=Object.freeze({
 guided:{altitudeFt:35000,iasKt:275,pitchDeg:null,verticalSpeed:0,rollDeg:3,sensorAge:0},
 challenge:{altitudeFt:34858.65208900027,iasKt:139.5917855752962,pitchDeg:18.534612350871,verticalSpeed:-73.75800339822213,rollDeg:6,sensorAge:57},
});
export const AF447_STABLE_SECONDS=20;
export const AF447_FACT='2009年6月1日，法航447航班坠入大西洋，228人遇难。玩家挽救是改变结局的模拟，不代表真实航班在任意时刻都能改出。';
export const AF447_SOURCE='https://bea.aero/fileadmin/documents/docspa/2009/f-cp090601.en/pdf/f-cp090601.en.pdf';

// Generated from v1 challenge by 1500 force-integrated 0.01 s steps.
// Constant aft stick 0.12, neutral roll, THR LK 0.78; no state splicing.
export const AF447_CHALLENGE_SNAPSHOT={
  "x": 47.36932739445043,
  "y": 10624.916816729945,
  "z": -2155.045168201538,
  "pitch": 0.32349001110350545,
  "roll": 0.10471975511965978,
  "yaw": 0.030438433215607866,
  "pitchRate": 0.007514700818515937,
  "rollRate": 0,
  "yawRate": 0.0014172641133349568,
  "velocity": {
    "x": 3.130405187890618,
    "y": -73.75800339822213,
    "z": -90.71383661150044
  },
  "stickPitch": 0.11999999999999997,
  "stickRoll": 0,
  "controls": {
    "rudder": 0,
    "rudderApplied": 0.00373554853424974,
    "rudderTrim": 0,
    "rudderAssist": true,
    "pitchCommand": 0.007799999999999998,
    "rollCommand": 0
  },
  "engines": [
    {
      "id": 0,
      "side": "left",
      "status": "running",
      "health": 1,
      "lever": null,
      "command": 0.78,
      "spool": 0.78,
      "n1": 81.94,
      "thrustN": 98886.01129239911,
      "maxThrustN": 126776.93755435784
    },
    {
      "id": 1,
      "side": "right",
      "status": "running",
      "health": 1,
      "lever": null,
      "command": 0.78,
      "spool": 0.78,
      "n1": 81.94,
      "thrustN": 98886.01129239911,
      "maxThrustN": 126776.93755435784
    }
  ],
  "propulsion": {
    "availableThrustN": 253553.87510871567,
    "asymmetricMoment": 0,
    "limited": false
  },
  "throttle": 0.78,
  "totalThrustN": 197772.02258479822,
  "thrust": 0.32635647291220826,
  "flightEnvelope": {
    "revision": 0,
    "conditions": [],
    "timers": {
      "overspeed": {
        "on": 0,
        "off": 14.999999999999725,
        "active": false
      },
      "sink": {
        "on": 0,
        "off": 14.999999999999725,
        "active": false
      },
      "bank": {
        "on": 0,
        "off": 14.999999999999725,
        "active": false
      },
      "pitch": {
        "on": 0,
        "off": 14.999999999999725,
        "active": false
      },
      "load": {
        "on": 0,
        "off": 14.999999999999725,
        "active": false
      }
    },
    "exposure": {
      "structure": [0, 0, 0, 0, 0],
      "flaps": [0, 0, 0, 0, 0],
      "gear": [0, 0, 0, 0, 0],
      "positiveLoad": 0,
      "negativeLoad": 0
    },
    "damage": {
      "structure": 0,
      "flaps": 0,
      "gear": 0
    },
    "damageIncreasing": false,
    "flapJam": null,
    "gearJam": null
  }
};
export const AF447_CHALLENGE_OFFSET=15;
