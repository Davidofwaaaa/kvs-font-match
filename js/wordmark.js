import { Muxer, ArrayBufferTarget } from "../vendor/webm-muxer.mjs";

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

var ORDER = ["V", "S", "K"];
var RATIOS = {
  poster: { w: 9474, h: 12990 },
  "9:16": { w: 9, h: 16 },
  "3:4": { w: 3, h: 4 },
  "4:5": { w: 4, h: 5 },
  "1:1": { w: 1, h: 1 },
  "4:3": { w: 4, h: 3 },
  "16:9": { w: 16, h: 9 }
};

var canvas = document.getElementById("view");
var ctx = canvas.getContext("2d");
var stage = document.getElementById("stage");
var paths = {};
ORDER.forEach(function (name) { paths[name] = new Path2D(LETTERS[name].d); });

var playing = false;
var elapsed = 0;
var lastTick = 0;
var exporting = false;

function $(id) { return document.getElementById(id); }

function secondsOf(id) { return Number($(id).value) / 100; }

function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }

function lerp(a, b, t) { return a + (b - a) * t; }

function easeOf(name) {
  if (name === "easeIn") return function (t) { return t * t * t; };
  if (name === "easeOut") return function (t) { return 1 - Math.pow(1 - t, 3); };
  if (name === "easeInOut") {
    return function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  }
  if (name === "easeOutExpo") return function (t) { return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t); };
  if (name === "custom") return cubicBezier(num("bx1"), num("by1"), num("bx2"), num("by2"));
  return function (t) { return t; };
}

function num(id) {
  var value = Number($(id).value);
  return isFinite(value) ? value : 0;
}

function cubicBezier(x1, y1, x2, y2) {
  function sample(t, a, b) {
    return ((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t * t + 3 * a * t;
  }
  function slope(t, a, b) {
    return 3 * (1 - 3 * b + 3 * a) * t * t + 2 * (3 * b - 6 * a) * t + 3 * a;
  }
  return function (x) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    var t = x;
    var i;
    for (i = 0; i < 8; i += 1) {
      var dx = slope(t, x1, x2);
      if (Math.abs(dx) < 1e-6) break;
      t = clamp(t - (sample(t, x1, x2) - x) / dx, 0, 1);
    }
    return sample(t, y1, y2);
  };
}

function opacityAt(index) { return clamp(Number($("op-" + index).value) / 100, 0, 1); }

function maxLag() {
  return Math.max(secondsOf("lag-K"), secondsOf("lag-V"), secondsOf("lag-S"));
}

function segments() {
  var flow = $("flow").value;
  var pairs = flow === "grow" ? [[0, 1]] : flow === "split" ? [[1, 2]] : flow === "settle" ? [[2, 0]] : [[0, 1], [1, 2]];
  if ($("return-step").checked && flow === "full") pairs.push([2, 0]);
  var lag = maxLag();
  return pairs.map(function (pair) {
    var grow = pair[0] === 0 && pair[1] === 1;
    var back = pair[0] === 2;
    var duration = back ? secondsOf("grow-time") : grow ? secondsOf("grow-time") : secondsOf("split-time");
    return { from: pair[0], to: pair[1], duration: Math.max(0.05, duration), lag: lag };
  });
}

function totalTime() {
  return segments().reduce(function (sum, segment) { return sum + segment.duration + segment.lag; }, 0) + secondsOf("hold-time");
}

function sampleLetter(name, time) {
  var letter = LETTERS[name];
  var list = segments();
  var cursor = 0;
  var pose = Object.assign({ opacity: opacityAt(list.length ? list[0].from : 0) }, letter.frames[list.length ? list[0].from : 0]);
  var ease = easeOf($("ease").value);
  var fade = Math.max(0.01, secondsOf("fade-time"));
  var move = $("ch-position").checked;
  var scale = $("ch-scale").checked;
  var fadeOn = $("ch-opacity").checked;
  var i;
  for (i = 0; i < list.length; i += 1) {
    var segment = list[i];
    var span = segment.duration + segment.lag;
    if (time < cursor + span || i === list.length - 1 && time >= cursor) {
      var local = time - cursor - secondsOf("lag-" + name);
      var start = letter.frames[segment.from];
      var end = letter.frames[segment.to];
      var moved = ease(clamp(local / segment.duration, 0, 1));
      var faded = ease(clamp(local / fade, 0, 1));
      if (local < 0) moved = 0;
      if (local < 0) faded = 0;
      pose = {
        x: move ? lerp(start.x, end.x, moved) : start.x,
        y: move ? lerp(start.y, end.y, moved) : start.y,
        w: scale ? lerp(start.w, end.w, moved) : start.w,
        h: scale ? lerp(start.h, end.h, moved) : start.h,
        opacity: fadeOn ? lerp(opacityAt(segment.from), opacityAt(segment.to), faded) : opacityAt(0)
      };
      if (time <= cursor + span) return pose;
    }
    cursor += span;
    pose = {
      x: letter.frames[segment.to].x,
      y: letter.frames[segment.to].y,
      w: letter.frames[segment.to].w,
      h: letter.frames[segment.to].h,
      opacity: opacityAt(segment.to)
    };
  }
  return pose;
}

function paint(target, width, height, time, transparent) {
  var context = target.getContext("2d");
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, width, height);
  if (!transparent) {
    context.fillStyle = $("paper").value;
    context.fillRect(0, 0, width, height);
  }
  context.fillStyle = $("ink").value;
  ORDER.forEach(function (name) {
    if (!$("show-" + name).checked) return;
    var pose = sampleLetter(name, time);
    var letter = LETTERS[name];
    context.save();
    context.globalAlpha = pose.opacity;
    context.translate(pose.x * width, pose.y * height);
    context.scale((pose.w * width) / letter.vb[0], (pose.h * height) / letter.vb[1]);
    context.fill(paths[name]);
    context.restore();
  });
}

