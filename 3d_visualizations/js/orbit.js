/* =====================================================================
 * orbit.js — trackball drag controller
 * ---------------------------------------------------------------------
 * Descended from v1's cubeslider.js, with the state made per-instance so
 * a page can carry several independent scenes, and the input path
 * collapsed from two hand-written stacks (mouse + touch) to one.
 *
 * WHY POINTER EVENTS INSTEAD OF THE v1 MOUSE/TOUCH SPLIT
 *
 * v1 maintained parallel mousedown/mousemove/mouseup and
 * touchstart/touchmove/touchend/touchcancel paths, each with its own
 * blur guard and listener bookkeeping. That was the right call for the
 * compatibility target at the time, and it worked. Pointer Events now
 * subsume both across every current engine, and two of v1's awkward
 * corners fall out for free:
 *
 *   * Dragging beyond the element. v1 solved this by attaching the move
 *     and up listeners to `window`. setPointerCapture does it properly:
 *     the element keeps receiving events until the gesture ends,
 *     including off-window, so there is nothing to leak.
 *
 *   * Page scrolling during a drag. v1 called preventDefault on every
 *     touchmove. `touch-action: none` in CSS states the intent once,
 *     declaratively, and lets the compositor act on it without waiting
 *     to see whether the handler will cancel -- which is also why it
 *     does not trip the passive-listener warning.
 *
 * The two real lessons from v1 are kept: guard against a second pointer
 * mid-gesture, and treat loss of focus as a gesture end rather than
 * letting a stale "button is down" flag survive it.
 *
 * FIXES CARRIED OVER FROM v1
 *
 *   * v1's rotation_delta divided by the rotation angle before checking
 *     it, so a zero-movement event produced NaN axis components that had
 *     to be caught at the call site. Rodrigues in vecmath.js returns the
 *     identity for a zero axis-angle instead.
 *   * v1 leaked a 'blur' listener on every touch gesture: doTouchStart
 *     added it, doTouchCancel removed the other three but not that one.
 *   * v1 called gram_schmidt(rotation_state) and discarded the result;
 *     it worked only because the function also mutated its argument.
 *     orthonormalize() is pure and its result is assigned.
 *   * v1 used e.movementX/Y, which several engines report inconsistently
 *     across DPI scaling and after pointer lock. Deltas are differenced
 *     from clientX/clientY here instead.
 * ===================================================================== */

