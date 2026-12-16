(function () {
  "use strict";

  var sourceCanvas = document.getElementById("spot-source");
  var resultCanvas = document.getElementById("spot-result");
  var sourceCtx = sourceCanvas.getContext("2d");
  var resultCtx = resultCanvas.getContext("2d");
  var fileName = "";
  var picture = null;
  var full = null;
  var fullData = null;
  var view = null;
  var viewData = null;
  var layers = [];
  var selectedId = null;
  var serial = 0;
  var showOriginal = true;
  var draft = { sample: null, range: 24, fill: "#ff2a00", opacity: 100, plate: null, key: "" };
  var fitBox = null;

  function paper() {
    return document.body.dataset.theme === "dark" ? "#000000" : "#ffffff";
  }

  function status(text) {
    document.getElementById("spot-status").textContent = text || "";
  }

  function selected() {
    var i;
    for (i = 0; i < layers.length; i += 1) {
      if (layers[i].id === selectedId) return layers[i];
    }
    return null;
  }

  function hexRgb(hex) {
    var clean = String(hex || "").replace("#", "");
    var n;
    if (clean.length === 3) clean = clean.charAt(0) + clean.charAt(0) + clean.charAt(1) + clean.charAt(1) + clean.charAt(2) + clean.charAt(2);
    n = parseInt(clean, 16);
    if (isNaN(n)) n = 0xff2a00;
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function rgbHex(color) {
    function byte(n) {
      var text = n.toString(16);
      return text.length === 1 ? "0" + text : text;
    }
    return "#" + byte(color.r) + byte(color.g) + byte(color.b);
  }

  function hsvOf(r, g, b) {
    var max;
    var min;
    var d;
    var h = 0;
    r /= 255;
    g /= 255;
    b /= 255;
    max = Math.max(r, g, b);
    min = Math.min(r, g, b);
    d = max - min;
    if (d !== 0) {
      if (max === r) h = ((g - b) / d + 6) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h /= 6;
    }
    return { h: h, s: max === 0 ? 0 : d / max, v: max };
  }

  function distance(pixel, sample) {
    var dh = Math.abs(pixel.h - sample.h);
    var satGap;
    var valueGap;
    if (dh > 0.5) dh = 1 - dh;
    if (sample.s < 0.15) {
      return Math.sqrt((pixel.s - sample.s) * (pixel.s - sample.s) * 2.4 + (pixel.v - sample.v) * (pixel.v - sample.v) * 1.6);
    }
    satGap = Math.max(0, sample.s * 0.42 - pixel.s);
    valueGap = pixel.v - sample.v;
    return Math.sqrt(dh * dh * (0.45 + sample.s) * (0.45 + sample.s) * 5 + satGap * satGap * 2.4 + valueGap * valueGap * 0.05);
  }

  function readControls() {
    return {
      range: Number(document.getElementById("spot-range").value),
      fill: document.getElementById("spot-fill").value,
      opacity: Number(document.getElementById("spot-opacity").value)
    };
  }

  function writeControls(item) {
    document.getElementById("spot-range").value = String(item.range);
    document.getElementById("spot-fill").value = item.fill;
    document.getElementById("spot-opacity").value = String(item.opacity);
    labelControls();
  }

  function labelControls() {
    var values = readControls();
    document.getElementById("spot-range-label").textContent = "Range " + values.range;
    document.getElementById("spot-opacity-label").textContent = "Opacity " + values.opacity;
  }

  function activeSample() {
    var item = selected();
    if (item) return item.sample;
    return draft.sample;
  }

  function labelPick() {
    var sample = activeSample();
    document.getElementById("spot-picked").textContent = sample ? "Picked " + rgbHex(sample) : "Click the original.";
  }

  function sizedCanvas(image, maxEdge) {
    var scale = Math.min(1, maxEdge / Math.max(image.width, image.height));
    var canvas = document.createElement("canvas");
    var context;
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  function setPicture(image, name) {
    picture = image;
    fileName = name || "image";
    full = sizedCanvas(image, 4096);
    view = sizedCanvas(full, 1400);
    fullData = full.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, full.width, full.height);
    viewData = view.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, view.width, view.height);
    layers = [];
    selectedId = null;
    draft.sample = null;
    draft.plate = null;
    showOriginal = true;
    document.getElementById("spot-original").setAttribute("aria-pressed", "true");
    document.getElementById("spot-name").textContent = fileName + " · " + full.width + "×" + full.height + (full.width === image.width && full.height === image.height ? "" : " from " + image.width + "×" + image.height);
    paintLayers();
    labelPick();
    status("");
    draw();
  }

  function buildPlate(pixels, width, height, sample, range, fill, opacity) {
    var canvas = document.createElement("canvas");
    var context;
    var img;
    var out;
    var src = pixels.data;
    var target = hsvOf(sample.r, sample.g, sample.b);
    var threshold = 0.02 + (range / 100) * 0.9;
    var solid = threshold * 0.84;
    var rgb = hexRgb(fill);
    var gain = opacity / 100;
    var count = width * height;
    var i;
    var p;
    var dist;
    var alpha;
    var span;
    canvas.width = width;
    canvas.height = height;
    context = canvas.getContext("2d");
    img = context.createImageData(width, height);
    out = img.data;
    for (i = 0, p = 0; i < count; i += 1, p += 4) {
      if (src[p + 3] < 8) continue;
      dist = distance(hsvOf(src[p], src[p + 1], src[p + 2]), target);
      if (dist >= threshold) continue;
      if (dist <= solid) alpha = 255;
      else {
        span = threshold - solid;
        alpha = span <= 0 ? 255 : Math.round(255 * (1 - (dist - solid) / span));
      }
      out[p] = rgb.r;
      out[p + 1] = rgb.g;
      out[p + 2] = rgb.b;
      out[p + 3] = Math.round(alpha * gain);
    }
    context.putImageData(img, 0, 0);
    return canvas;
  }

  function plateFor(layer, pixels, width, height) {
    var key = width + "x" + height + "|" + layer.sample.r + "," + layer.sample.g + "," + layer.sample.b + "|" + layer.range + "|" + layer.fill + "|" + layer.opacity;
    if (layer.plate && layer.key === key) return layer.plate;
    layer.plate = buildPlate(pixels, width, height, layer.sample, layer.range, layer.fill, layer.opacity);
    layer.key = key;
    return layer.plate;
  }

  function paintLayers() {
    var host = document.getElementById("spot-layers");
    host.innerHTML = "";
    layers.forEach(function (layer) {
      var row = document.createElement("div");
      var name = document.createElement("button");
      var show = document.createElement("button");
      var remove = document.createElement("button");
      row.className = "spot-row";
      name.type = "button";
      name.textContent = layer.name;
      name.setAttribute("aria-pressed", layer.id === selectedId ? "true" : "false");
      name.addEventListener("click", function () {
        selectedId = layer.id;
        writeControls(layer);
        labelPick();
        paintLayers();
        draw();
      });
      show.type = "button";
      show.textContent = "On";
      show.setAttribute("aria-pressed", layer.visible ? "true" : "false");
      show.setAttribute("aria-label", "Show " + layer.name);
      show.addEventListener("click", function () {
        layer.visible = !layer.visible;
        paintLayers();
        draw();
      });
      remove.type = "button";
      remove.textContent = "×";
      remove.setAttribute("aria-label", "Remove " + layer.name);
      remove.addEventListener("click", function () {
        layers = layers.filter(function (item) { return item.id !== layer.id; });
        if (selectedId === layer.id) selectedId = null;
        labelPick();
        paintLayers();
        draw();
      });
      row.appendChild(name);
      row.appendChild(show);
      row.appendChild(remove);
      host.appendChild(row);
    });
  }

  function fit(canvas) {
    var width = canvas.clientWidth;
    var height = canvas.clientHeight;
    var scale;
    var w;
    var h;
    if (!full || !width || !height) return null;
    scale = Math.min(width / full.width, height / full.height);
    w = full.width * scale;
    h = full.height * scale;
    return { x: (width - w) / 2, y: (height - h) / 2, w: w, h: h, width: width, height: height };
  }

  function prepare(context, canvas) {
    var width = canvas.clientWidth;
    var height = canvas.clientHeight;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.fillStyle = paper();
    context.fillRect(0, 0, width, height);
    return fit(canvas);
  }

  function checker(context, box) {
    var size = 8;
    var dark = document.body.dataset.theme === "dark" ? "#222222" : "#e6e6e6";
    var light = document.body.dataset.theme === "dark" ? "#000000" : "#ffffff";
    var x;
    var y;
    context.save();
    context.beginPath();
    context.rect(box.x, box.y, box.w, box.h);
    context.clip();
    for (y = 0; y < box.h; y += size) {
      for (x = 0; x < box.w; x += size) {
        context.fillStyle = ((x / size + y / size) & 1) ? dark : light;
        context.fillRect(box.x + x, box.y + y, size, size);
      }
    }
    context.restore();
  }

  function drawSpots(context, box, pixels, width, height, includeDraft) {
    var i;
    var layer;
    var plate;
    for (i = 0; i < layers.length; i += 1) {
      layer = layers[i];
      if (!layer.visible || !layer.sample) continue;
      plate = plateFor(layer, pixels, width, height);
      context.drawImage(plate, box.x, box.y, box.w, box.h);
    }
    if (includeDraft && !selected() && draft.sample) {
      plate = plateFor(draft, pixels, width, height);
      context.drawImage(plate, box.x, box.y, box.w, box.h);
    }
  }

  function draw() {
    var sourceBox = prepare(sourceCtx, sourceCanvas);
    var resultBox = prepare(resultCtx, resultCanvas);
    fitBox = sourceBox;
    if (!full || !sourceBox || !resultBox) return;
    sourceCtx.drawImage(full, sourceBox.x, sourceBox.y, sourceBox.w, sourceBox.h);
    if (showOriginal) resultCtx.drawImage(full, resultBox.x, resultBox.y, resultBox.w, resultBox.h);
    else checker(resultCtx, resultBox);
    drawSpots(resultCtx, resultBox, viewData, view.width, view.height, true);
  }

  var drawQueued = false;

  function queueDraw() {
    if (drawQueued) return;
    drawQueued = true;
    requestAnimationFrame(function () {
      drawQueued = false;
      draw();
    });
  }

  function applyControls() {
    var values = readControls();
    var item = selected();
    labelControls();
    if (item) {
      item.range = values.range;
      item.fill = values.fill;
      item.opacity = values.opacity;
      item.plate = null;
    } else {
      draft.range = values.range;
      draft.fill = values.fill;
      draft.opacity = values.opacity;
      draft.plate = null;
    }
    queueDraw();
  }

  function addSpot() {
    var sample = activeSample();
    var values;
    var spot;
    if (!picture) {
      status("Open an image first.");
      return;
    }
    if (!sample) {
      status("Click the original to pick a color.");
      return;
    }
    values = readControls();
    spot = {
      id: serial + 1,
      name: "Spot " + (serial + 1),
      sample: { r: sample.r, g: sample.g, b: sample.b },
      range: values.range,
      fill: values.fill,
      opacity: values.opacity,
      visible: true,
      plate: null,
      key: ""
    };
    serial += 1;
    layers.push(spot);
    selectedId = spot.id;
    draft.sample = null;
    draft.plate = null;
    labelPick();
    paintLayers();
    status(spot.name + " added.");
    draw();
  }

  function visibleLayers() {
    return layers.filter(function (layer) { return layer.visible && layer.sample; });
  }

  function downloadBlob(blob, name) {
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  function canvasBlob(canvas) {
    return new Promise(function (resolve) {
      canvas.toBlob(function (blob) { resolve(blob); }, "image/png");
    });
  }

  function layerCanvas(layer) {
    var canvas = document.createElement("canvas");
    canvas.width = full.width;
    canvas.height = full.height;
    if (layer) {
      canvas.getContext("2d").drawImage(buildPlate(fullData, full.width, full.height, layer.sample, layer.range, layer.fill, layer.opacity), 0, 0);
    } else {
      canvas.getContext("2d").drawImage(full, 0, 0);
    }
    return canvas;
  }

  function togetherCanvas() {
    var canvas = document.createElement("canvas");
    var context;
    canvas.width = full.width;
    canvas.height = full.height;
    context = canvas.getContext("2d");
    if (showOriginal) context.drawImage(full, 0, 0);
    visibleLayers().forEach(function (layer) {
      context.drawImage(buildPlate(fullData, full.width, full.height, layer.sample, layer.range, layer.fill, layer.opacity), 0, 0);
    });
    return canvas;
  }

  function crc32(data) {
    var table = crc32.table;
    var crc = 0xffffffff;
    var i;
    var n;
    var c;
    var k;
    if (!table) {
      table = [];
      for (n = 0; n < 256; n += 1) {
        c = n;
        for (k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        table[n] = c >>> 0;
      }
      crc32.table = table;
    }
    for (i = 0; i < data.length; i += 1) crc = table[(crc ^ data[i]) & 255] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  function zipStore(files) {
    var parts = [];
    var central = [];
    var offset = 0;
    files.forEach(function (file) {
      var name = new TextEncoder().encode(file.name);
      var crc = crc32(file.data);
      var local = new DataView(new ArrayBuffer(30));
      var head;
      var dir;
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(8, 0, true);
      local.setUint32(14, crc, true);
      local.setUint32(18, file.data.length, true);
      local.setUint32(22, file.data.length, true);
      local.setUint16(26, name.length, true);
      head = new Uint8Array(local.buffer);
      parts.push(head, name, file.data);
      dir = new DataView(new ArrayBuffer(46));
      dir.setUint32(0, 0x02014b50, true);
      dir.setUint16(4, 20, true);
      dir.setUint16(6, 20, true);
      dir.setUint32(16, crc, true);
      dir.setUint32(20, file.data.length, true);
      dir.setUint32(24, file.data.length, true);
      dir.setUint16(28, name.length, true);
      dir.setUint32(42, offset, true);
      central.push(new Uint8Array(dir.buffer), name);
      offset += head.length + name.length + file.data.length;
    });
    var centralSize = central.reduce(function (sum, part) { return sum + part.length; }, 0);
    var end = new DataView(new ArrayBuffer(22));
    var all;
    var size;
    var out;
    var cursor = 0;
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, centralSize, true);
    end.setUint32(16, offset, true);
    all = parts.concat(central, [new Uint8Array(end.buffer)]);
    size = all.reduce(function (sum, part) { return sum + part.length; }, 0);
    out = new Uint8Array(size);
    all.forEach(function (part) {
      out.set(part, cursor);
      cursor += part.length;
    });
    return out;
  }

  function exportTogether() {
    if (!picture) {
      status("Open an image first.");
      return;
    }
    if (!showOriginal && !visibleLayers().length) {
      status("Turn a layer on.");
      return;
    }
    status("Exporting…");
    canvasBlob(togetherCanvas()).then(function (blob) {
      downloadBlob(blob, "kvs-spot.png");
      status("Exported the overlay.");
    });
  }

  function exportSeparate() {
    var files = [];
    var jobs = [];
    if (!picture) {
      status("Open an image first.");
      return;
    }
    if (showOriginal) jobs.push({ name: "original.png", canvas: layerCanvas(null) });
    visibleLayers().forEach(function (layer) {
      jobs.push({ name: layer.name.toLowerCase().replace(/\s+/g, "-") + ".png", canvas: layerCanvas(layer) });
    });
    if (!jobs.length) {
      status("Turn a layer on.");
      return;
    }
    status("Exporting…");
    jobs.reduce(function (chain, job) {
      return chain.then(function () {
        return canvasBlob(job.canvas).then(function (blob) {
          return blob.arrayBuffer().then(function (buffer) {
            files.push({ name: job.name, data: new Uint8Array(buffer) });
          });
        });
      });
    }, Promise.resolve()).then(function () {
      downloadBlob(new Blob([zipStore(files)], { type: "application/zip" }), "kvs-spot.zip");
      status("Exported " + files.length + (files.length === 1 ? " layer." : " layers."));
    });
  }

  document.getElementById("spot-open").addEventListener("click", function () {
    document.getElementById("spot-file").click();
  });
  document.getElementById("spot-file").addEventListener("change", function (event) {
    var file = event.target.files && event.target.files[0];
    event.target.value = "";
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var image = new Image();
      image.onload = function () { setPicture(image, file.name); };
      image.onerror = function () { status("That file could not be read."); };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
  sourceCanvas.addEventListener("click", function (event) {
    var rect;
    var x;
    var y;
    var px;
    var py;
    var pixel;
    var sample;
    var item;
    if (!full || !fitBox) return;
    rect = sourceCanvas.getBoundingClientRect();
    x = event.clientX - rect.left;
    y = event.clientY - rect.top;
    if (x < fitBox.x || y < fitBox.y || x > fitBox.x + fitBox.w || y > fitBox.y + fitBox.h) return;
    px = Math.max(0, Math.min(full.width - 1, Math.floor((x - fitBox.x) / fitBox.w * full.width)));
    py = Math.max(0, Math.min(full.height - 1, Math.floor((y - fitBox.y) / fitBox.h * full.height)));
    pixel = fullData.data;
    sample = {
      r: pixel[(py * full.width + px) * 4],
      g: pixel[(py * full.width + px) * 4 + 1],
      b: pixel[(py * full.width + px) * 4 + 2]
    };
    item = selected();
    if (item) {
      item.sample = sample;
      item.plate = null;
    } else {
      draft.sample = sample;
      draft.plate = null;
    }
    labelPick();
    status("");
    draw();
  });
  document.getElementById("spot-range").addEventListener("input", applyControls);
  document.getElementById("spot-fill").addEventListener("input", applyControls);
  document.getElementById("spot-opacity").addEventListener("input", applyControls);
  document.getElementById("spot-add").addEventListener("click", addSpot);
  document.getElementById("spot-new").addEventListener("click", function () {
    var values = readControls();
    selectedId = null;
    draft.sample = null;
    draft.plate = null;
    draft.range = values.range;
    draft.fill = values.fill;
    draft.opacity = values.opacity;
    labelPick();
    paintLayers();
    draw();
  });
  document.getElementById("spot-original").addEventListener("click", function () {
    showOriginal = !showOriginal;
    document.getElementById("spot-original").setAttribute("aria-pressed", showOriginal ? "true" : "false");
    draw();
  });
  document.getElementById("spot-together").addEventListener("click", exportTogether);
  document.getElementById("spot-separate").addEventListener("click", exportSeparate);
  window.addEventListener("resize", queueDraw);
  labelControls();
  window.KVS = window.KVS || {};
  window.KVS.redrawSpot = function () { requestAnimationFrame(draw); };
}());