function fit() {
  var ratio = RATIOS[$("ratio").value] || RATIOS.poster;
  var field = $("field");
  var availW = Math.max(10, field.clientWidth - 48);
  var availH = Math.max(10, field.clientHeight - 48);
  var width = availW;
  var height = width * ratio.h / ratio.w;
  if (height > availH) {
    height = availH;
    width = height * ratio.w / ratio.h;
  }
  stage.style.width = width + "px";
  stage.style.height = height + "px";
  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(2, Math.round(width * dpr));
  canvas.height = Math.max(2, Math.round(height * dpr));
  paint(canvas, canvas.width, canvas.height, elapsed, $("checker").checked);
}

function labelTimes() {
  $("grow-label").textContent = "Grow " + secondsOf("grow-time").toFixed(2) + "s";
  $("split-label").textContent = "Split " + secondsOf("split-time").toFixed(2) + "s";
  $("hold-label").textContent = "Hold " + secondsOf("hold-time").toFixed(2) + "s";
  $("fade-label").textContent = "Opacity speed " + secondsOf("fade-time").toFixed(2) + "s";
  ["K", "V", "S"].forEach(function (name) {
    $("lag-" + name + "-label").textContent = "Delay " + Math.round(secondsOf("lag-" + name) * 1000) + "ms";
  });
  var total = totalTime();
  $("scrub").max = String(Math.max(1, Math.round(total * 1000)));
  $("mast-note").textContent = "WORDMARK  " + total.toFixed(2) + "s";
}

function setPlaying(next) {
  playing = next && !exporting;
  $("play").setAttribute("aria-pressed", playing ? "true" : "false");
  $("play").textContent = playing ? "Pause" : "Play";
  if (playing) lastTick = performance.now();
}

function frame() {
  if (playing) {
    var now = performance.now();
    elapsed += (now - lastTick) / 1000;
    lastTick = now;
    var total = totalTime();
    if (elapsed >= total) {
      if ($("loop").checked) elapsed = elapsed % total;
      else {
        elapsed = total;
        setPlaying(false);
      }
    }
    $("scrub").value = String(Math.round(elapsed * 1000));
    fit();
  }
  requestAnimationFrame(frame);
}

function even(value) { return Math.max(2, Math.round(value / 2) * 2); }

function exportSize() {
  var ratio = RATIOS[$("ratio").value] || RATIOS.poster;
  var edge = Number($("edge").value) || 2160;
  var longSide = Math.max(ratio.w, ratio.h);
  var scale = edge / longSide;
  return { width: even(ratio.w * scale), height: even(ratio.h * scale) };
}

function setStatus(text) { $("status").textContent = text || ""; }

