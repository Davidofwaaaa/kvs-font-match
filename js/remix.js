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

  function contoursOf(path, flatness) {
    var contours = [];
    var current = null;
    var start = null;
    var last = null;
    function push(pt) {
      if (!current) return;
      if (!current.length || Math.abs(current[current.length - 1][0] - pt[0]) + Math.abs(current[current.length - 1][1] - pt[1]) > 0.05) {
        current.push(pt);
      }
      last = pt;
    }
    function mid(a, b) { return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
    function curve(p0, p1, p2, p3, depth) {
      var flat = Math.abs(p0[0] + p3[0] - p1[0] - p2[0]) + Math.abs(p0[1] + p3[1] - p1[1] - p2[1]);
      if (flat <= flatness || depth > 8) {
        push(p3);
        return;
      }
      var a = mid(p0, p1);
      var b = mid(p1, p2);
      var c = mid(p2, p3);
      var d = mid(a, b);
      var e = mid(b, c);
      var f = mid(d, e);
      curve(p0, a, d, f, depth + 1);
      curve(f, e, c, p3, depth + 1);
    }
    (path.commands || []).forEach(function (command) {
      if (command.type === "M") {
        if (current && current.length > 2) contours.push(current);
        current = [];
        start = [command.x, command.y];
        push(start);
      } else if (!current) {
        return;
      } else if (command.type === "L") {
        push([command.x, command.y]);
      } else if (command.type === "C") {
        curve(last, [command.x1, command.y1], [command.x2, command.y2], [command.x, command.y], 0);
      } else if (command.type === "Q") {
        curve(last, [command.x1, command.y1], [command.x1, command.y1], [command.x, command.y], 0);
      } else if (command.type === "Z" && start) {
        push(start);
      }
    });
    if (current && current.length > 2) contours.push(current);
    return contours;
  }

  function shiftContours(contours, dx) {
    if (!dx) return contours;
    return contours.map(function (ring) {
      return ring.map(function (pt) { return [pt[0] + dx, pt[1]]; });
    });
  }

  function scaleContours(contours, center, factor) {
    return contours.map(function (ring) {
      return ring.map(function (pt) {
        return [center.x + (pt[0] - center.x) * factor, center.y + (pt[1] - center.y) * factor];
      });
    });
  }

  function clipPolygon(points, rect) {
    function clipEdge(input, inside, hit) {
      var output = [];
      if (!input.length) return output;
      var prev = input[input.length - 1];
      input.forEach(function (curr) {
        var inPrev = inside(prev);
        var inCurr = inside(curr);
        if (inCurr) {
          if (!inPrev) output.push(hit(prev, curr));
          output.push(curr);
        } else if (inPrev) output.push(hit(prev, curr));
        prev = curr;
      });
      return output;
    }
    function lerp(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
    var poly = points;
    poly = clipEdge(poly, function (pt) { return pt[0] >= rect.x0; }, function (a, b) {
      var t = (rect.x0 - a[0]) / (b[0] - a[0] || 1e-6);
      return lerp(a, b, t);
    });
    poly = clipEdge(poly, function (pt) { return pt[0] <= rect.x1; }, function (a, b) {
      var t = (rect.x1 - a[0]) / (b[0] - a[0] || 1e-6);
      return lerp(a, b, t);
    });
    poly = clipEdge(poly, function (pt) { return pt[1] >= rect.y0; }, function (a, b) {
      var t = (rect.y0 - a[1]) / (b[1] - a[1] || 1e-6);
      return lerp(a, b, t);
    });
    poly = clipEdge(poly, function (pt) { return pt[1] <= rect.y1; }, function (a, b) {
      var t = (rect.y1 - a[1]) / (b[1] - a[1] || 1e-6);
      return lerp(a, b, t);
    });
    return poly.length > 2 ? poly : null;
  }

  function clipContours(contours, rect) {
    var kept = [];
    contours.forEach(function (ring) {
      var cut = clipPolygon(ring, rect);
      if (cut) kept.push(cut);
    });
    return kept;
  }

  function pathFromContours(contours) {
    var path = new opentype.Path();
    contours.forEach(function (ring) {
      if (!ring || ring.length < 3) return;
      path.moveTo(ring[0][0], ring[0][1]);
      var i;
      for (i = 1; i < ring.length; i += 1) path.lineTo(ring[i][0], ring[i][1]);
      path.close();
    });
    return path;
  }

  function boundsOf(contours) {
    var minX = Infinity;
    var minY = Infinity;
    var maxX = -Infinity;
    var maxY = -Infinity;
    contours.forEach(function (ring) {
      ring.forEach(function (pt) {
        if (pt[0] < minX) minX = pt[0];
        if (pt[0] > maxX) maxX = pt[0];
        if (pt[1] < minY) minY = pt[1];
        if (pt[1] > maxY) maxY = pt[1];
      });
    });
    return { minX: minX, minY: minY, maxX: maxX, maxY: maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
  }

  function ringArea(ring) {
    var sum = 0;
    var i;
    for (i = 0; i < ring.length; i += 1) {
      var next = ring[(i + 1) % ring.length];
      sum += ring[i][0] * next[1] - next[0] * ring[i][1];
    }
    return sum / 2;
  }

  function radiusAt(ring, cx, cy, dx, dy) {
    var best = 0;
    var j;
    for (j = 0; j < ring.length; j += 1) {
      var next = ring[(j + 1) % ring.length];
      var ax = ring[j][0] - cx;
      var ay = ring[j][1] - cy;
      var ex = next[0] - ring[j][0];
      var ey = next[1] - ring[j][1];
      var denom = dy * ex - dx * ey;
      if (Math.abs(denom) < 1e-6) continue;
      var s = (dx * ay - dy * ax) / denom;
      if (s < -0.0001 || s > 1.0001) continue;
      var r = Math.abs(dx) > Math.abs(dy) ? (ax + s * ex) / dx : (ay + s * ey) / dy;
      if (r > best) best = r;
    }
    return best;
  }

  function lerpRing(ringA, ringB, t, steps) {
    var boxA = boundsOf([ringA]);
    var boxB = boundsOf([ringB]);
    var pts = [];
    var i;
    for (i = 0; i < steps; i += 1) {
      var angle = i / steps * Math.PI * 2;
      var dx = Math.cos(angle);
      var dy = Math.sin(angle);
      var ra = radiusAt(ringA, boxA.cx, boxA.cy, dx, dy);
      var rb = radiusAt(ringB, boxB.cx, boxB.cy, dx, dy);
      var cx = boxA.cx * (1 - t) + boxB.cx * t;
      var cy = boxA.cy * (1 - t) + boxB.cy * t;
      var radius = ra * (1 - t) + rb * t;
      if (radius > 0.5) pts.push([cx + dx * radius, cy + dy * radius]);
    }
    return pts.length > 3 ? pts : null;
  }

  function bySize(contours) {
    return contours.slice().sort(function (a, b) { return Math.abs(ringArea(b)) - Math.abs(ringArea(a)); });
  }

  function scaledPath(path, factor) {
    if (!path || factor === 1) return path || new opentype.Path();
    var rings = scaleContours(contoursOf(path, 1.1), { x: 0, y: 0 }, factor);
    return rings.length ? pathFromContours(rings) : path;
  }

  function factorOf(value) {
    var number = Number(value);
    if (!isFinite(number) || number <= 0) return 1;
    return Math.min(3, Math.max(0.2, number));
  }

  function hybridPath(glyphA, glyphB, mix, mass, scaleA, scaleB) {
    scaleA = scaleA || 1;
    scaleB = scaleB || 1;
    var contoursA = scaleContours(bySize(contoursOf(glyphA.path, 1.2)), { x: 0, y: 0 }, scaleA);
    var contoursB = scaleContours(bySize(contoursOf(glyphB.path, 1.2)), { x: 0, y: 0 }, scaleB);
    if (!contoursA.length) return glyphB.path;
    if (!contoursB.length) return glyphA.path;
    var shift = 0;
    if (mass) {
      var centerA = pathCenter(glyphA.path);
      var centerB = pathCenter(glyphB.path);
      if (centerA && centerB) shift = centerA.x * scaleA - centerB.x * scaleB;
    }
    contoursB = bySize(shiftContours(contoursB, shift));
    var t = Math.max(0, Math.min(1, mix == null ? 0.5 : mix));
    if (t <= 0.03) return glyphA.path;
    if (t >= 0.97) return pathFromContours(contoursB);
    var count = Math.min(contoursA.length, contoursB.length);
    var rings = [];
    var i;
    for (i = 0; i < count; i += 1) {
      var ring = lerpRing(contoursA[i], contoursB[i], t, i === 0 ? 220 : 120);
      if (ring) rings.push(ring);
    }
    return rings.length ? pathFromContours(rings) : glyphA.path;
  }

  function remixChar(fontA, fontB, ch, spec) {
    var glyphA = glyphOf(fontA, ch);
    var glyphB = glyphOf(fontB, ch);
    var scaleA = factorOf(spec.scaleA);
    var scaleB = factorOf(spec.scaleB);
    var advance = Math.max(
      ((glyphA && glyphA.advanceWidth) || 0) * (glyphA ? scaleA : 1),
      ((glyphB && glyphB.advanceWidth) || 0) * (glyphB ? scaleB : 1),
      fontA.unitsPerEm * 0.25
    );
    if (!glyphA && !glyphB) return { path: new opentype.Path(), advance: advance };
    if (!glyphA) return { path: scaledPath(glyphB.path, scaleB), advance: advance };
    if (!glyphB) return { path: scaledPath(glyphA.path, scaleA), advance: advance };
    if (ch === " ") return { path: new opentype.Path(), advance: advance };
    if (spec.hybrid) {
      var blend = Math.max(0, Math.min(1, spec.mix == null ? 0.5 : spec.mix));
      var axis = gridById(spec.grid).kind === "v" ? "v" : "h";
      spec = {
        grid: spec.grid,
        h: axis === "h" ? [900 - blend * 820] : (spec.h || []),
        v: axis === "v" ? [0.92 - blend * 0.84] : (spec.v || []),
        mass: spec.mass,
        scaleA: scaleA,
        scaleB: scaleB
      };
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
    var shift = 0;
    if (spec.mass) {
      var centerA = pathCenter(glyphA.path);
      var centerB = pathCenter(glyphB.path);
      if (centerA && centerB) shift = centerA.x * scaleA - centerB.x * scaleB;
    }
    var contoursA = scaleContours(contoursOf(glyphA.path, 1.1), { x: 0, y: 0 }, scaleA);
    var contoursB = shiftContours(scaleContours(contoursOf(glyphB.path, 1.1), { x: 0, y: 0 }, scaleB), shift);
    var pieces = [];
    function take(contours, rect) {
      clipContours(contours, rect).forEach(function (ring) { pieces.push(ring); });
    }
    try {
      if (cuts.kind === "h") {
        bands(cuts.lines, -800, 1600).forEach(function (span, index) {
          take(index % 2 === 0 ? contoursA : contoursB, {
            x0: -advance, x1: advance * 2,
            y0: span[0],
            y1: span[1]
          });
        });
      } else if (cuts.kind === "v") {
        bands(cuts.lines.map(function (line) { return line * advance; }), -advance * 0.2, advance * 1.2).forEach(function (span, index) {
          take(index % 2 === 0 ? contoursA : contoursB, {
            x0: span[0],
            x1: span[1],
            y0: -800, y1: 1600
          });
        });
      } else {
        var rows = bands(cuts.h, -800, 1600);
        var cols = bands(cuts.v.map(function (line) { return line * advance; }), -advance * 0.2, advance * 1.2);
        rows.forEach(function (row, rowIndex) {
          cols.forEach(function (col, colIndex) {
            take((rowIndex + colIndex) % 2 === 0 ? contoursA : contoursB, {
              x0: col[0], x1: col[1],
              y0: row[0], y1: row[1]
            });
          });
        });
      }
    } catch (error) {
      paper.project.clear();
      return { path: glyphA.path, advance: glyphA.advanceWidth || advance };
    }
    paper.project.clear();
    var built = pathFromContours(pieces);
    return { path: built.commands.length ? built : glyphA.path, advance: advance };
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
