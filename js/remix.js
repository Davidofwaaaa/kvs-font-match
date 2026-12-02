(function (root) {
  "use strict";

  var GRIDS = {
    hHalfFold: { id: "hHalfFold", label: "Horizontal", kind: "h", lines: [380] },
    vHalfFold: { id: "vHalfFold", label: "Vertical", kind: "v", lines: [0.5] },
    triFold: { id: "triFold", label: "Thirds", kind: "h", lines: [240, 480] },
    quadFold: { id: "quadFold", label: "Quarters", kind: "h", lines: [180, 360, 540] },
    checker: { id: "checker", label: "Checker", kind: "c", h: [350], v: [0.5] }
  };

  function gridById(id) {
    return GRIDS[id] || GRIDS.hHalfFold;
  }

  function cloneSpec(spec) {
    var grid = gridById(spec.grid);
    return {
      grid: grid.id,
      h: (spec.h || grid.h || grid.lines || [380]).slice(),
      v: (spec.v || grid.v || (grid.kind === "v" ? grid.lines : [0.5])).slice()
    };
  }

  function cutsFor(spec) {
    var grid = gridById(spec.grid);
    if (grid.kind === "c") {
      return { kind: "c", h: (spec.h || grid.h).slice(), v: (spec.v || grid.v).slice() };
    }
    if (grid.kind === "v") return { kind: "v", lines: (spec.v || grid.lines).slice() };
    return { kind: "h", lines: (spec.h || grid.lines).slice() };
  }

  function glyphOf(font, ch) {
    if (!font || !ch) return null;
    var glyph = font.charToGlyph(ch);
    if (!glyph || glyph.index === 0 && ch !== ".notdef") {
      var code = ch.codePointAt(0);
      if (!glyph || !glyph.unicode || glyph.unicode !== code) return null;
    }
    return glyph;
  }

  function toCompound(glyph) {
    var commands = (glyph && glyph.path && glyph.path.commands) || [];
    if (!commands.length) return null;
    var compound = new paper.CompoundPath();
    compound.fillColor = "#000";
    var path = null;
    commands.forEach(function (command) {
      if (command.type === "M") {
        path = new paper.Path();
        path.fillColor = "#000";
        compound.addChild(path);
        path.moveTo(new paper.Point(command.x, command.y));
      } else if (!path) {
        return;
      } else if (command.type === "L") {
        path.lineTo(new paper.Point(command.x, command.y));
      } else if (command.type === "C") {
        path.cubicCurveTo(
          new paper.Point(command.x1, command.y1),
          new paper.Point(command.x2, command.y2),
          new paper.Point(command.x, command.y)
        );
      } else if (command.type === "Q") {
        path.quadraticCurveTo(new paper.Point(command.x1, command.y1), new paper.Point(command.x, command.y));
      } else if (command.type === "Z") {
        path.closePath();
      }
    });
    if (!compound.children.length) return null;
    return compound;
  }

  function nearlyZero(point) {
    return Math.abs(point.x) < 0.05 && Math.abs(point.y) < 0.05;
  }

  function toOpentype(item) {
    var ot = new opentype.Path();
    if (!item) return ot;
    var paths = [];
    if (item instanceof paper.CompoundPath) paths = item.children || [];
    else paths = [item];
    paths.forEach(function (path) {
      if (!path.segments || path.segments.length < 2) return;
      var segs = path.segments;
      ot.moveTo(round(segs[0].point.x), round(segs[0].point.y));
      var last = path.closed ? segs.length : segs.length - 1;
      var i;
      for (i = 0; i < last; i += 1) {
        var seg = segs[i];
        var next = segs[(i + 1) % segs.length];
        var out = seg.handleOut;
        var inn = next.handleIn;
        if (nearlyZero(out) && nearlyZero(inn)) {
          ot.lineTo(round(next.point.x), round(next.point.y));
        } else {
          ot.curveTo(
            round(seg.point.x + out.x),
            round(seg.point.y + out.y),
            round(next.point.x + inn.x),
            round(next.point.y + inn.y),
            round(next.point.x),
            round(next.point.y)
          );
        }
      }
      if (path.closed) ot.close();
    });
    return ot;
  }

  function round(value) {
    return Math.round(value * 100) / 100;
  }

  function hasInk(item) {
    if (!item) return false;
    if (item instanceof paper.CompoundPath) {
      return (item.children || []).some(function (child) {
        return child.segments && child.segments.length > 1;
      });
    }
    return item.segments && item.segments.length > 1;
  }

  function clip(source, rect) {
    if (!source) return null;
    var box = new paper.Path.Rectangle(rect);
    box.fillColor = "#000";
    var cut = source.intersect(box);
    box.remove();
    return hasInk(cut) ? cut : null;
  }

  function uniteAll(parts) {
    var acc = null;
    parts.forEach(function (part) {
      if (!hasInk(part)) return;
      acc = acc ? acc.unite(part) : part;
    });
    return acc;
  }

  function bands(stops, min, max) {
    var points = [min].concat(stops.slice().sort(function (a, b) { return a - b; }), [max]);
    var spans = [];
    var i;
    for (i = 0; i < points.length - 1; i += 1) {
      if (points[i + 1] - points[i] > 0.5) spans.push([points[i], points[i + 1]]);
    }
    return spans;
  }

  function pathCenter(path) {
    var commands = (path && path.commands) || [];
    if (!commands.length) return null;
    var minX = Infinity;
    var minY = Infinity;
    var maxX = -Infinity;
    var maxY = -Infinity;
    commands.forEach(function (command) {
      [command.x, command.x1, command.x2].forEach(function (value, index) {
        if (value == null) return;
        var y = index === 0 ? command.y : index === 1 ? command.y1 : command.y2;
        if (value < minX) minX = value;
        if (value > maxX) maxX = value;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      });
    });
    if (!isFinite(minX)) return null;
    var size = 64;
    var board = document.createElement("canvas");
    board.width = size;
    board.height = size;
    var g = board.getContext("2d");
    var spanX = Math.max(1, maxX - minX);
    var spanY = Math.max(1, maxY - minY);
    var scale = Math.min((size - 2) / spanX, (size - 2) / spanY);
    g.setTransform(scale, 0, 0, -scale, 1 - minX * scale, size - 1 + minY * scale);
    g.beginPath();
    commands.forEach(function (command) {
      if (command.type === "M") g.moveTo(command.x, command.y);
      else if (command.type === "L") g.lineTo(command.x, command.y);
      else if (command.type === "C") g.bezierCurveTo(command.x1, command.y1, command.x2, command.y2, command.x, command.y);
      else if (command.type === "Q") g.quadraticCurveTo(command.x1, command.y1, command.x, command.y);
      else if (command.type === "Z") g.closePath();
    });
    g.fill();
    var pixels = g.getImageData(0, 0, size, size).data;
    var sum = 0;
    var sx = 0;
    var sy = 0;
    var i;
    for (i = 0; i < size * size; i += 1) {
      if (pixels[i * 4 + 3] < 16) continue;
      sum += 1;
      sx += i % size;
      sy += Math.floor(i / size);
    }
    if (!sum) return { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
    return { x: (sx / sum - 1) / scale + minX, y: (size - 1 - sy / sum) / scale + minY };
  }

  function alignMass(compound, pathA, pathB) {
    var a = pathCenter(pathA);
    var b = pathCenter(pathB);
    if (!a || !b || !compound) return;
    compound.translate(new paper.Point(a.x - b.x, 0));
  }

  function fillMask(path, shiftX, minX, minY, scale, size) {
    var board = document.createElement("canvas");
    board.width = size;
    board.height = size;
    var g = board.getContext("2d");
    g.setTransform(scale, 0, 0, -scale, 1 - minX * scale, size - 1 + minY * scale);
    g.beginPath();
    (path.commands || []).forEach(function (command) {
      var x = (command.x || 0) + shiftX;
      var x1 = (command.x1 || 0) + shiftX;
      var x2 = (command.x2 || 0) + shiftX;
      if (command.type === "M") g.moveTo(x, command.y);
      else if (command.type === "L") g.lineTo(x, command.y);
      else if (command.type === "C") g.bezierCurveTo(x1, command.y1, x2, command.y2, x, command.y);
      else if (command.type === "Q") g.quadraticCurveTo(x1, command.y1, x, command.y);
      else if (command.type === "Z") g.closePath();
    });
    g.fill();
    var pixels = g.getImageData(0, 0, size, size).data;
    var mask = new Uint8Array(size * size);
    var i;
    for (i = 0; i < mask.length; i += 1) mask[i] = pixels[i * 4 + 3] > 128 ? 1 : 0;
    return mask;
  }

  function signedField(mask, size) {
    var inf = 1e6;
    var d = new Float32Array(size * size);
    var i;
    var x;
    var y;
    for (i = 0; i < d.length; i += 1) d[i] = inf;
    for (y = 1; y < size - 1; y += 1) {
      for (x = 1; x < size - 1; x += 1) {
        i = y * size + x;
        if (mask[i] !== mask[i - 1] || mask[i] !== mask[i - size]) d[i] = 0;
      }
    }
    function relax(dir) {
      var yy;
      var xx;
      var index;
      if (dir > 0) {
        for (yy = 0; yy < size; yy += 1) {
          for (xx = 0; xx < size; xx += 1) {
            index = yy * size + xx;
            if (xx) d[index] = Math.min(d[index], d[index - 1] + 1);
            if (yy) d[index] = Math.min(d[index], d[index - size] + 1);
            if (xx && yy) d[index] = Math.min(d[index], d[index - size - 1] + 1.4142);
            if (yy && xx + 1 < size) d[index] = Math.min(d[index], d[index - size + 1] + 1.4142);
          }
        }
      } else {
        for (yy = size - 1; yy >= 0; yy -= 1) {
          for (xx = size - 1; xx >= 0; xx -= 1) {
            index = yy * size + xx;
            if (xx + 1 < size) d[index] = Math.min(d[index], d[index + 1] + 1);
            if (yy + 1 < size) d[index] = Math.min(d[index], d[index + size] + 1);
            if (xx + 1 < size && yy + 1 < size) d[index] = Math.min(d[index], d[index + size + 1] + 1.4142);
            if (yy + 1 < size && xx) d[index] = Math.min(d[index], d[index + size - 1] + 1.4142);
          }
        }
      }
    }
    relax(1);
    relax(-1);
    var field = new Float32Array(size * size);
    for (i = 0; i < field.length; i += 1) field[i] = mask[i] ? d[i] : -d[i];
    return field;
  }

  function crossZero(va, vb, ax, ay, bx, by) {
    var denom = va - vb;
    var t = Math.abs(denom) < 1e-6 ? 0.5 : va / denom;
    t = Math.max(0, Math.min(1, t));
    return [ax + (bx - ax) * t, ay + (by - ay) * t];
  }

  function smoothLoop(loop) {
    var current = loop;
    var pass;
    for (pass = 0; pass < 4; pass += 1) {
      current = current.map(function (point, index) {
        var prev = current[(index - 1 + current.length) % current.length];
        var next = current[(index + 1) % current.length];
        return [
          point[0] * 0.5 + (prev[0] + next[0]) * 0.25,
          point[1] * 0.5 + (prev[1] + next[1]) * 0.25
        ];
      });
    }
    var kept = [];
    current.forEach(function (point, index) {
      if (!index || Math.abs(point[0] - kept[kept.length - 1][0]) + Math.abs(point[1] - kept[kept.length - 1][1]) > 0.85) {
        kept.push(point);
      }
    });
    return kept.length > 3 ? kept : current;
  }

  function marchField(field, size) {
    var segments = [];
    var y;
    var x;
    for (y = 0; y < size - 1; y += 1) {
      for (x = 0; x < size - 1; x += 1) {
        var c0 = field[y * size + x];
        var c1 = field[y * size + x + 1];
        var c2 = field[(y + 1) * size + x + 1];
        var c3 = field[(y + 1) * size + x];
        var code = (c0 > 0 ? 1 : 0) | (c1 > 0 ? 2 : 0) | (c2 > 0 ? 4 : 0) | (c3 > 0 ? 8 : 0);
        if (!code || code === 15) continue;
        var e0 = crossZero(c0, c1, x, y, x + 1, y);
        var e1 = crossZero(c1, c2, x + 1, y, x + 1, y + 1);
        var e2 = crossZero(c3, c2, x, y + 1, x + 1, y + 1);
        var e3 = crossZero(c0, c3, x, y, x, y + 1);
        var pairs = {
          1: [[e3, e0]],
          2: [[e0, e1]],
          3: [[e3, e1]],
          4: [[e1, e2]],
          6: [[e0, e2]],
          7: [[e3, e2]],
          8: [[e2, e3]],
          9: [[e0, e2]],
          11: [[e1, e2]],
          12: [[e1, e3]],
          13: [[e0, e1]],
          14: [[e0, e3]]
        };
        var chosen = pairs[code];
        if (code === 5 || code === 10) {
          var center = (c0 + c1 + c2 + c3) / 4;
          chosen = code === 5
            ? (center > 0 ? [[e3, e2], [e0, e1]] : [[e3, e0], [e1, e2]])
            : (center > 0 ? [[e0, e2], [e1, e3]] : [[e0, e1], [e2, e3]]);
        }
        if (chosen) chosen.forEach(function (pair) { segments.push(pair); });
      }
    }
    function key(point) { return Math.round(point[0] * 8) + ":" + Math.round(point[1] * 8); }
    var unused = segments.map(function () { return true; });
    var loops = [];
    var s;
    for (s = 0; s < segments.length; s += 1) {
      if (!unused[s]) continue;
      var loop = [segments[s][0], segments[s][1]];
      unused[s] = false;
      var guard = 0;
      while (guard < segments.length + 2) {
        guard += 1;
        var end = key(loop[loop.length - 1]);
        if (end === key(loop[0]) && loop.length > 2) break;
        var found = -1;
        var k;
        for (k = 0; k < segments.length; k += 1) {
          if (!unused[k]) continue;
          if (key(segments[k][0]) === end) {
            loop.push(segments[k][1]);
            unused[k] = false;
            found = k;
            break;
          }
          if (key(segments[k][1]) === end) {
            loop.push(segments[k][0]);
            unused[k] = false;
            found = k;
            break;
          }
        }
        if (found < 0) break;
      }
      if (loop.length > 3) loops.push(smoothLoop(loop));
    }
    return loops;
  }

  function hybridPath(glyphA, glyphB, mix, mass) {
    var pathA = glyphA.path;
    var pathB = glyphB.path;
    if (!pathA || !pathA.commands || !pathA.commands.length) return pathB;
    if (!pathB || !pathB.commands || !pathB.commands.length) return pathA;
    var shift = 0;
    if (mass) {
      var centerA = pathCenter(pathA);
      var centerB = pathCenter(pathB);
      if (centerA && centerB) shift = centerA.x - centerB.x;
    }
    function span(path, extra) {
      var minX = Infinity;
      var minY = Infinity;
      var maxX = -Infinity;
      var maxY = -Infinity;
      (path.commands || []).forEach(function (command) {
        [command.x, command.x1, command.x2].forEach(function (value, index) {
          if (value == null) return;
          var y = index === 0 ? command.y : index === 1 ? command.y1 : command.y2;
          var x = value + extra;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        });
      });
      return { minX: minX, minY: minY, maxX: maxX, maxY: maxY };
    }
    var boxA = span(pathA, 0);
    var boxB = span(pathB, shift);
    var minX = Math.min(boxA.minX, boxB.minX);
    var minY = Math.min(boxA.minY, boxB.minY);
    var maxX = Math.max(boxA.maxX, boxB.maxX);
    var maxY = Math.max(boxA.maxY, boxB.maxY);
    var pad = Math.max(8, (maxX - minX + maxY - minY) * 0.04);
    minX -= pad;
    minY -= pad;
    maxX += pad;
    maxY += pad;
    var size = 180;
    var scale = (size - 3) / Math.max(maxX - minX, maxY - minY, 1);
    var maskA = fillMask(pathA, 0, minX, minY, scale, size);
    var maskB = fillMask(pathB, shift, minX, minY, scale, size);
    var fieldA = signedField(maskA, size);
    var fieldB = signedField(maskB, size);
    var field = new Float32Array(size * size);
    var t = Math.max(0, Math.min(1, mix == null ? 0.5 : mix));
    var i;
    for (i = 0; i < field.length; i += 1) field[i] = fieldA[i] * (1 - t) + fieldB[i] * t;
    var loops = marchField(field, size);
    if (!loops.length) return pathA;
    var path = new opentype.Path();
    loops.forEach(function (loop) {
      loop.forEach(function (point, index) {
        var fx = (point[0] - 1) / scale + minX;
        var fy = (size - 1 - point[1]) / scale + minY;
        if (index === 0) path.moveTo(fx, fy);
        else path.lineTo(fx, fy);
      });
      path.close();
    });
    return path;
  }

  function remixChar(fontA, fontB, ch, spec) {
    var glyphA = glyphOf(fontA, ch);
    var glyphB = glyphOf(fontB, ch);
    var advance = Math.max(
      (glyphA && glyphA.advanceWidth) || 0,
      (glyphB && glyphB.advanceWidth) || 0,
      fontA.unitsPerEm * 0.25
    );
    if (!glyphA && !glyphB) return { path: new opentype.Path(), advance: advance };
    if (!glyphA) return { path: glyphB.path, advance: glyphB.advanceWidth || advance };
    if (!glyphB) return { path: glyphA.path, advance: glyphA.advanceWidth || advance };
    if (ch === " ") return { path: new opentype.Path(), advance: advance };
    if (spec.hybrid) {
      try {
        return { path: hybridPath(glyphA, glyphB, spec.mix, spec.mass), advance: advance };
      } catch (error) {
        return { path: glyphA.path, advance: glyphA.advanceWidth || advance };
      }
    }

    paper.project.clear();
    var compoundA;
    var compoundB;
    var cuts;
    try {
      compoundA = toCompound(glyphA);
      compoundB = toCompound(glyphB);
      if (spec.mass) alignMass(compoundB, glyphA.path, glyphB.path);
      cuts = cutsFor(spec);
    } catch (error) {
      paper.project.clear();
      return { path: glyphA.path, advance: glyphA.advanceWidth || advance };
    }
    var parts = [];
    var wide = new paper.Rectangle(-advance, -800, advance * 3, 2400);
    try {
    if (cuts.kind === "h") {
      bands(cuts.lines, -800, 1600).forEach(function (span, index) {
        var source = index % 2 === 0 ? compoundA : compoundB;
        parts.push(clip(source, new paper.Rectangle(wide.x, span[0], wide.width, span[1] - span[0])));
      });
    } else if (cuts.kind === "v") {
      bands(cuts.lines.map(function (line) { return line * advance; }), -advance * 0.2, advance * 1.2).forEach(function (span, index) {
        var source = index % 2 === 0 ? compoundA : compoundB;
        parts.push(clip(source, new paper.Rectangle(span[0], wide.y, span[1] - span[0], wide.height)));
      });
    } else {
      var rows = bands(cuts.h, -800, 1600);
      var cols = bands(cuts.v.map(function (line) { return line * advance; }), -advance * 0.2, advance * 1.2);
      rows.forEach(function (row, rowIndex) {
        cols.forEach(function (col, colIndex) {
          var source = (rowIndex + colIndex) % 2 === 0 ? compoundA : compoundB;
          parts.push(clip(source, new paper.Rectangle(col[0], row[0], col[1] - col[0], row[1] - row[0])));
        });
      });
    }
    var united = uniteAll(parts.filter(Boolean));
    } catch (error) {
      paper.project.clear();
      return { path: glyphA.path, advance: glyphA.advanceWidth || advance };
    }
    var path = united ? toOpentype(united) : glyphA.path;
    if (!path.commands.length) path = glyphA.path;
    paper.project.clear();
    return { path: path, advance: advance };
  }

  function buildFont(fontA, fontB, spec, chars, family) {
    var glyphs = [new opentype.Glyph({ name: ".notdef", unicode: 0, advanceWidth: 500, path: new opentype.Path() })];
    chars.forEach(function (ch) {
      var made = remixChar(fontA, fontB, ch, spec);
      glyphs.push(new opentype.Glyph({
        name: ch === " " ? "space" : ch,
        unicode: ch.codePointAt(0),
        advanceWidth: made.advance || 500,
        path: made.path || new opentype.Path()
      }));
    });
    return new opentype.Font({
      familyName: family,
      styleName: gridById(spec.grid).label,
      unitsPerEm: fontA.unitsPerEm || 1000,
      ascender: fontA.ascender || 800,
      descender: fontA.descender || -200,
      glyphs: glyphs
    });
  }

  root.FontRemix = {
    grids: GRIDS,
    gridById: gridById,
    cloneSpec: cloneSpec,
    remixChar: remixChar,
    buildFont: buildFont
  };
}(window));
