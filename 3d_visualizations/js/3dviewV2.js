/* =====================================================================
 * 3dviewV2.js — build the DOM for each scene and wire up interaction
 * ---------------------------------------------------------------------
 * Scans for  <div class="scene3d" mesh-object="icosahedron"></div>
 * and fills each one in.
 *
 * DOM shape per scene:
 *
 *   .scene3d                       perspective, the drag target
 *     └ .mesh                      zero-size anchor at the scene centre,
 *                                  carries the orbit rotation,
 *                                  transform-style: preserve-3d
 *         ├ .face                  one div per face, carries matrix3d
 *         │   └ svg                fill polygon + oriented edge glyphs
 *         └ ...
 *
 * The mesh is a ZERO-SIZE anchor positioned at 50%/50% rather than a
 * sized box. Faces are absolutely positioned at its origin with
 * `transform-origin: 0 0`, so each face div's local (0,0,0) coincides
 * with the centre of the scene and the matrix can carry model
 * coordinates straight through with no half-width fudging.
 *
 * `transform-origin: 0 0` is load-bearing. The CSS default is 50% 50%,
 * which silently conjugates every transform by a translation to the
 * element's centre -- fine for whole-object spins, miserable for
 * per-face basis matrices.
 *
 * ---------------------------------------------------------------------
 * WHY EACH FACE IS AN SVG AND NOT A STACK OF DIVS
 *
 * Every element inside a `preserve-3d` context has to be composited
 * separately, because the compositor depth-sorts them in 3D. So each
 * face div is a GPU texture, and the page's layer count is its face
 * count. A page of thirteen solids is already 216 face layers.
 *
 * That sets the budget for everything drawn ON a face. Giving each edge
 * its own div -- the obvious way to build an arrow out of a rotated
 * border -- would multiply the layer count by about ten and exhaust the
 * GPU raster budget outright. Drawing the outline, the edges and the
 * arrowheads as SVG children INSIDE the face's single element puts them
 * all in a texture that already exists, at no additional layer cost.
 * SVG children are painted, not composited.
 *
 * SVG also makes the outline exact for free: `<polygon>` fills and
 * strokes the real projected face, so there is no clip-path to keep in
 * sync with the geometry, and `stroke` draws the perimeter that a CSS
 * border could not (a border lives in the border box, which clip-path
 * would have cut away entirely).
 * ===================================================================== */