async function pickCodec(width, height, alpha) {
  if (typeof VideoEncoder === "undefined" || !VideoEncoder.isConfigSupported) return null;
  var options = [
    { encoder: "vp09.00.10.08", mux: "V_VP9" },
    { encoder: "vp8", mux: "V_VP8" }
  ];
  var i;
  for (i = 0; i < options.length; i += 1) {
    var config = {
      codec: options[i].encoder,
      width: width,
      height: height,
      bitrate: Math.round(width * height * 8),
      framerate: Number($("fps").value) || 30,
      latencyMode: "quality"
    };
    if (alpha) config.alpha = "keep";
    try {
      var support = await VideoEncoder.isConfigSupported(config);
      if (support.supported) return { config: support.config || config, mux: options[i].mux, alpha: alpha };
    } catch (error) {}
  }
  return null;
}

function splitPlanes(source, colorBoard, alphaBoard) {
  var width = source.width;
  var height = source.height;
  var pixels = source.getContext("2d").getImageData(0, 0, width, height);
  var color = colorBoard.getContext("2d").createImageData(width, height);
  var alpha = alphaBoard.getContext("2d").createImageData(width, height);
  var data = pixels.data;
  var i;
  for (i = 0; i < data.length; i += 4) {
    var cover = data[i + 3];
    color.data[i] = data[i];
    color.data[i + 1] = data[i + 1];
    color.data[i + 2] = data[i + 2];
    color.data[i + 3] = 255;
    alpha.data[i] = cover;
    alpha.data[i + 1] = cover;
    alpha.data[i + 2] = cover;
    alpha.data[i + 3] = 255;
  }
  colorBoard.getContext("2d").putImageData(color, 0, 0);
  alphaBoard.getContext("2d").putImageData(alpha, 0, 0);
}

async function exportVideo() {
  if (exporting) return;
  var size = exportSize();
  var alpha = !$("bake").checked;
  var chosen = await pickCodec(size.width, size.height, false);
  if (!chosen) {
    setStatus("This browser cannot encode a WebM video.");
    return;
  }
  exporting = true;
  setPlaying(false);
  $("export").disabled = true;
  var board = document.createElement("canvas");
  board.width = size.width;
  board.height = size.height;
  var colorBoard = document.createElement("canvas");
  var alphaBoard = document.createElement("canvas");
  colorBoard.width = alphaBoard.width = size.width;
  colorBoard.height = alphaBoard.height = size.height;
  var fps = Number($("fps").value) || 30;
  var total = totalTime();
  var frames = Math.max(1, Math.round(total * fps));
  var target = new ArrayBufferTarget();
  var muxer = new Muxer({
    target: target,
    video: {
      codec: chosen.mux,
      width: size.width,
      height: size.height,
      frameRate: fps,
      alpha: alpha
    },
    firstTimestampBehavior: "offset"
  });
  var packets = [];
  var failed = null;
  var encoder = new VideoEncoder({
    output: function (chunk, meta) {
      var data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      packets.push({ data: data, type: chunk.type, meta: meta || {} });
    },
    error: function (error) { failed = error; }
  });
  try {
    encoder.configure(chosen.config);
    var index;
    for (index = 0; index < frames; index += 1) {
      var timestamp = Math.round(index * 1e6 / fps);
      paint(board, size.width, size.height, Math.min(total, index / fps), alpha);
      if (alpha) splitPlanes(board, colorBoard, alphaBoard);
      var frame = new VideoFrame(alpha ? colorBoard : board, { timestamp: timestamp, duration: 1 });
      encoder.encode(frame, { keyFrame: true });
      frame.close();
      if (alpha) {
        var mask = new VideoFrame(alphaBoard, { timestamp: timestamp, duration: 1 });
        encoder.encode(mask, { keyFrame: true });
        mask.close();
      }
      while (encoder.encodeQueueSize > 6) {
        await new Promise(function (resolve) { setTimeout(resolve, 10); });
      }
      if (failed) throw failed;
      if (index % 3 === 0) setStatus("Encoding " + (index + 1) + " / " + frames);
    }
    await encoder.flush();
    if (failed) throw failed;
    var expected = frames * (alpha ? 2 : 1);
    if (packets.length !== expected) throw new Error("The encoder returned " + packets.length + " frames.");
    for (index = 0; index < frames; index += 1) {
      var packet = packets[alpha ? index * 2 : index];
      var meta = packet.meta;
      if (alpha) meta.alpha = packets[index * 2 + 1].data;
      muxer.addVideoChunkRaw(packet.data, packet.type, Math.round(index * 1e6 / fps), meta);
    }
    muxer.finalize();
    var blob = new Blob([target.buffer], { type: "video/webm" });
    var link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = alpha ? "kvs-wordmark-alpha.webm" : "kvs-wordmark.webm";
    link.click();
    setTimeout(function () { URL.revokeObjectURL(link.href); }, 2000);
    setStatus((alpha ? "Exported with alpha, " : "Exported ") + size.width + "×" + size.height + ".");
  } catch (error) {
    setStatus(error && error.message ? error.message : "Export failed.");
  }
  try { encoder.close(); } catch (ignore) {}
  exporting = false;
  $("export").disabled = false;
  fit();
}