(function (global) {
  'use strict';

  var V = global.VecMath;

  var DEFAULTS = {
    sensitivity:  0.01,   // radians of rotation per pixel of drag
    inertia:      true,
    damping:      0.94,   // per-frame velocity decay when coasting
    minSpin:      0.0004, // below this the coast stops
    keyStep:      0.18    // radians per arrow-key press
  };

  function OrbitController(element, options) {
    options = options || {};

    this.element     = element;
    this.sensitivity = options.sensitivity != null ? options.sensitivity : DEFAULTS.sensitivity;
    this.inertia     = options.inertia     != null ? options.inertia     : DEFAULTS.inertia;
    this.damping     = options.damping     != null ? options.damping     : DEFAULTS.damping;
    this.minSpin     = options.minSpin     != null ? options.minSpin     : DEFAULTS.minSpin;
    this.keyStep     = options.keyStep     != null ? options.keyStep     : DEFAULTS.keyStep;
    this.onChange    = options.onChange || function () {};

    // Fired when the scene starts moving and when it finally comes to
    // rest. "At rest" means the pointer is up AND the inertial coast has
    // finished -- a scene is still busy while it is spinning, and
    // anything that tears it down in between kills the momentum and
    // desyncs the rotation from what is on screen.
    this.onActiveChange = options.onActiveChange || function () {};
    this.active = false;

    this.initial   = options.initial ? options.initial : V.identity();
    this.rotation  = this.initial;
    this.pointerId = null;
    this.lastX     = 0;
    this.lastY     = 0;
    this.velocity  = [0, 0, 0];
    this.frame     = null;

    this._onPointerDown   = this._handlePointerDown.bind(this);
    this._onPointerMove   = this._handlePointerMove.bind(this);
    this._onPointerFinish = this._handlePointerFinish.bind(this);
    this._onKeyDown       = this._handleKeyDown.bind(this);
    this._onWindowBlur    = this._handlePointerFinish.bind(this);
    this._coast           = this._coastStep.bind(this);

    element.addEventListener('pointerdown', this._onPointerDown);
    element.addEventListener('pointermove', this._onPointerMove);
    element.addEventListener('pointerup', this._onPointerFinish);
    element.addEventListener('pointercancel', this._onPointerFinish);
    element.addEventListener('keydown', this._onKeyDown);
    global.addEventListener('blur', this._onWindowBlur);

    this.onChange(this.rotation);
  }

  /* ---------------------------------------------------------------- */
  /* Rotation accumulation                                            */
  /* ---------------------------------------------------------------- */

  /**
   * Convert a screen-space drag into an axis-angle vector.
   *
   * CSS screen space is X-right, Y-DOWN. Dragging right should carry the
   * near face rightwards, which is a positive rotation about the Y axis;
   * dragging down should carry it downwards, which is a NEGATIVE rotation
   * about X. Hence (-dy, +dx, 0). Both directions are pinned by tests in
   * test/geometry_test.js rather than by squinting at the screen.
   */
  OrbitController.prototype._axisAngleFromDrag = function (dx, dy) {
    return [-dy * this.sensitivity, dx * this.sensitivity, 0];
  };

  /**
   * Apply an incremental rotation.
   *
   * PRE-multiplied: R <- D R. The drag axis is expressed in screen space,
   * which is the frame the solid already sits in after R, so the new
   * rotation composes on the outside. Post-multiplying would apply the
   * drag in the solid's own rotated frame, and the object would feel like
   * it fought the cursor once it was away from the identity.
   */
  OrbitController.prototype.applyDelta = function (axisAngle) {
    var delta = V.rotationFromAxisAngle(axisAngle);
    this.rotation = V.orthonormalize(V.matmul(delta, this.rotation));
    this.onChange(this.rotation);
  };

  OrbitController.prototype.setRotation = function (M) {
    this.rotation = V.orthonormalize(M);
    this.velocity = [0, 0, 0];
    this.onChange(this.rotation);
  };

  OrbitController.prototype.reset = function () {
    this.setRotation(this.initial);
  };

  /* ---------------------------------------------------------------- */
  /* Pointer handling                                                 */
  /* ---------------------------------------------------------------- */

  OrbitController.prototype._handlePointerDown = function (e) {
    // A gesture is already in progress: this is a second finger. v1's
    // lesson -- bail out rather than interleave two pointers' deltas.
    if (this.pointerId !== null) { return; }
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') { return; }

    this.pointerId = e.pointerId;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.velocity = [0, 0, 0];
    this._stopCoasting();

    if (this.element.setPointerCapture) {
      try { this.element.setPointerCapture(e.pointerId); } catch (err) { /* non-fatal */ }
    }
    this.element.classList.add('is-dragging');
    this._setActive(true);
    e.preventDefault();
  };

  OrbitController.prototype._handlePointerMove = function (e) {
    if (this.pointerId === null || e.pointerId !== this.pointerId) { return; }

    var dx = e.clientX - this.lastX;
    var dy = e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;

    if (dx === 0 && dy === 0) { return; }

    var axisAngle = this._axisAngleFromDrag(dx, dy);
    this.velocity = axisAngle;
    this.applyDelta(axisAngle);
    e.preventDefault();
  };

  OrbitController.prototype._handlePointerFinish = function (e) {
    if (this.pointerId === null) { return; }
    if (e && e.pointerId !== undefined && e.pointerId !== this.pointerId) { return; }

    if (e && e.pointerId !== undefined && this.element.releasePointerCapture) {
      try { this.element.releasePointerCapture(e.pointerId); } catch (err) { /* already gone */ }
    }

    this.pointerId = null;
    this.element.classList.remove('is-dragging');

    if (this.inertia && V.norm(this.velocity) > this.minSpin) {
      this._startCoasting();      // still busy: the coast is running
    } else {
      this._setActive(false);
    }
  };

  /**
   * `is-active` is what the stylesheet hangs will-change on, and what
   * the face budget reads to know a scene must stay live. It covers the
   * drag and the coast that follows it, and nothing else. A standing
   * will-change on every mesh instead promises the compositor to keep
   * every face layer resident forever.
   */
  OrbitController.prototype._setActive = function (on) {
    if (this.active === on) { return; }
    this.active = on;
    this.element.classList.toggle('is-active', on);
    this.onActiveChange(on);
  };

  /** True while the pointer is down or the solid is still coasting. */
  OrbitController.prototype.isBusy = function () {
    return this.pointerId !== null || this.frame !== null;
  };

  /* ---------------------------------------------------------------- */
  /* Inertia                                                          */
  /* ---------------------------------------------------------------- */

  OrbitController.prototype._startCoasting = function () {
    if (this.frame === null) {
      this.frame = global.requestAnimationFrame(this._coast);
    }
  };

  OrbitController.prototype._stopCoasting = function () {
    if (this.frame !== null) {
      global.cancelAnimationFrame(this.frame);
      this.frame = null;
    }
  };

  OrbitController.prototype._coastStep = function () {
    this.frame = null;

    if (V.norm(this.velocity) < this.minSpin) {
      this.velocity = [0, 0, 0];
      // Coast finished: now the scene is genuinely at rest.
      if (this.pointerId === null) {
        this._setActive(false);
      }
      return;
    }

    this.applyDelta(this.velocity);
    this.velocity = V.scale(this.damping, this.velocity);
    this.frame = global.requestAnimationFrame(this._coast);
  };

  /* ---------------------------------------------------------------- */
  /* Keyboard                                                         */
  /* ---------------------------------------------------------------- */

  OrbitController.prototype._handleKeyDown = function (e) {
    var step = this.keyStep;
    var axisAngle = null;

    switch (e.key) {
      case 'ArrowLeft':  axisAngle = [0, -step, 0]; break;
      case 'ArrowRight': axisAngle = [0,  step, 0]; break;
      case 'ArrowUp':    axisAngle = [ step, 0, 0]; break;
      case 'ArrowDown':  axisAngle = [-step, 0, 0]; break;
      case 'Home':       this.reset(); e.preventDefault(); return;
      default: return;
    }

    this._stopCoasting();
    this.applyDelta(axisAngle);
    e.preventDefault();
  };

  /* ---------------------------------------------------------------- */

  OrbitController.prototype.destroy = function () {
    this._stopCoasting();
    this.element.removeEventListener('pointerdown', this._onPointerDown);
    this.element.removeEventListener('pointermove', this._onPointerMove);
    this.element.removeEventListener('pointerup', this._onPointerFinish);
    this.element.removeEventListener('pointercancel', this._onPointerFinish);
    this.element.removeEventListener('keydown', this._onKeyDown);
    global.removeEventListener('blur', this._onWindowBlur);
  };

  global.OrbitController = OrbitController;

}(typeof globalThis !== 'undefined' ? globalThis : this));