(function (global) {
  'use strict';

  var V = global.VecMath;
  var SVG_NS = 'http://www.w3.org/2000/svg';

  var DEFAULT_RADIUS = 120;   // px: circumradius of the rendered solid

  // Turned a little to the side and tipped forward, so that a cube shows
  // three faces instead of one. The Home key returns to this view.
  var START_ROTATION = V.matmul(
    V.rotationFromAxisAngle([-0.42, 0, 0]),
    V.rotationFromAxisAngle([0, 0.55, 0])
  );

  /* ================================================================ */
  /* Face shape                                                       */
  /* ================================================================ */

  /* -----------------------------------------------------------------
   * PRESERVED FOR THE RECORD: the v2 border-triangle construction.
   *
   * This is the technique from the first v2 draft, kept verbatim
   * because it is a genuinely clever bit of CSS and worth not losing.
   *
   * A div is collapsed to zero width and height, then given thick
   * borders. With four borders and no content box, the borders meet at
   * 45-degree mitres and carve the box into four triangles; making
   * three of them transparent leaves a single visible triangle. Sizes
   * below produce an equilateral triangle pointing left, with the
   * apex-to-base distance 100*sqrt(3):
   *
   *     const leftmargin = 100 * (1 - Math.sqrt(3) + 1 / Math.sqrt(3));
   *
   *     position: absolute;
   *     width: 0px;
   *     height: 0px;
   *     margin-left: ${leftmargin}px;
   *     border-top:    100px solid transparent;
   *     border-bottom: 100px solid transparent;
   *     border-right:  ${100 * Math.sqrt(3)}px solid hsl(${30 * i} 60 45 / 0.3);
   *     transform-origin: ${100 - leftmargin}px 100px;
   *
   *     transform: rotateZ(${10 * i}deg)
   *                scale(${1 - 0.1 * i})
   *                translate(${100 * Math.sqrt(3) - 100 / Math.sqrt(3)}px, 0px);
   *
   * The border half-widths 100/100 give a base of 200; the right border
   * of 100*sqrt(3) gives the altitude of an equilateral triangle on that
   * base. `leftmargin` and the matching `transform-origin` shift the
   * rotation pivot onto the triangle's CENTROID rather than the border
   * box's corner -- 1/sqrt(3) of the base half-width is the centroid
   * offset from the base, which is where the 1/Math.sqrt(3) term comes
   * from. The translate then moves the centroid back out by the
   * difference between the altitude and the inradius, so that the
   * rotateZ sweep pivots about the centre of the triangle.
   *
   * WHY IT IS NOT THE LIVE PATH
   *
   * The construction is exact for equilateral triangles and nothing
   * else. Border mitres can only ever produce triangles, so a pentagon
   * (dodecahedron), a hexagon (truncated tetrahedron), an octagon
   * (truncated cube) or a decagon are all out of reach -- which rules
   * out every Archimedean solid, the stated goal. It also makes the
   * element's geometry implicit in its border widths, so the face's real
   * extent has to be recovered from the style rather than read off the
   * model.
   *
   * An SVG <polygon> takes the ACTUAL projected face vertices, so it is
   * exact for any n-gon, needs no per-shape trigonometry, and carries
   * its own stroke for the perimeter outline.
   * ----------------------------------------------------------------- */

  /**
   * Place a face div onto its plane in 3-space.
   *
   * Columns of the emitted matrix are (u, v, n, t): the div's local +X
   * maps to the face's in-plane u axis, its local +Y to v, its local +Z
   * to the outward normal, and its local origin to t.
   *
   * t is the face centre shifted by the face box's own offset, because
   * the div's local origin is its TOP-LEFT corner while the polygon is
   * measured from the face centre. frame.offset carries exactly that
   * displacement, in model units along u and v.
   */
  function faceTransform(frame, scale) {
    var centre = V.scale(scale, frame.centre);
    var origin = V.add(
      centre,
      V.add(
        V.scale(frame.offset[0] * scale, frame.u),
        V.scale(frame.offset[1] * scale, frame.v)
      )
    );
    return V.cssMatrix3d(frame.u, frame.v, frame.normal, origin);
  }

  /* ================================================================ */
  /* Oriented edge glyphs                                             */
  /* ================================================================ */

  /**
   * Build the arrowhead for one directed edge, as a triangle sitting at
   * the edge's midpoint and pointing from `from` towards `to`.
   *
   * The arrow is placed at the MIDPOINT rather than at the head of the
   * edge so that the two arrows an edge receives from its two incident
   * faces land in the same spot on opposite sides of the solid, which is
   * what makes the cancellation visible: coherent orientation means
   * every edge is walked once each way.
   */
  function arrowPoints(from, to, size) {
    var dx = to[0] - from[0];
    var dy = to[1] - from[1];
    var length = Math.hypot(dx, dy);
    if (length < 1e-6) { return null; }

    var ux = dx / length, uy = dy / length;      // along the edge
    var px = -uy,         py = ux;               // perpendicular

    var head = Math.min(size, length * 0.3);
    var half = head * 0.62;

    var midX = (from[0] + to[0]) / 2;
    var midY = (from[1] + to[1]) / 2;

    var tipX = midX + ux * head, tipY = midY + uy * head;
    var baseX = midX - ux * head * 0.55, baseY = midY - uy * head * 0.55;

    return [
      [tipX, tipY],
      [baseX + px * half, baseY + py * half],
      [baseX - px * half, baseY - py * half]
    ];
  }

  function svgElement(name, attrs) {
    var el = document.createElementNS(SVG_NS, name);
    Object.keys(attrs).forEach(function (key) {
      el.setAttribute(key, attrs[key]);
    });
    return el;
  }

  function pointsToString(points) {
    return points.map(function (p) {
      return p[0].toFixed(2) + ',' + p[1].toFixed(2);
    }).join(' ');
  }

  /**
   * Draw one face: the filled polygon, its perimeter outline, and one
   * oriented arrow per boundary edge. All of it inside a single SVG, so
   * the whole face remains one composited layer however much detail it
   * carries.
   */
  function buildFaceSvg(frame, scale, colour) {
    var width  = frame.extent[0] * scale;
    var height = frame.extent[1] * scale;

    var svg = svgElement('svg', {
      width: width.toFixed(2),
      height: height.toFixed(2),
      viewBox: '0 0 ' + width.toFixed(2) + ' ' + height.toFixed(2)
    });

    var pixelPoints = frame.polygon2d.map(function (p) {
      return [p[0] * scale, p[1] * scale];
    });

    var fill = svgElement('polygon', {
      points: pointsToString(pixelPoints),
      class: 'face__fill'
    });
    fill.style.fill = colour.fill;
    fill.style.stroke = colour.stroke;
    svg.appendChild(fill);

    // Oriented boundary. The loop order IS the induced orientation of
    // this face, verified coherent across the solid by checkOrientation.
    var edges = svgElement('g', { class: 'face__edges' });
    var arrowSize = Math.max(4, Math.min(9, scale * 0.055));

    for (var i = 0; i < pixelPoints.length; i++) {
      var from = pixelPoints[i];
      var to   = pixelPoints[(i + 1) % pixelPoints.length];

      var vFrom = frame.indices[i];
      var vTo   = frame.indices[(i + 1) % frame.indices.length];

      var line = svgElement('line', {
        x1: from[0].toFixed(2), y1: from[1].toFixed(2),
        x2: to[0].toFixed(2),   y2: to[1].toFixed(2),
        class: 'edge',
        'data-from': vFrom,
        'data-to': vTo,
        'data-edge': Math.min(vFrom, vTo) + ',' + Math.max(vFrom, vTo)
      });
      edges.appendChild(line);

      var head = arrowPoints(from, to, arrowSize);
      if (head) {
        var arrow = svgElement('polygon', {
          points: pointsToString(head),
          class: 'edge__arrow',
          'data-from': vFrom,
          'data-to': vTo,
          'data-edge': Math.min(vFrom, vTo) + ',' + Math.max(vFrom, vTo)
        });
        edges.appendChild(arrow);
      }
    }

    svg.appendChild(edges);
    return svg;
  }

  /* ================================================================ */
  /* Colour                                                           */
  /* ================================================================ */

  /**
   * Hue by vertex count, so the face types of an Archimedean solid read
   * apart at a glance: triangles, squares, pentagons, hexagons and
   * octagons each get their own band.
   */
  var HUE_BY_SIDES = { 3: 345, 4: 35, 5: 265, 6: 190, 8: 125, 10: 300 };

  function faceColour(frame, index, total) {
    var hue = HUE_BY_SIDES[frame.sides];
    if (hue === undefined) { hue = (frame.sides * 47) % 360; }

    // gentle per-face lightness drift so adjacent same-type faces are
    // still distinguishable without muddying the type signal
    var drift = (index / Math.max(1, total - 1)) * 14 - 7;
    return {
      fill:   'hsl(' + hue + ' 62% ' + (56 + drift).toFixed(1) + '% / 0.80)',
      stroke: 'hsl(' + hue + ' 55% 26%)'
    };
  }

  /* ================================================================ */
  /* Flat stand-in for an unmounted solid                             */
  /* ================================================================ */

  /* Shared display state. The placeholder has no .mesh to hang classes
   * on, so both renderers read their options from here. */
  var displayState = {
    edges: false,
    orientation: false,
    backface: false,
    explode: false
  };

  /**
   * Project a solid to a single flat SVG, for scenes the face budget
   * cannot afford to keep live.
   *
   * One element, one composited layer, instead of one per face. The
   * projection uses the same rotation and the same CSS perspective
   * formula the live scene uses, so a solid looks the same before and
   * after it is swapped out; what it loses is interactivity and the
   * depth-sorting the compositor would do per fragment.
   *
   * Faces are painted back to front by the depth of their centre, which
   * is what `preserve-3d` does for coplanar-free convex solids anyway.
   */
  function projectSolid(solid, scale, rotation, perspective, box) {
    var svg = svgElement('svg', {
      class: 'mesh-flat',
      viewBox: flatViewBox(box.width, box.height),
      width: '100%',
      height: '100%'
    });

    var push = displayState.explode ? 0.85 : 0;

    var ordered = solid.frames.map(function (frame, index) {
      var offset = V.scale(push * scale, frame.normal);
      var centre = V.applyMatrix(rotation, V.add(V.scale(scale, frame.centre), offset));
      return { frame: frame, index: index, depth: centre[2], offset: offset };
    }).sort(function (a, b) { return a.depth - b.depth; });

    var project = function (p) {
      var k = perspective / (perspective - p[2]);
      return [p[0] * k, p[1] * k];
    };

    var total = solid.frames.length;

    ordered.forEach(function (entry) {
      var frame = entry.frame;

      // A back face points away from the viewer once rotated.
      var facing = V.applyMatrix(rotation, frame.normal)[2];
      if (displayState.backface && facing <= 0) { return; }

      var points = frame.indices.map(function (vertexIndex) {
        var world = V.add(V.scale(scale, solid.vertices[vertexIndex]), entry.offset);
        return project(V.applyMatrix(rotation, world));
      });

      var colour = faceColour(frame, entry.index, total);
      var outlined = displayState.edges || displayState.orientation;

      var polygon = svgElement('polygon', {
        points: pointsToString(points),
        class: 'face__fill'
      });
      polygon.style.fill = colour.fill;
      polygon.style.stroke = colour.stroke;
      polygon.style.strokeWidth = outlined ? '1.3px' : '0';
      svg.appendChild(polygon);

      // The stand-in carries the same outline and orientation glyphs as
      // the live mesh. Without these, toggling edges or arrows looked
      // like it did nothing on any solid the budget had swapped out.
      if (!outlined) { return; }

      var group = svgElement('g', { class: 'face__edges flat' });
      for (var i = 0; i < points.length; i++) {
        var from = points[i];
        var to = points[(i + 1) % points.length];

        group.appendChild(svgElement('line', {
          x1: from[0].toFixed(2), y1: from[1].toFixed(2),
          x2: to[0].toFixed(2), y2: to[1].toFixed(2),
          class: 'edge'
        }));

        if (!displayState.orientation) { continue; }
        var head = arrowPoints(from, to, Math.max(3, scale * 0.045));
        if (head) {
          group.appendChild(svgElement('polygon', {
            points: pointsToString(head),
            class: 'edge__arrow flat'
          }));
        }
      }
      svg.appendChild(group);
    });

    return svg;
  }

  /**
   * viewBox for the flat stand-in, centred on the scene's origin and
   * scaled so ONE USER UNIT IS ONE CSS PIXEL.
   *
   * This has to match the live mesh's scale exactly, and the only way to
   * guarantee that is to make the viewBox the same size as the element
   * it fills. A viewBox sized to the solid instead (say 2.3 x the
   * circumradius) gets squeezed to fit the container by
   * preserveAspectRatio, so the stand-in silently renders the solid
   * fitted-to-frame while the live mesh renders it at raw pixel scale.
   * The solid then jumps by the ratio between them every time the face
   * budget mounts or unmounts it: about 15% either way at the sizes used
   * here, and in opposite directions depending on whether the container
   * is larger or smaller than the solid.
   *
   * Matching the element's own box means no fitting happens at all, so
   * both paths place a point at the same pixel. The solid is allowed to
   * overflow the frame, which is correct, because the live mesh
   * overflows it too.
   */
  function flatViewBox(width, height) {
    return (-width / 2).toFixed(2) + ' ' + (-height / 2).toFixed(2) + ' ' +
           width.toFixed(2) + ' ' + height.toFixed(2);
  }

  /** The scene's pixel box, with a sane fallback before first layout. */
  function readBox(container, scale) {
    var width  = container.clientWidth;
    var height = container.clientHeight;
    if (!width || !height) {
      width = height = scale * 2.3;
    }
    return { width: width, height: height };
  }

  function readPerspective(container) {
    var declared = global.getComputedStyle(container).perspective;
    var value = parseFloat(declared);
    return isFinite(value) && value > 0 ? value : 1000;
  }

  /* ================================================================ */
  /* Scene construction                                               */
  /* ================================================================ */

  function findSpec(data, name) {
    for (var i = 0; i < data.polyhedra.length; i++) {
      if (data.polyhedra[i].name === name) { return data.polyhedra[i]; }
    }
    return null;
  }

  function buildScene(container, data) {
    var name = container.getAttribute('mesh-object');
    var spec = findSpec(data, name);

    if (!spec) {
      container.setAttribute('data-error', 'unknown solid: ' + name);
      console.error('3dview: no solid named ' + JSON.stringify(name) +
                    '. Known: ' + data.polyhedra.map(function (s) { return s.name; }).join(', '));
      return null;
    }

    var solid = global.Polyhedra.build(spec, data.constants);

    // Expected combinatorics, checked once at build time. A wrong
    // coordinate table renders as a plausible-looking wrong solid
    // otherwise, which is the hardest kind of bug to notice.
    if (spec.expect) {
      var got = {
        vertices: solid.vertices.length,
        edges:    solid.edges.length,
        faces:    solid.faces.length
      };
      Object.keys(spec.expect).forEach(function (key) {
        if (got[key] !== spec.expect[key]) {
          console.warn('[' + name + '] expected ' + spec.expect[key] + ' ' + key +
                       ' but derived ' + got[key]);
        }
      });
    }

    if (!solid.orientation.coherent) {
      console.warn('[' + name + '] face loops are not coherently oriented; ' +
                   'arrow glyphs and any homology computed on them will be wrong.',
                   solid.orientation.problems);
    }

    var scale = parseFloat(container.getAttribute('mesh-radius')) || DEFAULT_RADIUS;

    container.innerHTML = '';

    // The scene is an interactive control: make it focusable and
    // describe it, so the keyboard path in orbit.js is reachable.
    container.setAttribute('tabindex', '0');
    container.setAttribute('role', 'img');
    container.setAttribute('aria-label',
      solid.label + ': ' + solid.vertices.length + ' vertices, ' +
      solid.edges.length + ' edges, ' + solid.faces.length +
      ' faces. Drag or use the arrow keys to rotate, double-click to separate the faces.');

    // Total CSS-pixel area of this solid's face boxes. The face budget
    // multiplies it by devicePixelRatio squared to get real texture
    // bytes, so zoom and display density both feed in.
    var cssFaceArea = solid.frames.reduce(function (sum, frame) {
      return sum + (frame.extent[0] * scale) * (frame.extent[1] * scale);
    }, 0);

    var scene = {
      container:   container,
      mesh:        null,
      solid:       solid,
      scale:       scale,
      exploded:    false,
      cssFaceArea: cssFaceArea,
      isBusy:      function () { return controller ? controller.isBusy() : false; }
    };

    /* -- building the live mesh ---------------------------------- */

    var buildMesh = function () {
      var mesh = document.createElement('div');
      mesh.className = 'mesh';
      mesh.id = 'mesh-' + name;

      var total = solid.frames.length;

      solid.frames.forEach(function (frame, index) {
        var face = document.createElement('div');
        var colour = faceColour(frame, index, total);

        face.className = 'face face--n' + frame.sides;
        face.setAttribute('data-face', String(index));
        face.setAttribute('data-sides', String(frame.sides));

        face.style.width  = (frame.extent[0] * scale).toFixed(3) + 'px';
        face.style.height = (frame.extent[1] * scale).toFixed(3) + 'px';

        // The placement matrix is held in a custom property so the
        // exploded offset can be composed in front of it from CSS
        // without this code re-emitting the matrix on every frame.
        face.style.setProperty('--s3d-placement', faceTransform(frame, scale));

        var push = V.scale(scale, frame.normal);
        face.style.setProperty('--s3d-ex', push[0].toFixed(3) + 'px');
        face.style.setProperty('--s3d-ey', push[1].toFixed(3) + 'px');
        face.style.setProperty('--s3d-ez', push[2].toFixed(3) + 'px');

        face.appendChild(buildFaceSvg(frame, scale, colour));
        mesh.appendChild(face);
      });

      mesh.classList.toggle('is-backface-hidden', displayState.backface);
      mesh.classList.toggle('show-edges', displayState.edges);
      mesh.classList.toggle('show-orientation', displayState.orientation);
      mesh.style.setProperty('--s3d-explode', scene.exploded ? '0.85' : '0');

      return mesh;
    };

    /* -- mount / unmount, driven by the face budget --------------- */

    scene.mount = function () {
      container.innerHTML = '';
      scene.mesh = buildMesh();
      container.appendChild(scene.mesh);
      scene.mesh.style.transform = V.cssRotation(controller.rotation);
      container.setAttribute('data-live', 'true');
    };

    scene.unmount = function () {
      // Draw the flat stand-in BEFORE tearing the mesh down, so the
      // scene never flashes empty.
      var flat = projectSolid(solid, scale, controller.rotation,
                              readPerspective(container),
                              readBox(container, scale));
      container.innerHTML = '';
      container.appendChild(flat);
      scene.mesh = null;
      container.setAttribute('data-live', 'false');
    };

    scene.refresh = function () {
      if (scene.mesh) {
        scene.mesh.classList.toggle('is-backface-hidden', displayState.backface);
        scene.mesh.classList.toggle('show-edges', displayState.edges);
        scene.mesh.classList.toggle('show-orientation', displayState.orientation);
      } else {
        scene.unmount();   // redraw the stand-in with the new options
      }
    };

    var controller = new global.OrbitController(container, {
      initial: START_ROTATION,
      onChange: function (R) {
        if (scene.mesh) {
          scene.mesh.style.transform = V.cssRotation(R);
        }
      },
      // Hold the scene live for the whole gesture INCLUDING the coast,
      // and only release it once the solid has actually stopped.
      onActiveChange: function (active) {
        if (!global.FaceBudget) { return; }
        if (active) {
          global.FaceBudget.focus(scene);
        } else {
          global.FaceBudget.release(scene);
        }
      }
    });
    scene.controller = controller;

    scene.setExploded = function (on) {
      scene.exploded = on;
      container.setAttribute('data-exploded', on ? 'true' : 'false');
      if (scene.mesh) {
        scene.mesh.style.setProperty('--s3d-explode', on ? '0.85' : '0');
      } else {
        scene.unmount();
      }
    };

    container.addEventListener('dblclick', function (e) {
      scene.setExploded(!scene.exploded);
      e.preventDefault();
    });

    // Reaching for a scene mounts it, so an unmounted solid becomes
    // interactive on the same gesture that touches it.
    var claim = function () {
      if (global.FaceBudget) { global.FaceBudget.focus(scene); }
    };
    // The flat stand-in's viewBox is pinned 1:1 to the container's pixel
    // box, so a container that changes size leaves it stale and the
    // stand-in starts scaling to fit again. Redraw it when that happens.
    if (global.ResizeObserver) {
      new global.ResizeObserver(function () {
        if (!scene.mesh) { scene.unmount(); }
      }).observe(container);
    }

    // Release is driven by onActiveChange, not by pointerup: the solid
    // is still spinning after the pointer lifts.
    container.addEventListener('pointerdown', claim);
    container.addEventListener('focus', claim);

    return scene;
  }

  /* ================================================================ */
  /* Highlighting a 1-chain                                           */
  /* ================================================================ */

  /**
   * Mark a set of directed edges on a scene, for drawing a cycle or a
   * homology basis element over the solid.
   *
   * `chain` is a list of [from, to] vertex-index pairs. An edge is
   * marked on the face that induces it in that direction, so a chain
   * drawn this way reads as a path across the surface rather than
   * lighting up both sides of every edge.
   */
  function highlightChain(scene, chain, className) {
    className = className || 'is-cycle';

    scene.mesh.querySelectorAll('.' + className).forEach(function (el) {
      el.classList.remove(className);
    });

    (chain || []).forEach(function (pair) {
      var selector = '[data-from="' + pair[0] + '"][data-to="' + pair[1] + '"]';
      scene.mesh.querySelectorAll(selector).forEach(function (el) {
        el.classList.add(className);
      });
    });
  }

  /* ================================================================ */
  /* Boot                                                             */
  /* ================================================================ */

  function init(data) {
    data = data || global.SOLIDS_DATA;

    if (!data) {
      console.error('3dview: no solid data found. Load json_data/solids_data.js first.');
      return [];
    }

    var containers = document.querySelectorAll('.scene3d[mesh-object]');
    var scenes = [];

    for (var i = 0; i < containers.length; i++) {
      var scene = buildScene(containers[i], data);
      if (scene) { scenes.push(scene); }
    }

    // Hand the scenes to the budget manager, which decides which of them
    // can afford to exist as live DOM and swaps the rest for flat SVG.
    if (global.FaceBudget) {
      scenes.forEach(function (scene) { global.FaceBudget.register(scene); });
    } else {
      scenes.forEach(function (scene) { scene.mount(); });
    }

    bindToggle('.backface-checkbox', scenes, 'backface');
    bindToggle('.edges-checkbox', scenes, 'edges');
    bindToggle('.orientation-checkbox', scenes, 'orientation');

    var explodeBox = document.querySelector('.explode-checkbox');
    if (explodeBox) {
      var applyExplode = function () {
        displayState.explode = explodeBox.checked;
        scenes.forEach(function (scene) { scene.setExploded(explodeBox.checked); });
      };
      explodeBox.addEventListener('change', applyExplode);
      applyExplode();
    }

    global.SCENES = scenes;
    return scenes;
  }

  function bindToggle(selector, scenes, key) {
    var box = document.querySelector(selector);
    if (!box) { return; }

    var apply = function () {
      displayState[key] = box.checked;
      scenes.forEach(function (scene) { scene.refresh(); });
    };
    box.addEventListener('change', apply);
    apply();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { init(); });
  } else {
    init();
  }

  global.ThreeDView = {
    init: init,
    buildScene: buildScene,
    highlightChain: highlightChain,
    flatViewBox: flatViewBox,
    faceTransform: faceTransform
  };

}(typeof globalThis !== 'undefined' ? globalThis : this));