function bind() {
  ["flow", "grow-time", "split-time", "hold-time", "fade-time", "ease", "ch-position", "ch-scale", "ch-opacity", "op-0", "op-1", "op-2", "show-K", "show-V", "show-S", "lag-K", "lag-V", "lag-S", "ratio", "ink", "paper", "checker", "loop", "return-step", "bx1", "by1", "bx2", "by2"].forEach(function (id) {
    $(id).addEventListener("input", function () {
      $("bezier").hidden = $("ease").value !== "custom";
      stage.classList.toggle("checker", $("checker").checked);
      labelTimes();
      fit();
      saveSettings();
    });
  });
  $("play").addEventListener("click", function () {
    if (!playing && elapsed >= totalTime() - 0.001) elapsed = 0;
    setPlaying(!playing);
  });
  $("restart").addEventListener("click", function () {
    elapsed = 0;
    $("scrub").value = "0";
    setPlaying(true);
    fit();
  });
  $("scrub").addEventListener("input", function () {
    elapsed = Number($("scrub").value) / 1000;
    setPlaying(false);
    fit();
  });
  $("export").addEventListener("click", exportVideo);
  $("theme-light").addEventListener("click", function () { applyTheme("light"); });
  $("theme-dark").addEventListener("click", function () { applyTheme("dark"); });
  document.addEventListener("keydown", function (event) {
    if (event.key !== " " || event.target.tagName === "INPUT" || event.target.tagName === "SELECT") return;
    event.preventDefault();
    $("play").click();
  });
  window.addEventListener("resize", fit);
}

function applyTheme(name) {
  document.body.dataset.theme = name === "dark" ? "dark" : "light";
  $("theme-light").setAttribute("aria-pressed", name === "dark" ? "false" : "true");
  $("theme-dark").setAttribute("aria-pressed", name === "dark" ? "true" : "false");
  try { localStorage.setItem("font-remix-theme", name === "dark" ? "dark" : "light"); } catch (error) {}
}

function settings() {
  var data = {};
  ["flow", "grow-time", "split-time", "hold-time", "fade-time", "ease", "op-0", "op-1", "op-2", "lag-K", "lag-V", "lag-S", "ratio", "ink", "paper", "edge", "fps", "bx1", "by1", "bx2", "by2"].forEach(function (id) {
    data[id] = $(id).value;
  });
  ["ch-position", "ch-scale", "ch-opacity", "show-K", "show-V", "show-S", "checker", "loop", "return-step", "bake"].forEach(function (id) {
    data[id] = $(id).checked;
  });
  return data;
}

function saveSettings() {
  try { localStorage.setItem("kvs-wordmark", JSON.stringify(settings())); } catch (error) {}
}

function loadSettings() {
  var raw = null;
  try { raw = JSON.parse(localStorage.getItem("kvs-wordmark") || "null"); } catch (error) {}
  if (!raw) return;
  Object.keys(raw).forEach(function (id) {
    var node = $(id);
    if (!node) return;
    if (typeof raw[id] === "boolean") node.checked = raw[id];
    else node.value = raw[id];
  });
}

loadSettings();
applyTheme((function () {
  try { return localStorage.getItem("font-remix-theme"); } catch (error) { return "light"; }
})());
$("bezier").hidden = $("ease").value !== "custom";
stage.classList.toggle("checker", $("checker").checked);
bind();
labelTimes();
fit();
requestAnimationFrame(frame);
