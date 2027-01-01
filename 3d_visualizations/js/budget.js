/* =====================================================================
 * budget.js — cap how many faces are live at once
 * ---------------------------------------------------------------------
 * THE CEILING THIS EXISTS TO MANAGE
 *
 * Every child of a `transform-style: preserve-3d` context is composited
 * separately, because the compositor has to depth-sort it in 3D. That is
 * not a hint we opt into; it follows from using CSS 3D at all. So a page
 * of solids costs one GPU texture PER FACE, and thirteen solids is 216
 * of them -- tens of megabytes of raster at 2x DPR.
 *
 * Past the GPU's raster budget the compositor evicts tiles, and evicted
 * faces come back blank until something forces a repaint. Scoping
 * `will-change` reduced the standing demand but did not cap the peak:
 * zooming out brings every plate on screen in one frame, every solid
 * builds at once, and the budget blows regardless.
 *
 * So the number of live faces has to be bounded directly. This module
 * ranks scenes by distance from the viewport centre and mounts them
 * greedily until a face budget is spent. Everything else is unmounted
 * and replaced by a single flat SVG projection -- one element and one
 * layer instead of thirty-two, drawn from the same geometry at the same
 * rotation, so the swap is close to invisible.
 *
 * A scene the user touches is promoted to the front of the ranking and
 * mounted immediately, evicting the cheapest of its rivals if need be.
 *
 * This manages the ceiling rather than removing it. Removing it would
 * mean giving up one-element-per-face and projecting to a single canvas
 * per scene, which is a different project.
 * ===================================================================== */

(function (global) {
  'use strict';

  var DEFAULTS = {
    // Ceiling on GPU texture for live faces, in bytes.
    //
    // MEASURED IN TEXTURE, NOT IN FACES. An earlier version counted
    // faces, which is wrong in a way that only shows up under page zoom:
    // face count does not change when you zoom, but the texture each
    // face costs changes with the SQUARE of devicePixelRatio. Zoomed
    // right out, the whole page of thirteen solids costs under 3 MB and
    // nothing needs unmounting at all -- yet a face budget unmounts
    // exactly as many solids as it does at 100%, which is the opposite
    // of what the hardware is asking for. Counting bytes makes the
    // budget a real safety valve: it relaxes completely when zoomed out
    // and tightens on a high-DPI display, which is when it is needed.
    textureBudget: 96 * 1024 * 1024,

    // How far outside the viewport a scene may be and still be a
    // candidate for mounting, in CSS pixels.
    margin: 260
  };

  var scenes = [];
  var options = Object.assign({}, DEFAULTS);
  var pending = null;
  var forced = null;

  function register(scene) {
    scenes.push(scene);
    scene._mounted = false;
    // Seed the flat stand-in straight away, so a scene always has
    // something in it even before the first scheduling pass decides
    // whether it can afford to be live.
    scene.unmount();
    schedule();
  }

  function configure(next) {
    Object.assign(options, next || {});
    schedule();
  }

  /** Distance from the viewport centre; Infinity when far out of view. */
  function rank(scene) {
    var rect = scene.container.getBoundingClientRect();
    var viewportHeight = global.innerHeight || 800;

    if (rect.bottom < -options.margin || rect.top > viewportHeight + options.margin) {
      return Infinity;
    }
    var centre = (rect.top + rect.bottom) / 2;
    return Math.abs(centre - viewportHeight / 2);
  }

  function schedule() {
    if (pending !== null) { return; }
    pending = global.requestAnimationFrame(function () {
      pending = null;
      apply();
    });
  }

  /**
   * Texture this scene's live faces would occupy, in bytes.
   *
   * cssFaceArea is fixed by the geometry; devicePixelRatio carries both
   * the display's density and the page's zoom level, and the texture
   * scales with its square.
   */
  function costOf(scene) {
    var dpr = global.devicePixelRatio || 1;
    return scene.cssFaceArea * dpr * dpr * 4;
  }

  function apply() {
    var ranked = scenes.map(function (scene) {
      return {
        scene: scene,
        // a scene the user is touching always wins
        score: scene === forced ? -1 : rank(scene)
      };
    }).sort(function (a, b) { return a.score - b.score; });

    var spent = 0;
    var blocked = false;
    var mountedAny = false;

    ranked.forEach(function (entry) {
      var scene = entry.scene;
      var cost = costOf(scene);
      var affordable;

      if (scene === forced || (scene.isBusy && scene.isBusy())) {
        // Whatever the user is touching stays live, and so does anything
        // still spinning. Unmounting a coasting solid kills the momentum
        // mid-flight and, worse, silently desyncs it: the controller
        // keeps integrating rotation that no longer has a mesh to draw
        // on, so the next mount snaps to a pose the user never saw.
        affordable = true;
      } else if (blocked || entry.score === Infinity) {
        affordable = false;
      } else if (!mountedAny || spent + cost <= options.textureBudget) {
        // The nearest in-view scene is always mounted, even if it alone
        // exceeds the budget; otherwise a single large solid on a
        // high-DPI display would leave the page with nothing live.
        affordable = true;
      } else {
        // Stop at the first scene that does not fit rather than
        // skipping it and squeezing in a smaller one further down the
        // ranking. Greedy fill leaves the budget tidier but mounts the
        // wrong set: a distant small solid gets built while a nearby
        // large one stays flat, which is backwards from the user's point
        // of view. Stopping here keeps the live set a strict prefix of
        // the ranking, so it is always the nearest solids.
        blocked = true;
        affordable = false;
      }

      if (affordable) {
        spent += cost;
        if (entry.score !== Infinity) { mountedAny = true; }
        if (!scene._mounted) {
          scene._mounted = true;
          scene.mount();
        }
      } else if (scene._mounted) {
        scene._mounted = false;
        scene.unmount();
      }
    });
  }

  /**
   * Promote a scene to the front of the ranking and mount it now. Called
   * when the user points at or focuses a scene, so an unmounted solid
   * becomes interactive on the same gesture that reaches for it.
   */
  function focus(scene) {
    forced = scene;
    if (!scene._mounted) {
      apply();
    }
  }

  function release(scene) {
    if (forced === scene) {
      forced = null;
      schedule();
    }
  }

  function listen() {
    ['scroll', 'resize', 'orientationchange'].forEach(function (name) {
      global.addEventListener(name, schedule, { passive: true });
    });

    // Page zoom changes devicePixelRatio without firing resize in every
    // engine, and zoom is exactly the event that brings every plate on
    // screen at once. Watch the ratio directly.
    if (global.matchMedia) {
      var watchZoom = function () {
        var query = global.matchMedia(
          '(resolution: ' + (global.devicePixelRatio || 1) + 'dppx)'
        );
        var once = function () {
          query.removeEventListener('change', once);
          schedule();
          watchZoom();
        };
        query.addEventListener('change', once);
      };
      watchZoom();
    }
  }

  listen();

  global.FaceBudget = {
    register:  register,
    configure: configure,
    schedule:  schedule,
    focus:     focus,
    release:   release,
    costOf: costOf,
    get stats() {
      var live = scenes.filter(function (s) { return s._mounted; });
      return {
        scenes: scenes.length,
        mounted: live.length,
        liveFaces: live.reduce(function (n, s) { return n + s.solid.frames.length; }, 0),
        liveBytes: live.reduce(function (n, s) { return n + costOf(s); }, 0),
        budget: options.textureBudget,
        dpr: global.devicePixelRatio || 1
      };
    }
  };

}(typeof globalThis !== 'undefined' ? globalThis : this));
