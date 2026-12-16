/*
  KVS wordmark for After Effects.

  This is not an .aep. In After Effects choose File > Scripts > Run Script File
  and open this file. The dialog uses the same timing as the browser wordmark
  page. Create builds a comp with the K, V, and S outlines and the keyframes.

  The poses are the three frames from the identity motion test:
  frame 1 is the small word, frame 2 is the large word, frame 3 keeps V up
  and drops K and S.
*/

(function () {
  var LETTERS = {
    K: {
      d: "M101.325 0V1007.74L472.56 587.807H609.537L238.218 1007.77L729.565 1501.21C728.9 1501.21 592.701 1501.24 592.701 1501.24L101.325 1007.77V1500.98H0V0H101.325Z",
      vb: [730, 1502],
      frames: [
        { x: 0.02837, y: 0.02128, w: 0.07701, h: 0.11557 },
        { x: 0.03073, y: 0.0222, w: 0.19612, h: 0.29433 },
        { x: 0.0343, y: 0.55398, w: 0.28356, h: 0.42555 }
      ]
    },
    V: {
      d: "M659.478 1549.56L1318.93 0H1207.13L659.478 1311.74L111.823 0H0L659.478 1549.56Z",
      vb: [1319, 1550],
      frames: [
        { x: 0.43261, y: 0.02144, w: 0.13922, h: 0.11929 },
        { x: 0.23442, y: 0.01379, w: 0.54127, h: 0.46379 },
        { x: 0.24459, y: 0.02456, w: 0.51263, h: 0.43925 }
      ]
    },
    S: {
      d: "M338.327 165.386C394.889 115.784 472.277 91.9877 562.341 97.4487C610.329 100.363 625.213 102.712 667.995 121.556V28.9741C624.081 7.8092 603.454 4.32887 545.477 0.848547C430.4 -6.0838 332.979 29.8512 262.863 94.3079C192.804 158.765 147.928 253.752 141.42 369.31C135.11 482.123 166.546 586.137 245.15 702.77L368.631 880.578L374.46 888.953C433.427 975.48 459.855 1057.25 454.536 1152.07C449.867 1234.61 418.799 1306.2 364.415 1355.66C310.031 1405.09 235.7 1428.2 149.824 1423.03C108.937 1420.56 89.7527 1415.9 46.8853 1401.55C28.2104 1395.33 16.7791 1390.12 0 1381.97V1477.64C15.8737 1485.73 26.06 1490.57 45.6403 1497.19C88.3379 1511.65 111.229 1517.53 160.349 1520.5C275.738 1527.46 371.376 1492.83 439.482 1429.82C507.618 1366.8 551.447 1267.74 557.842 1154.93C564.208 1042.12 532.715 938.074 454.054 821.412L330.602 643.718C267.56 554.106 239.265 470.069 244.726 372.224C249.48 287.819 281.566 215.214 338.327 165.386Z",
      vb: [668, 1522],
      frames: [
        { x: 0.89596, y: 0.02069, w: 0.07051, h: 0.11712 },
        { x: 0.79194, y: 0.02069, w: 0.17957, h: 0.29828 },
        { x: 0.7061, y: 0.54881, w: 0.25963, h: 0.43126 }
      ]
    }
  };

  var DRAW = ["V", "S", "K"];
  var RATIOS = {
    poster: { w: 9474, h: 12990 },
    "9:16": { w: 9, h: 16 },
    "3:4": { w: 3, h: 4 },
    "4:5": { w: 4, h: 5 },
    "1:1": { w: 1, h: 1 },
    "4:3": { w: 4, h: 3 },
    "16:9": { w: 16, h: 9 }
  };
  var RATIO_IDS = ["poster", "9:16", "3:4", "4:5", "1:1", "4:3", "16:9"];
  var FLOW_IDS = ["full", "grow", "split", "settle"];
  var EASE_IDS = ["linear", "easeIn", "easeOut", "easeInOut", "easeOutExpo", "custom"];

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function even(value) {
    return Math.max(2, Math.round(value / 2) * 2);
  }

  function cubicBezier(x1, y1, x2, y2) {
    function sample(t, a, b) {
      return ((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t * t + 3 * a * t;
    }
    function slope(t, a, b) {
      return 3 * (1 - 3 * b + 3 * a) * t * t + 2 * (3 * b - 6 * a) * t + 3 * a;
    }
    return function (x) {
      var t;
      var i;
      var dx;
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      t = x;
      for (i = 0; i < 8; i += 1) {
        dx = slope(t, x1, x2);
        if (Math.abs(dx) < 1e-6) break;
        t = clamp(t - (sample(t, x1, x2) - x) / dx, 0, 1);
      }
      return sample(t, y1, y2);
    };
  }

  function easeOf(settings) {
    if (settings.ease === "easeIn") return function (t) { return t * t * t; };
    if (settings.ease === "easeOut") return function (t) { return 1 - Math.pow(1 - t, 3); };
    if (settings.ease === "easeInOut") {
      return function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
    }
    if (settings.ease === "easeOutExpo") return function (t) { return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t); };
    if (settings.ease === "custom") return cubicBezier(settings.bezier[0], settings.bezier[1], settings.bezier[2], settings.bezier[3]);
    return function (t) { return t; };
  }

  function maxLag(settings) {
    return Math.max(settings.lag.K, settings.lag.V, settings.lag.S);
  }

  function segmentsFor(settings) {
    var pairs;
    var lag;
    var out;
    var i;
    var pair;
    var grow;
    var back;
    var duration;
    if (settings.flow === "grow") pairs = [[0, 1]];
    else if (settings.flow === "split") pairs = [[1, 2]];
    else if (settings.flow === "settle") pairs = [[2, 0]];
    else pairs = [[0, 1], [1, 2]];
    if (settings.returnStep && settings.flow === "full") pairs.push([2, 0]);
    lag = maxLag(settings);
    out = [];
    for (i = 0; i < pairs.length; i += 1) {
      pair = pairs[i];
      grow = pair[0] === 0 && pair[1] === 1;
      back = pair[0] === 2;
      duration = back ? settings.grow : grow ? settings.grow : settings.split;
      out.push({ from: pair[0], to: pair[1], duration: Math.max(0.05, duration), lag: lag });
    }
    return out;
  }

  function totalTime(settings) {
    var list = segmentsFor(settings);
    var sum = 0;
    var i;
    for (i = 0; i < list.length; i += 1) sum += list[i].duration + list[i].lag;
    return sum + Math.max(0, settings.hold);
  }

  function opacityOf(settings, index) {
    return clamp(settings.op[index] / 100, 0, 1);
  }

  function sampleLetter(settings, name, time) {
    var letter = LETTERS[name];
    var list = segmentsFor(settings);
    var cursor = 0;
    var ease = easeOf(settings);
    var fade = Math.max(0.01, settings.fade);
    var pose;
    var i;
    var segment;
    var span;
    var local;
    var start;
    var end;
    var moved;
    var faded;
    var fromFrame = list.length ? list[0].from : 0;
    pose = {
      x: letter.frames[fromFrame].x,
      y: letter.frames[fromFrame].y,
      w: letter.frames[fromFrame].w,
      h: letter.frames[fromFrame].h,
      opacity: opacityOf(settings, fromFrame)
    };
    for (i = 0; i < list.length; i += 1) {
      segment = list[i];
      span = segment.duration + segment.lag;
      if (time < cursor + span || (i === list.length - 1 && time >= cursor)) {
        local = time - cursor - settings.lag[name];
        start = letter.frames[segment.from];
        end = letter.frames[segment.to];
        moved = ease(clamp(local / segment.duration, 0, 1));
        faded = ease(clamp(local / fade, 0, 1));
        if (local < 0) {
          moved = 0;
          faded = 0;
        }
        pose = {
          x: settings.position ? lerp(start.x, end.x, moved) : start.x,
          y: settings.position ? lerp(start.y, end.y, moved) : start.y,
          w: settings.scale ? lerp(start.w, end.w, moved) : start.w,
          h: settings.scale ? lerp(start.h, end.h, moved) : start.h,
          opacity: settings.opacity ? lerp(opacityOf(settings, segment.from), opacityOf(settings, segment.to), faded) : opacityOf(settings, 0)
        };
        if (time <= cursor + span) return pose;
      }
      cursor += span;
      pose = {
        x: letter.frames[segment.to].x,
        y: letter.frames[segment.to].y,
        w: letter.frames[segment.to].w,
        h: letter.frames[segment.to].h,
        opacity: opacityOf(settings, segment.to)
      };
    }
    return pose;
  }

  function compSize(settings) {
    var ratio = RATIOS[settings.ratio] || RATIOS.poster;
    var longSide = Math.max(ratio.w, ratio.h);
    var scale = settings.edge / longSide;
    return { width: even(ratio.w * scale), height: even(ratio.h * scale) };
  }

  function tokenizePath(d) {
    var tokens = [];
    var i = 0;
    var c;
    var start;
    var dot;
    var ch;
    while (i < d.length) {
      c = d.charAt(i);
      if (c === " " || c === "," || c === "\n" || c === "\r" || c === "\t") {
        i += 1;
        continue;
      }
      if (/[MLHVCSZmlhvcsz]/.test(c)) {
        tokens.push(c);
        i += 1;
        continue;
      }
      start = i;
      if (c === "-" || c === "+") i += 1;
      dot = false;
      while (i < d.length) {
        ch = d.charAt(i);
        if (ch >= "0" && ch <= "9") {
          i += 1;
          continue;
        }
        if (ch === "." && !dot) {
          dot = true;
          i += 1;
          continue;
        }
        break;
      }
      tokens.push(parseFloat(d.substring(start, i)));
    }
    return tokens;
  }

  function parseSvgPath(d) {
    var tokens = tokenizePath(d);
    var i = 0;
    var cmd = "";
    var cx = 0;
    var cy = 0;
    var verts = [];
    var ins = [];
    var outs = [];
    var x1;
    var y1;
    var x2;
    var y2;
    var x;
    var y;
    var prev;
    function add(px, py, inT) {
      verts.push([px, py]);
      ins.push(inT || [0, 0]);
      outs.push([0, 0]);
    }
    while (i < tokens.length) {
      if (typeof tokens[i] === "string") {
        cmd = String(tokens[i]).toUpperCase();
        i += 1;
      }
      if (cmd === "Z") break;
      if (i >= tokens.length) break;
      if (cmd === "M") {
        cx = tokens[i];
        i += 1;
        cy = tokens[i];
        i += 1;
        add(cx, cy);
        cmd = "L";
      } else if (cmd === "L") {
        cx = tokens[i];
        i += 1;
        cy = tokens[i];
        i += 1;
        add(cx, cy);
      } else if (cmd === "H") {
        cx = tokens[i];
        i += 1;
        add(cx, cy);
      } else if (cmd === "V") {
        cy = tokens[i];
        i += 1;
        add(cx, cy);
      } else if (cmd === "C") {
        x1 = tokens[i];
        i += 1;
        y1 = tokens[i];
        i += 1;
        x2 = tokens[i];
        i += 1;
        y2 = tokens[i];
        i += 1;
        x = tokens[i];
        i += 1;
        y = tokens[i];
        i += 1;
        prev = verts.length - 1;
        outs[prev] = [x1 - verts[prev][0], y1 - verts[prev][1]];
        cx = x;
        cy = y;
        add(x, y, [x2 - x, y2 - y]);
      } else {
        throw new Error("Bad path command " + cmd);
      }
    }
    return { vertices: verts, inTangents: ins, outTangents: outs, closed: true };
  }

  function hexColor(hex) {
    var clean = String(hex).replace(/#/g, "");
    var n;
    if (clean.length === 3) {
      clean = clean.charAt(0) + clean.charAt(0) + clean.charAt(1) + clean.charAt(1) + clean.charAt(2) + clean.charAt(2);
    }
    n = parseInt(clean, 16);
    if (isNaN(n)) n = 0;
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  function makeShape(parsed) {
    var shape = new Shape();
    shape.vertices = parsed.vertices;
    shape.inTangents = parsed.inTangents;
    shape.outTangents = parsed.outTangents;
    shape.closed = true;
    return shape;
  }

  function setLinear(prop, spatial) {
    var i;
    for (i = 1; i <= prop.numKeys; i += 1) {
      prop.setInterpolationTypeAtKey(i, KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.LINEAR);
      if (spatial) prop.setSpatialTangentsAtKey(i, [0, 0], [0, 0]);
    }
  }

  function addLetter(comp, name, settings, fill) {
    var letter = LETTERS[name];
    var parsed = parseSvgPath(letter.d);
    var layer = comp.layers.addShape();
    var root = layer.property("ADBE Root Vectors Group");
    var group = root.addProperty("ADBE Vector Group");
    var contents = group.property("ADBE Vectors Group");
    var pathGroup = contents.addProperty("ADBE Vector Shape - Group");
    var fillGroup = contents.addProperty("ADBE Vector Graphic - Fill");
    var transform = group.property("ADBE Vector Transform Group");
    var position = transform.property("ADBE Vector Position");
    var scale = transform.property("ADBE Vector Scale");
    var opacity = layer.property("ADBE Transform Group").property("ADBE Opacity");
    var total = totalTime(settings);
    var frames = Math.max(1, Math.round(total * settings.fps));
    var f;
    var time;
    var pose;
    layer.name = name;
    layer.property("ADBE Transform Group").property("ADBE Anchor Point").setValue([0, 0]);
    layer.property("ADBE Transform Group").property("ADBE Position").setValue([0, 0]);
    group.name = name;
    pathGroup.property("ADBE Vector Shape").setValue(makeShape(parsed));
    fillGroup.property("ADBE Vector Fill Color").setValue(fill);
    transform.property("ADBE Vector Anchor").setValue([0, 0]);
    for (f = 0; f <= frames; f += 1) {
      time = Math.min(total, f / settings.fps);
      pose = sampleLetter(settings, name, time);
      position.setValueAtTime(time, [pose.x * comp.width, pose.y * comp.height]);
      scale.setValueAtTime(time, [
        (pose.w * comp.width / letter.vb[0]) * 100,
        (pose.h * comp.height / letter.vb[1]) * 100
      ]);
      opacity.setValueAtTime(time, pose.opacity * 100);
    }
    setLinear(position, true);
    setLinear(scale, false);
    setLinear(opacity, false);
  }

  function build(settings) {
    var size = compSize(settings);
    var duration = Math.max(totalTime(settings), 1 / settings.fps);
    var comp = app.project.items.addComp("KVS wordmark", size.width, size.height, 1, duration + 1 / settings.fps, settings.fps);
    var paper = hexColor(settings.paper);
    var ink = hexColor(settings.ink);
    var i;
    comp.bgColor = paper;
    if (settings.background) {
      comp.layers.addSolid(paper, "Background", size.width, size.height, 1);
    }
    for (i = 0; i < DRAW.length; i += 1) {
      if (settings.show[DRAW[i]]) addLetter(comp, DRAW[i], settings, ink);
    }
    comp.openInViewer();
    return comp;
  }

  function numberFrom(edit, fallback, min) {
    var n = parseFloat(String(edit.text).replace(",", "."));
    if (isNaN(n)) n = fallback;
    if (n < min) n = min;
    return n;
  }

  function ask() {
    var dlg = new Window("dialog", "KVS wordmark");
    var columns;
    var motion;
    var picture;
    var flow;
    var ease;
    var ratio;
    var edge;
    var fps;
    var buttons;
    var settings;
    dlg.orientation = "column";
    dlg.alignChildren = "fill";
    dlg.add("statictext", undefined, "Same timing as the browser wordmark. Create builds the comp.");
    columns = dlg.add("group");
    columns.orientation = "row";
    columns.alignChildren = ["fill", "top"];
    motion = columns.add("panel", undefined, "Motion");
    motion.orientation = "column";
    motion.alignChildren = "fill";
    motion.add("statictext", undefined, "What plays");
    flow = motion.add("dropdownlist", undefined, ["Full flow, small to split", "Grow the word", "Split K and S", "Return from the split"]);
    flow.selection = 0;
    var returnStep = motion.add("checkbox", undefined, "Return to the small word");
    motion.add("statictext", undefined, "Grow seconds");
    var grow = motion.add("edittext", undefined, "0.9");
    motion.add("statictext", undefined, "Split seconds");
    var split = motion.add("edittext", undefined, "1.1");
    motion.add("statictext", undefined, "Hold seconds");
    var hold = motion.add("edittext", undefined, "0.4");
    grow.characters = 8;
    split.characters = 8;
    hold.characters = 8;
    var position = motion.add("checkbox", undefined, "Position");
    var scale = motion.add("checkbox", undefined, "Scale");
    var opacity = motion.add("checkbox", undefined, "Opacity");
    position.value = true;
    scale.value = true;
    motion.add("statictext", undefined, "Easing");
    ease = motion.add("dropdownlist", undefined, ["Linear", "Ease in", "Ease out", "Ease in out", "Ease out expo", "Custom curve"]);
    ease.selection = 2;
    motion.add("statictext", undefined, "Custom curve x1 y1 x2 y2");
    var curve = motion.add("group");
    var bx1 = curve.add("edittext", undefined, "0.16");
    var by1 = curve.add("edittext", undefined, "1");
    var bx2 = curve.add("edittext", undefined, "0.3");
    var by2 = curve.add("edittext", undefined, "1");
    bx1.characters = 5;
    by1.characters = 5;
    bx2.characters = 5;
    by2.characters = 5;
    motion.add("statictext", undefined, "Opacity speed seconds");
    var fade = motion.add("edittext", undefined, "0.45");
    fade.characters = 8;
    motion.add("statictext", undefined, "Frame opacity 1, 2, 3 (0-100)");
    var ops = motion.add("group");
    var op0 = ops.add("edittext", undefined, "100");
    var op1 = ops.add("edittext", undefined, "100");
    var op2 = ops.add("edittext", undefined, "100");
    op0.characters = 5;
    op1.characters = 5;
    op2.characters = 5;
    motion.add("statictext", undefined, "Letter delay seconds");
    var rowK = motion.add("group");
    var showK = rowK.add("checkbox", undefined, "K");
    var lagK = rowK.add("edittext", undefined, "0");
    var rowV = motion.add("group");
    var showV = rowV.add("checkbox", undefined, "V");
    var lagV = rowV.add("edittext", undefined, "0");
    var rowS = motion.add("group");
    var showS = rowS.add("checkbox", undefined, "S");
    var lagS = rowS.add("edittext", undefined, "0");
    lagK.characters = 6;
    lagV.characters = 6;
    lagS.characters = 6;
    showK.value = true;
    showV.value = true;
    showS.value = true;
    picture = columns.add("panel", undefined, "Picture");
    picture.orientation = "column";
    picture.alignChildren = "fill";
    picture.add("statictext", undefined, "Aspect");
    ratio = picture.add("dropdownlist", undefined, ["Poster", "9:16", "3:4", "4:5", "1:1", "4:3", "16:9"]);
    ratio.selection = 0;
    picture.add("statictext", undefined, "Foreground hex");
    var ink = picture.add("edittext", undefined, "000000");
    picture.add("statictext", undefined, "Background hex");
    var paper = picture.add("edittext", undefined, "FFFFFF");
    var background = picture.add("checkbox", undefined, "Background layer");
    background.value = true;
    picture.add("statictext", undefined, "Long edge");
    edge = picture.add("dropdownlist", undefined, ["1080", "1440", "2160", "3840"]);
    edge.selection = 2;
    picture.add("statictext", undefined, "Frames / second");
    fps = picture.add("dropdownlist", undefined, ["24", "30", "60"]);
    fps.selection = 1;
    picture.add("statictext", undefined, "Turn the background layer off for a transparent comp.");
    buttons = dlg.add("group");
    buttons.alignment = "right";
    var cancel = buttons.add("button", undefined, "Cancel");
    var create = buttons.add("button", undefined, "Create");
    cancel.onClick = function () { dlg.close(0); };
    create.onClick = function () { dlg.close(1); };
    if (dlg.show() !== 1) return null;
    settings = {
      flow: FLOW_IDS[flow.selection.index],
      returnStep: returnStep.value,
      grow: numberFrom(grow, 0.9, 0.05),
      split: numberFrom(split, 1.1, 0.05),
      hold: numberFrom(hold, 0.4, 0),
      position: position.value,
      scale: scale.value,
      opacity: opacity.value,
      ease: EASE_IDS[ease.selection.index],
      bezier: [numberFrom(bx1, 0.16, -1), numberFrom(by1, 1, -2), numberFrom(bx2, 0.3, -1), numberFrom(by2, 1, -2)],
      fade: numberFrom(fade, 0.45, 0.01),
      op: [numberFrom(op0, 100, 0), numberFrom(op1, 100, 0), numberFrom(op2, 100, 0)],
      show: { K: showK.value, V: showV.value, S: showS.value },
      lag: { K: numberFrom(lagK, 0, 0), V: numberFrom(lagV, 0, 0), S: numberFrom(lagS, 0, 0) },
      ratio: RATIO_IDS[ratio.selection.index],
      ink: ink.text,
      paper: paper.text,
      background: background.value,
      edge: parseInt(edge.selection.text, 10),
      fps: parseInt(fps.selection.text, 10)
    };
    return settings;
  }

  if (typeof app === "undefined" || !app.project) return;
  var chosen = ask();
  if (!chosen) return;
  app.beginUndoGroup("KVS wordmark");
  try {
    var made = build(chosen);
    alert("Created " + made.name + ", " + made.width + " x " + made.height + ", " + totalTime(chosen).toFixed(2) + "s.");
  } catch (err) {
    alert("KVS wordmark: " + err.toString());
  }
  app.endUndoGroup();
})();
