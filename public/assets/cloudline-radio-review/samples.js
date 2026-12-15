const samples = [
  {
    "title": "起飞许可",
    "language": "en",
    "actor": "aria",
    "role": "tower",
    "text": "Cloudline three two zero, runway two seven, cleared for takeoff.",
    "reading": "Cloudline TREE TOO ZE-RO, runway TOO SEV-en, cleared for takeoff.",
    "audio": [
      {
        "label": "拼接 · 3 段",
        "file": "ffce827f297134ece179.wav",
        "smoke": true
      },
      {
        "label": "完整回退",
        "file": "5a9976389fdf9f37349c.mp3",
        "smoke": true
      }
    ]
  },
  {
    "title": "起飞复诵",
    "language": "zh",
    "actor": "e",
    "role": "pilot",
    "text": "跑道二七，可以起飞，云际三二零。",
    "reading": "跑道两拐，可以起飞，云际三两洞。",
    "audio": [
      {
        "label": "拼接 · 3 段",
        "file": "978a82514a58bbd11a19.wav",
        "smoke": true
      },
      {
        "label": "完整回退",
        "file": "992352a4694f2fc0623f.mp3",
        "smoke": true
      }
    ]
  },
  {
    "title": "大兴 · 跑道 17L",
    "language": "zh",
    "actor": "j",
    "role": "tower",
    "text": "云际三二零，大兴塔台，跑道一七左，可以起飞。",
    "reading": "云际三两洞，大兴塔台，跑道幺拐左，可以起飞。",
    "audio": [
      {
        "label": "拼接 · 4 段",
        "file": "dcd31fc73dcfc2e9b526.wav",
        "smoke": false
      },
      {
        "label": "完整回退",
        "file": "7217d893297bcdf47a88.mp3",
        "smoke": false
      }
    ]
  },
  {
    "title": "肯尼迪 · 9 号机位",
    "language": "en",
    "actor": "guy",
    "role": "pilot",
    "text": "Kennedy Ground, Cloudline three two zero, stand nine. Request pushback and start.",
    "reading": "Kennedy Ground, Cloudline TREE TOO ZE-RO, stand NIN-er. Request pushback and start.",
    "audio": [
      {
        "label": "拼接 · 4 段",
        "file": "f78133f6d2ec2a82b228.wav",
        "smoke": false
      },
      {
        "label": "完整回退",
        "file": "e8a91c656b6a6091c2fa.mp3",
        "smoke": false
      }
    ]
  },
  {
    "title": "跑道 25R",
    "language": "en",
    "actor": "aria",
    "role": "tower",
    "text": "Cloudline three two zero, cleared for takeoff. runway two five right.",
    "reading": "Cloudline TREE TOO ZE-RO, cleared for takeoff. runway TOO FIFE right.",
    "audio": [
      {
        "label": "拼接 · 3 段",
        "file": "bda61f9447da1bcc370f.wav",
        "smoke": false
      },
      {
        "label": "完整回退",
        "file": "c4f89f31427e855e93f0.mp3",
        "smoke": false
      }
    ]
  },
  {
    "title": "跑道 07L",
    "language": "zh",
    "actor": "h",
    "role": "pilot",
    "text": "云际三二零，已在跑道外等待点停稳。跑道零七左。",
    "reading": "云际三两洞，已在跑道外等待点停稳。跑道洞拐左。",
    "audio": [
      {
        "label": "拼接 · 3 段",
        "file": "175dd4575ee2b93abf37.wav",
        "smoke": false
      },
      {
        "label": "完整回退",
        "file": "8918de426cf8f85ab5ee.mp3",
        "smoke": false
      }
    ]
  },
  {
    "title": "香港 · N24 机位",
    "language": "zh",
    "actor": "xiaoxiao",
    "role": "pilot",
    "text": "香港地面，云际三二零，N二四机位，请求推出开车。",
    "reading": "香港地面，云际三两洞，November两四机位，请求推出开车。",
    "audio": [
      {
        "label": "整句",
        "file": "8476fa393e051a7af197.wav",
        "smoke": false
      }
    ]
  },
  {
    "title": "航线 · FL330",
    "language": "en",
    "actor": "guy",
    "role": "pilot",
    "text": "Cloudline three two zero, request climb to flight level three three zero.",
    "reading": "Cloudline TREE TOO ZE-RO, request climb to flight level TREE TREE ZE-RO.",
    "audio": [
      {
        "label": "拼接 · 2 段",
        "file": "5762934c73e2f72c7d56.wav",
        "smoke": false
      },
      {
        "label": "完整回退",
        "file": "4b0cd76aeffdea26103d.mp3",
        "smoke": false
      }
    ]
  },
  {
    "title": "起落航线 · 1,500 英尺",
    "language": "en",
    "actor": "aria",
    "role": "tower",
    "text": "Roger. Coastal circuit, one thousand five hundred feet. Remain clear of terrain.",
    "reading": "Roger. Coastal circuit, WUN TOU-SAND FIFE HUN-dred feet. Remain clear of terrain.",
    "audio": [
      {
        "label": "拼接 · 4 段",
        "file": "becb8d47a383ac67f9a8.wav",
        "smoke": false
      },
      {
        "label": "完整回退",
        "file": "110306cc5ffe9322aedf.mp3",
        "smoke": false
      }
    ]
  },
  {
    "language": "en",
    "actor": "guy",
    "title": "单发失效",
    "role": "pilot",
    "text": "MAYDAY, MAYDAY, MAYDAY. Tower, Cloudline three two zero. Left engine failure after takeoff. Climbing on one engine. Request priority return.",
    "reading": "MAYDAY, MAYDAY, MAYDAY. Tower, Cloudline TREE TOO ZE-RO. Left engine failure after takeoff. Climbing on WUN engine. Request priority return.",
    "audio": [
      {
        "label": "应急整句",
        "file": "c44fbd17e1ce92d895bc.mp3",
        "smoke": true
      }
    ]
  },
  {
    "language": "zh",
    "actor": "g",
    "title": "单发失效",
    "role": "tower",
    "text": "云际三二零，收到遇险呼叫，优先返场，地面保障待命。",
    "reading": "云际三两洞，收到遇险呼叫，优先返场，地面保障待命。",
    "audio": [
      {
        "label": "应急整句",
        "file": "169be889616919ca0547.mp3",
        "smoke": true
      }
    ]
  },
  {
    "title": "地面救援",
    "language": "zh",
    "actor": "xiaoxiao",
    "role": "field",
    "text": "指挥中心，云际320，已确认坠毁。",
    "reading": "指挥中心，云际三两洞，已确认坠毁。",
    "audio": [
      {
        "label": "现场报告",
        "file": "1d515c83d20161032c56.mp3",
        "smoke": false
      }
    ]
  },
  {
    "title": "地面救援",
    "language": "en",
    "actor": "andrew",
    "role": "field",
    "text": "Dispatch, Cloudline three two zero confirmed down.",
    "reading": "Dispatch, Cloudline TREE TOO ZE-RO confirmed down.",
    "audio": [
      {
        "label": "现场报告",
        "file": "191bb5d2c34c0d3b2377.mp3",
        "smoke": false
      }
    ]
  }
];
