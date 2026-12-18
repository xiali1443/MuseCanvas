/** Project-original set of simple 24px monoline glyphs.
 * Static author-defined SVG geometry only, never arbitrary product/user-generated SVG.
 */
export type IconNode = Readonly<{ tag: 'path'|'circle'|'rect'|'ellipse'; attrs: Readonly<Record<string, string>> }>

export const ICONS = {
  "plus": [
    {
      "tag": "path",
      "attrs": {
        "d": "M12 5v14M5 12h14"
      }
    }
  ],
  "arrow": [
    {
      "tag": "path",
      "attrs": {
        "d": "M4 12h16m-6-6 6 6-6 6"
      }
    }
  ],
  "chev": [
    {
      "tag": "path",
      "attrs": {
        "d": "m8 10 4 4 4-4"
      }
    }
  ],
  "left": [
    {
      "tag": "path",
      "attrs": {
        "d": "m15 6-6 6 6 6"
      }
    }
  ],
  "right": [
    {
      "tag": "path",
      "attrs": {
        "d": "m9 6 6 6-6 6"
      }
    }
  ],
  "play": [
    {
      "tag": "path",
      "attrs": {
        "d": "m9 5 12 7-12 7z",
        "fill": "currentColor",
        "stroke": "none"
      }
    }
  ],
  "pause": [
    {
      "tag": "path",
      "attrs": {
        "d": "M9 5v14m6-14v14"
      }
    }
  ],
  "loop": [
    {
      "tag": "path",
      "attrs": {
        "d": "m17 4 4 4-4 4M3 11V8h18M7 20l-4-4 4-4m14 1v3H3"
      }
    }
  ],
  "skip": [
    {
      "tag": "path",
      "attrs": {
        "d": "M17 5v14M7 6l9 6-9 6z"
      }
    }
  ],
  "undo": [
    {
      "tag": "path",
      "attrs": {
        "d": "M5 11h9a5 5 0 0 1 0 10M9 6l-5 5 5 5"
      }
    }
  ],
  "redo": [
    {
      "tag": "path",
      "attrs": {
        "d": "M19 11h-9a5 5 0 0 0 0 10m5-15 5 5-5 5"
      }
    }
  ],
  "export": [
    {
      "tag": "path",
      "attrs": {
        "d": "M12 16V3m-4 4 4-4 4 4M4 13v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7"
      }
    }
  ],
  "expand": [
    {
      "tag": "path",
      "attrs": {
        "d": "M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4"
      }
    }
  ],
  "grid": [
    {
      "tag": "rect",
      "attrs": {
        "x": "4",
        "y": "4",
        "width": "6",
        "height": "6",
        "rx": "1"
      }
    },
    {
      "tag": "rect",
      "attrs": {
        "x": "14",
        "y": "4",
        "width": "6",
        "height": "6",
        "rx": "1"
      }
    },
    {
      "tag": "rect",
      "attrs": {
        "x": "4",
        "y": "14",
        "width": "6",
        "height": "6",
        "rx": "1"
      }
    },
    {
      "tag": "rect",
      "attrs": {
        "x": "14",
        "y": "14",
        "width": "6",
        "height": "6",
        "rx": "1"
      }
    }
  ],
  "folder": [
    {
      "tag": "path",
      "attrs": {
        "d": "M3 6h7l3 3h8v11H3z"
      }
    }
  ],
  "image": [
    {
      "tag": "rect",
      "attrs": {
        "x": "3",
        "y": "4",
        "width": "18",
        "height": "16",
        "rx": "2"
      }
    },
    {
      "tag": "circle",
      "attrs": {
        "cx": "8",
        "cy": "9",
        "r": "1.7"
      }
    },
    {
      "tag": "path",
      "attrs": {
        "d": "m4 18 6-6 3 3 3-3 4 5"
      }
    }
  ],
  "music": [
    {
      "tag": "path",
      "attrs": {
        "d": "M9 18V5l11-2v13M9 8l11-2"
      }
    },
    {
      "tag": "ellipse",
      "attrs": {
        "cx": "6",
        "cy": "18",
        "rx": "3",
        "ry": "2"
      }
    },
    {
      "tag": "ellipse",
      "attrs": {
        "cx": "17",
        "cy": "16",
        "rx": "3",
        "ry": "2"
      }
    }
  ],
  "type": [
    {
      "tag": "path",
      "attrs": {
        "d": "M4 6h16M12 6v14m-4 0h8M4 6v4m16-4v4"
      }
    }
  ],
  "layers": [
    {
      "tag": "path",
      "attrs": {
        "d": "m12 3 9 5-9 5-9-5 9-5zm-9 9 9 5 9-5M3 16l9 5 9-5"
      }
    }
  ],
  "spark": [
    {
      "tag": "path",
      "attrs": {
        "d": "m12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5L12 2z"
      }
    }
  ],
  "wand": [
    {
      "tag": "path",
      "attrs": {
        "d": "M4 20 15 9l4 4L8 24l-4-4",
        "transform": "translate(0 -2)"
      }
    },
    {
      "tag": "path",
      "attrs": {
        "d": "M17 2v4m-2-2h4M6 3v6M3 6h6"
      }
    }
  ],
  "eye": [
    {
      "tag": "path",
      "attrs": {
        "d": "M2 12q10-12 20 0-10 12-20 0Z"
      }
    },
    {
      "tag": "circle",
      "attrs": {
        "cx": "12",
        "cy": "12",
        "r": "3"
      }
    }
  ],
  "eyeoff": [
    {
      "tag": "path",
      "attrs": {
        "d": "M3 4l18 16M2 12q4-4 7-5m4-1q5 .2 9 6l-4 4m-4 2Q8 20 2 12"
      }
    }
  ],
  "lock": [
    {
      "tag": "rect",
      "attrs": {
        "x": "5",
        "y": "11",
        "width": "14",
        "height": "10",
        "rx": "2"
      }
    },
    {
      "tag": "path",
      "attrs": {
        "d": "M8 11V8a4 4 0 0 1 8 0v3"
      }
    }
  ],
  "unlock": [
    {
      "tag": "rect",
      "attrs": {
        "x": "5",
        "y": "11",
        "width": "14",
        "height": "10",
        "rx": "2"
      }
    },
    {
      "tag": "path",
      "attrs": {
        "d": "M8 11V8a4 4 0 0 1 8 0"
      }
    }
  ],
  "dots": [
    {
      "tag": "circle",
      "attrs": {
        "cx": "5",
        "cy": "12",
        "r": "1"
      }
    },
    {
      "tag": "circle",
      "attrs": {
        "cx": "12",
        "cy": "12",
        "r": "1"
      }
    },
    {
      "tag": "circle",
      "attrs": {
        "cx": "19",
        "cy": "12",
        "r": "1"
      }
    }
  ],
  "search": [
    {
      "tag": "circle",
      "attrs": {
        "cx": "10.5",
        "cy": "10.5",
        "r": "6.5"
      }
    },
    {
      "tag": "path",
      "attrs": {
        "d": "m16 16 5 5"
      }
    }
  ],
  "volume": [
    {
      "tag": "path",
      "attrs": {
        "d": "M3 9h5l5-5v16l-5-5H3zM17 8q5 4 0 8m2-11q9 7 0 14"
      }
    }
  ],
  "key": [
    {
      "tag": "path",
      "attrs": {
        "d": "m12 3 9 9-9 9-9-9Z"
      }
    }
  ],
  "move": [
    {
      "tag": "path",
      "attrs": {
        "d": "M12 3v18M3 12h18m-12-6 3-3 3 3m-9 3-3 3 3 3m12-6 3 3-3 3m-9 3 3 3 3-3"
      }
    }
  ],
  "hand": [
    {
      "tag": "path",
      "attrs": {
        "d": "M7 13V5a2 2 0 0 1 4 0v7-8a2 2 0 0 1 4 0v8-5a2 2 0 0 1 4 0v8q0 7-7 7-6 0-9-9 1-3 4 0z"
      }
    }
  ],
  "target": [
    {
      "tag": "circle",
      "attrs": {
        "cx": "12",
        "cy": "12",
        "r": "7"
      }
    },
    {
      "tag": "path",
      "attrs": {
        "d": "M12 2v4m0 12v4M2 12h4m12 0h4"
      }
    },
    {
      "tag": "circle",
      "attrs": {
        "cx": "12",
        "cy": "12",
        "r": "2"
      }
    }
  ],
  "check": [
    {
      "tag": "path",
      "attrs": {
        "d": "m4 12 5 5L20 6"
      }
    }
  ],
  "upload": [
    {
      "tag": "path",
      "attrs": {
        "d": "M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5"
      }
    }
  ],
  "scissors": [
    {
      "tag": "circle",
      "attrs": {
        "cx": "6",
        "cy": "6",
        "r": "3"
      }
    },
    {
      "tag": "circle",
      "attrs": {
        "cx": "6",
        "cy": "18",
        "r": "3"
      }
    },
    {
      "tag": "path",
      "attrs": {
        "d": "m8 8 12 12M8 16 20 4"
      }
    }
  ],
  "sliders": [
    {
      "tag": "path",
      "attrs": {
        "d": "M6 3v7m0 4v7M12 3v3m0 4v11m6-18v11m0 4v3M3 10h6m0-4h6m0 8h6"
      }
    }
  ],
  "clock": [
    {
      "tag": "circle",
      "attrs": {
        "cx": "12",
        "cy": "12",
        "r": "9"
      }
    },
    {
      "tag": "path",
      "attrs": {
        "d": "M12 6v7h5"
      }
    }
  ],
  "home": [
    {
      "tag": "path",
      "attrs": {
        "d": "M3 10 12 3l9 7v11h-5v-7H8v7H3Z"
      }
    }
  ],
  "close": [
    {
      "tag": "path",
      "attrs": {
        "d": "m6 6 12 12M18 6 6 18"
      }
    }
  ],
  "info": [
    {
      "tag": "circle",
      "attrs": {
        "cx": "12",
        "cy": "12",
        "r": "9"
      }
    },
    {
      "tag": "path",
      "attrs": {
        "d": "M12 11v6m0-10h.01"
      }
    }
  ],
  "file": [
    {
      "tag": "path",
      "attrs": {
        "d": "M5 3h9l5 5v13H5Z M14 3v5h5"
      }
    }
  ],
  "layout": [
    {
      "tag": "rect",
      "attrs": {
        "x": "3",
        "y": "4",
        "width": "18",
        "height": "16",
        "rx": "1"
      }
    },
    {
      "tag": "path",
      "attrs": {
        "d": "M3 9h18M8 9v11"
      }
    }
  ],
  "link": [
    {
      "tag": "path",
      "attrs": {
        "d": "M10 7 8 5a4 4 0 0 0-5 5l3 3a4 4 0 0 0 5 0m2 4 2 2a4 4 0 0 0 5-5l-3-3a4 4 0 0 0-5 0M8 16l8-8"
      }
    }
  ],
  "download": [
    {
      "tag": "path",
      "attrs": {
        "d": "M12 3v13m-5-5 5 5 5-5M4 17v4h16v-4"
      }
    }
  ],
  "edit": [
    {
      "tag": "path",
      "attrs": {
        "d": "M4 17 16 5l3 3L7 20 3 21zM14 7l3 3"
      }
    }
  ],
  "delete": [
    {
      "tag": "path",
      "attrs": {
        "d": "M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"
      }
    }
  ],
  "copy": [
    {
      "tag": "rect",
      "attrs": {
        "x": "8",
        "y": "8",
        "width": "12",
        "height": "13",
        "rx": "2"
      }
    },
    {
      "tag": "path",
      "attrs": {
        "d": "M16 5V3H3v14h2"
      }
    }
  ],
  "alert": [
    {
      "tag": "path",
      "attrs": {
        "d": "m12 3 10 18H2zM12 9v5m0 3h.01"
      }
    }
  ],
  "menu": [
    {
      "tag": "path",
      "attrs": {
        "d": "M4 6h16M4 12h16M4 18h16"
      }
    }
  ],
  "wave": [
    {
      "tag": "path",
      "attrs": {
        "d": "M3 12h2l3-6 4 12 4-12 3 6h2"
      }
    }
  ],
  "refresh": [
    {
      "tag": "path",
      "attrs": {
        "d": "M4 10a8 8 0 1 1 2 8M4 4v6h6"
      }
    }
  ],
  "settings": [
    {
      "tag": "circle",
      "attrs": {
        "cx": "12",
        "cy": "12",
        "r": "3"
      }
    },
    {
      "tag": "path",
      "attrs": {
        "d": "m10 3-.5 3-2 1.1L4.4 6l-2 3.5 2.5 2v2.3L2.7 16l2 3.5 3-1 1.9 1 .5 3h4l.5-3 1.9-1 3 1 2-3.5-2.2-2.2v-2.3l2.5-2-2-3.5-3.1 1.1-2-1.1-.5-3Z"
      }
    }
  ],
  "mute": [
    {
      "tag": "path",
      "attrs": {
        "d": "M3 9h5l5-5v16l-5-5H3zm14 0 4 6m0-6-4 6"
      }
    }
  ],
  "sliders-horizontal": [
    {
      "tag": "path",
      "attrs": {
        "d": "M3 6h7m4 0h7M3 12h12m4 0h2M3 18h3m4 0h11"
      }
    },
    {
      "tag": "circle",
      "attrs": {
        "cx": "12",
        "cy": "6",
        "r": "2"
      }
    },
    {
      "tag": "circle",
      "attrs": {
        "cx": "17",
        "cy": "12",
        "r": "2"
      }
    },
    {
      "tag": "circle",
      "attrs": {
        "cx": "8",
        "cy": "18",
        "r": "2"
      }
    }
  ],
  "minus": [
    {
      "tag": "path",
      "attrs": {
        "d": "M5 12h14"
      }
    }
  ],
  "zoom-in": [
    {
      "tag": "circle",
      "attrs": {
        "cx": "10.5",
        "cy": "10.5",
        "r": "6.5"
      }
    },
    {
      "tag": "path",
      "attrs": {
        "d": "m16 16 5 5M8 10.5h5m-2.5-2.5v5"
      }
    }
  ],
  "zoom-out": [
    {
      "tag": "circle",
      "attrs": {
        "cx": "10.5",
        "cy": "10.5",
        "r": "6.5"
      }
    },
    {
      "tag": "path",
      "attrs": {
        "d": "m16 16 5 5M8 10.5h5"
      }
    }
  ]
} as const satisfies Readonly<Record<string, readonly IconNode[]>>
export type IconName = keyof typeof ICONS
