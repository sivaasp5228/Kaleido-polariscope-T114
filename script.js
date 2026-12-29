"use strict";

/**
 * G0847: Kaleido Polariscope
 * Core Canvas 2D engine, responsive viewport manager, input handler,
 * and interactive optical polarization loop.
 */
(() => {
  /* =========================================================================
   * 1. Configuration & Constants
   * ========================================================================= */
  const CONFIG = Object.freeze({
    title: "G0847: KALEIDO POLARISCOPE",
    logicalWidth: 1280,
    logicalHeight: 720,
    maxDpr: 2,
    maxDt: 0.05,
    apertureRadius: 270,
    rotateSpeedRad: 1.65,
    fineRotateScale: 0.32,
    emitterSpeed: 280,
    emitterMaxOffset: 135,
    wheelRotateStep: 0.055,
    lockThreshold: 0.965,
    lockHoldSeconds: 0.85,
    symmetryOptions: [6, 8, 10, 12],
    palette: {
      bgOuter: "#05070d",
      bgInner: "#0b1120",
      brass: "#d8b264",
      brassDim: "rgba(216, 178, 100, 0.32)",
      cyan: "#57e2e5",
      magenta: "#e85d9e",
      amber: "#f4c96b",
      white: "#eef4ff",
      muted: "rgba(238, 244, 255, 0.58)",
      panel: "rgba(7, 11, 20, 0.68)",
    },
  });

  /* =========================================================================
   * 2. Math & Angle Utilities
   * ========================================================================= */
  const TWO_PI = Math.PI * 2;

  function clamp(value, min, max) {
    return value < min ? min : value > max ? max : value;
  }

  function normalizeAngle(rad) {
    let a = rad % TWO_PI;
    if (a < 0) a += TWO_PI;
    return a;
  }

  function radToDeg(rad) {
    return (normalizeAngle(rad) * 180) / Math.PI;
  }

  /**
   * Malus's Law transmission intensity: I = cos^2(deltaTheta)
   * Returns a value in [0, 1].
   */
  function malusIntensity(angleA, angleB) {
    const c = Math.cos(angleA - angleB);
    return c * c;
  }

  function shortestAngleDelta(current, target) {
    let diff = ((target - current + Math.PI) % TWO_PI) - Math.PI;
    if (diff < -Math.PI) diff += TWO_PI;
    return diff;
  }

  /* =========================================================================
   * 3. Input Manager (Keyboard + Mouse / Pointer + Wheel)
   * ========================================================================= */
  class InputManager {
    constructor(canvas) {
      this.canvas = canvas;
      this.keys = new Set();
      this.pressedQueue = [];
      this.pointer = {
        x: CONFIG.logicalWidth * 0.5,
        y: CONFIG.logicalHeight * 0.5,
        screenX: 0,
        screenY: 0,
        active: false,
        down: false,
        inside: false,
      };
      this.wheelDelta = 0;
      this.transform = { scale: 1, offsetX: 0, offsetY: 0 };

      this._onKeyDown = this._onKeyDown.bind(this);
      this._onKeyUp = this._onKeyUp.bind(this);
      this._onPointerMove = this._onPointerMove.bind(this);
      this._onPointerDown = this._onPointerDown.bind(this);
      this._onPointerUp = this._onPointerUp.bind(this);
      this._onPointerLeave = this._onPointerLeave.bind(this);
      this._onWheel = this._onWheel.bind(this);
      this._onBlur = this._onBlur.bind(this);
    }

    attach() {
      window.addEventListener("keydown", this._onKeyDown);
      window.addEventListener("keyup", this._onKeyUp);
      window.addEventListener("blur", this._onBlur);

      this.canvas.addEventListener("pointermove", this._onPointerMove);
      this.canvas.addEventListener("pointerdown", this._onPointerDown);
      window.addEventListener("pointerup", this._onPointerUp);
      this.canvas.addEventListener("pointerleave", this._onPointerLeave);
      this.canvas.addEventListener("wheel", this._onWheel, { passive: false });
    }

    detach() {
      window.removeEventListener("keydown", this._onKeyDown);
      window.removeEventListener("keyup", this._onKeyUp);
      window.removeEventListener("blur", this._onBlur);

      this.canvas.removeEventListener("pointermove", this._onPointerMove);
      this.canvas.removeEventListener("pointerdown", this._onPointerDown);
      window.removeEventListener("pointerup", this._onPointerUp);
      this.canvas.removeEventListener("pointerleave", this._onPointerLeave);
      this.canvas.removeEventListener("wheel", this._onWheel);
    }

    setViewportTransform(scale, offsetX, offsetY) {
      this.transform.scale = scale;
      this.transform.offsetX = offsetX;
      this.transform.offsetY = offsetY;
    }

    isDown(code) {
      return this.keys.has(code);
    }

    consumePresses() {
      if (this.pressedQueue.length === 0) return [];
      const copy = this.pressedQueue;
      this.pressedQueue = [];
      return copy;
    }

    consumeWheel() {
      const d = this.wheelDelta;
      this.wheelDelta = 0;
      return d;
    }

    _updatePointerCoords(event) {
      const rect = this.canvas.getBoundingClientRect();
      this.pointer.screenX = event.clientX - rect.left;
      this.pointer.screenY = event.clientY - rect.top;
      this.pointer.x = (this.pointer.screenX - this.transform.offsetX) / this.transform.scale;
      this.pointer.y = (this.pointer.screenY - this.transform.offsetY) / this.transform.scale;
      this.pointer.active = true;
      this.pointer.inside = true;
    }

    _onKeyDown(event) {
      const preventCodes = new Set([
        "ArrowUp",
        "ArrowDown",
        "ArrowLeft",
        "ArrowRight",
        "Space",
      ]);
      if (preventCodes.has(event.code)) {
        event.preventDefault();
      }
      if (!event.repeat) {
        this.pressedQueue.push(event.code);
      }
      this.keys.add(event.code);
    }

    _onKeyUp(event) {
      this.keys.delete(event.code);
    }

    _onPointerMove(event) {
      this._updatePointerCoords(event);
    }

    _onPointerDown(event) {
      this._updatePointerCoords(event);
      this.pointer.down = true;
      this.pressedQueue.push("PointerDown");
    }

    _onPointerUp() {
      this.pointer.down = false;
    }

    _onPointerLeave() {
      this.pointer.inside = false;
    }

    _onWheel(event) {
      event.preventDefault();
      this.wheelDelta += Math.sign(event.deltaY);
    }

    _onBlur() {
      this.keys.clear();
      this.pointer.down = false;
    }
  }

  /* =========================================================================
   * 4. Game State & Optical Simulation
   * ========================================================================= */
  class PolariscopeGame {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d", { alpha: false });
      this.input = new InputManager(canvas);

      this.viewport = {
        width: window.innerWidth,
        height: window.innerHeight,
        dpr: 1,
        scale: 1,
        offsetX: 0,
        offsetY: 0,
      };

      this.state = {
        elapsed: 0,
        fps: 60,
        polarizerAngle: Math.PI * 0.12,
        targetAngle: Math.PI * 0.36,
        emitterX: 0,
        emitterY: 0,
        symmetryIndex: 1,
        symmetryCount: CONFIG.symmetryOptions[1],
        intensity: 0,
        lockProgress: 0,
        score: 0,
        harmonicsCaptured: 0,
        pulseFlash: 0,
        ripples: [],
        crystals: this._createInitialCrystals(),
      };

      this.rafId = 0;
      this.lastTimestamp = 0;
      this._fpsAccumulator = 0;
      this._fpsFrames = 0;

      this._onResize = this._onResize.bind(this);
      this._loop = this._loop.bind(this);
    }

    _createInitialCrystals() {
      const crystals = [];
      for (let i = 0; i < 9; i++) {
        const ring = 48 + (i % 3) * 58 + (i * 11) % 24;
        const baseAngle = (i / 9) * TWO_PI;
        crystals.push({
          radius: ring,
          angle: baseAngle,
          speed: (i % 2 === 0 ? 1 : -1) * (0.14 + (i % 4) * 0.045),
          size: 10 + (i % 3) * 6,
          sides: i % 2 === 0 ? 3 : 4,
          hueOffset: i * 38,
        });
      }
      return crystals;
    }

    start() {
      this._onResize();
      window.addEventListener("resize", this._onResize);
      this.input.attach();
      this.lastTimestamp = performance.now();
      this.rafId = requestAnimationFrame(this._loop);
    }

    destroy() {
      cancelAnimationFrame(this.rafId);
      window.removeEventListener("resize", this._onResize);
      this.input.detach();
    }

    _onResize() {
      const dpr = Math.min(window.devicePixelRatio || 1, CONFIG.maxDpr);
      const width = Math.max(1, window.innerWidth);
      const height = Math.max(1, window.innerHeight);

      this.viewport.width = width;
      this.viewport.height = height;
      this.viewport.dpr = dpr;

      this.canvas.width = Math.round(width * dpr);
      this.canvas.height = Math.round(height * dpr);
      this.canvas.style.width = `${width}px`;
      this.canvas.style.height = `${height}px`;

      const scaleX = width / CONFIG.logicalWidth;
      const scaleY = height / CONFIG.logicalHeight;
      const scale = Math.min(scaleX, scaleY);

      this.viewport.scale = scale;
      this.viewport.offsetX = (width - CONFIG.logicalWidth * scale) * 0.5;
      this.viewport.offsetY = (height - CONFIG.logicalHeight * scale) * 0.5;

      this.input.setViewportTransform(
        scale,
        this.viewport.offsetX,
        this.viewport.offsetY
      );
    }

    _spawnRipple(x, y, color, maxRadius) {
      this.state.ripples.push({
        x,
        y,
        radius: 12,
        maxRadius: maxRadius || CONFIG.apertureRadius,
        life: 0,
        duration: 0.75,
        color,
      });
    }

    _nextTarget() {
      const current = this.state.targetAngle;
      const offset = 0.55 + Math.random() * 1.45;
      const direction = Math.random() < 0.5 ? 1 : -1;
      this.state.targetAngle = normalizeAngle(current + offset * direction);
      this.state.lockProgress = 0;
    }

    _reset() {
      this.state.polarizerAngle = Math.PI * 0.12;
      this.state.targetAngle = Math.PI * 0.36;
      this.state.emitterX = 0;
      this.state.emitterY = 0;
      this.state.symmetryIndex = 1;
      this.state.symmetryCount = CONFIG.symmetryOptions[1];
      this.state.lockProgress = 0;
      this.state.score = 0;
      this.state.harmonicsCaptured = 0;
      this.state.pulseFlash = 0.4;
      this.state.ripples.length = 0;
      this._spawnRipple(0, 0, CONFIG.palette.cyan, CONFIG.apertureRadius * 0.9);
    }

    _handleDiscreteInputs() {
      const presses = this.input.consumePresses();
      for (const code of presses) {
        if (code === "Digit1") this._setSymmetry(0);
        else if (code === "Digit2") this._setSymmetry(1);
        else if (code === "Digit3") this._setSymmetry(2);
        else if (code === "Digit4") this._setSymmetry(3);
        else if (code === "KeyR") this._reset();
        else if (code === "Space") {
          this.state.pulseFlash = Math.max(this.state.pulseFlash, 0.55);
          this._spawnRipple(
            this.state.emitterX,
            this.state.emitterY,
            CONFIG.palette.amber,
            CONFIG.apertureRadius * 0.85
          );
          if (this.state.intensity >= CONFIG.lockThreshold) {
            this._completeCapture();
          }
        }
      }
    }

    _setSymmetry(index) {
      if (index < 0 || index >= CONFIG.symmetryOptions.length) return;
      this.state.symmetryIndex = index;
      this.state.symmetryCount = CONFIG.symmetryOptions[index];
      this._spawnRipple(0, 0, CONFIG.palette.magenta, CONFIG.apertureRadius * 0.72);
    }

    _completeCapture() {
      const bonus = 100 + this.state.symmetryCount * 10;
      this.state.score += bonus;
      this.state.harmonicsCaptured += 1;
      this.state.pulseFlash = 1.0;
      this._spawnRipple(0, 0, CONFIG.palette.amber, CONFIG.apertureRadius * 1.12);
      this._spawnRipple(
        this.state.emitterX,
        this.state.emitterY,
        CONFIG.palette.cyan,
        CONFIG.apertureRadius * 0.78
      );
      this._nextTarget();
    }

    _update(dt) {
      this.state.elapsed += dt;
      this._fpsAccumulator += dt;
      this._fpsFrames += 1;
      if (this._fpsAccumulator >= 0.5) {
        this.state.fps = Math.round(this._fpsFrames / this._fpsAccumulator);
        this._fpsAccumulator = 0;
        this._fpsFrames = 0;
      }

      this._handleDiscreteInputs();

      const fine =
        this.input.isDown("ShiftLeft") || this.input.isDown("ShiftRight");
      const rotSpeed =
        CONFIG.rotateSpeedRad * (fine ? CONFIG.fineRotateScale : 1);

      // Keyboard rotation: Q/E
      if (this.input.isDown("KeyQ")) {
        this.state.polarizerAngle = normalizeAngle(
          this.state.polarizerAngle - rotSpeed * dt
        );
      }
      if (this.input.isDown("KeyE")) {
        this.state.polarizerAngle = normalizeAngle(
          this.state.polarizerAngle + rotSpeed * dt
        );
      }

      // Mouse wheel rotation
      const wheel = this.input.consumeWheel();
      if (wheel !== 0) {
        this.state.polarizerAngle = normalizeAngle(
          this.state.polarizerAngle +
            wheel * CONFIG.wheelRotateStep * (fine ? 0.5 : 1)
        );
      }

      // Keyboard emitter offset: WASD / Arrow Keys
      let moveX = 0;
      let moveY = 0;
      if (this.input.isDown("KeyA") || this.input.isDown("ArrowLeft")) moveX -= 1;
      if (this.input.isDown("KeyD") || this.input.isDown("ArrowRight")) moveX += 1;
      if (this.input.isDown("KeyW") || this.input.isDown("ArrowUp")) moveY -= 1;
      if (this.input.isDown("KeyS") || this.input.isDown("ArrowDown")) moveY += 1;

      if (moveX !== 0 || moveY !== 0) {
        const len = Math.hypot(moveX, moveY);
        this.state.emitterX += (moveX / len) * CONFIG.emitterSpeed * dt;
        this.state.emitterY += (moveY / len) * CONFIG.emitterSpeed * dt;
      } else if (this.input.pointer.down && this.input.pointer.inside) {
        // Dragging inside the viewport smoothly guides the emitter & angle
        const cx = CONFIG.logicalWidth * 0.5;
        const cy = CONFIG.logicalHeight * 0.5;
        const dx = this.input.pointer.x - cx;
        const dy = this.input.pointer.y - cy;
        this.state.emitterX += (dx * 0.65 - this.state.emitterX) * Math.min(1, dt * 10);
        this.state.emitterY += (dy * 0.65 - this.state.emitterY) * Math.min(1, dt * 10);
        const pointerAngle = Math.atan2(dy, dx);
        const delta = shortestAngleDelta(this.state.polarizerAngle, pointerAngle);
        this.state.polarizerAngle = normalizeAngle(
          this.state.polarizerAngle + delta * Math.min(1, dt * 8)
        );
      }

      // Constrain emitter inside polariscope optical field
      const offsetDist = Math.hypot(this.state.emitterX, this.state.emitterY);
      if (offsetDist > CONFIG.emitterMaxOffset) {
        const s = CONFIG.emitterMaxOffset / offsetDist;
        this.state.emitterX *= s;
        this.state.emitterY *= s;
      }

      // Update Malus's Law transmission intensity
      const intensity = malusIntensity(
        this.state.polarizerAngle,
        this.state.targetAngle
      );
      this.state.intensity = intensity;

      // Harmonic lock progress
      if (intensity >= CONFIG.lockThreshold) {
        this.state.lockProgress = clamp(
          this.state.lockProgress + dt / CONFIG.lockHoldSeconds,
          0,
          1
        );
        if (this.state.lockProgress >= 1) {
          this._completeCapture();
        }
      } else {
        this.state.lockProgress = Math.max(
          0,
          this.state.lockProgress - dt * 0.9
        );
      }

      // Decay flash
      this.state.pulseFlash = Math.max(0, this.state.pulseFlash - dt * 2.1);

      // Animate crystals
      const speedScale = 0.55 + intensity * 1.15;
      for (const crystal of this.state.crystals) {
        crystal.angle = normalizeAngle(
          crystal.angle + crystal.speed * speedScale * dt
        );
      }

      // Animate ripples
      for (let i = this.state.ripples.length - 1; i >= 0; i--) {
        const r = this.state.ripples[i];
        r.life += dt;
        const t = r.life / r.duration;
        if (t >= 1) {
          this.state.ripples.splice(i, 1);
        } else {
          r.radius = 12 + (r.maxRadius - 12) * (1 - Math.pow(1 - t, 3));
        }
      }
    }

    _render() {
      const ctx = this.ctx;
      const { width, height, dpr, scale, offsetX, offsetY } = this.viewport;

      // Clear full physical viewport
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = CONFIG.palette.bgOuter;
      ctx.fillRect(0, 0, width, height);

      // Subtle full-screen radial ambience
      const bgGrad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        20,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.6
      );
      bgGrad.addColorStop(0, "rgba(22, 34, 64, 0.52)");
      bgGrad.addColorStop(1, "rgba(5, 7, 13, 0)");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Switch to responsive logical coordinate space
      ctx.setTransform(
        dpr * scale,
        0,
        0,
        dpr * scale,
        dpr * offsetX,
        dpr * offsetY
      );

      const cx = CONFIG.logicalWidth * 0.5;
      const cy = CONFIG.logicalHeight * 0.5;

      this._renderPolariscopeField(ctx, cx, cy);
      this._renderOuterRing(ctx, cx, cy);
      this._renderHUD(ctx);
    }

    _renderPolariscopeField(ctx, cx, cy) {
      const R = CONFIG.apertureRadius;
      const {
        elapsed,
        polarizerAngle,
        targetAngle,
        emitterX,
        emitterY,
        symmetryCount,
        intensity,
        lockProgress,
        pulseFlash,
        crystals,
        ripples,
      } = this.state;

      ctx.save();
      ctx.translate(cx, cy);

      // Clip interior optical aperture
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, TWO_PI);
      ctx.clip();

      // Interior base gradient
      const fieldGrad = ctx.createRadialGradient(
        emitterX * 0.5,
        emitterY * 0.5,
        8,
        0,
        0,
        R
      );
      const glowAlpha = 0.22 + intensity * 0.32 + pulseFlash * 0.2;
      fieldGrad.addColorStop(0, `rgba(87, 226, 229, ${glowAlpha.toFixed(3)})`);
      fieldGrad.addColorStop(0.55, `rgba(22, 26, 52, 0.92)`);
      fieldGrad.addColorStop(1, "#05070d");
      ctx.fillStyle = fieldGrad;
      ctx.fillRect(-R, -R, R * 2, R * 2);

      // Interference rings
      const ringCount = 5;
      for (let i = 1; i <= ringCount; i++) {
        const rr = (R / (ringCount + 0.5)) * i;
        ctx.beginPath();
        ctx.arc(0, 0, rr, 0, TWO_PI);
        ctx.strokeStyle =
          i % 2 === 0
            ? `rgba(244, 201, 107, ${(0.08 + intensity * 0.14).toFixed(3)})`
            : `rgba(87, 226, 229, ${(0.07 + intensity * 0.12).toFixed(3)})`;
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }

      // Kaleidoscopic radial symmetry blades
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const sector = TWO_PI / symmetryCount;

      for (let s = 0; s < symmetryCount; s++) {
        ctx.save();
        ctx.rotate(s * sector + polarizerAngle * 0.5);
        if (s % 2 === 1) {
          ctx.scale(1, -1);
        }

        // Primary polarized beam ray
        const rayGrad = ctx.createLinearGradient(0, 0, R, 0);
        const hue = (180 + (1 - intensity) * 120 + elapsed * 14) % 360;
        rayGrad.addColorStop(
          0,
          `hsla(${hue.toFixed(0)}, 90%, 72%, ${(0.18 + intensity * 0.28).toFixed(3)})`
        );
        rayGrad.addColorStop(
          0.65,
          `hsla(${((hue + 40) % 360).toFixed(0)}, 85%, 60%, ${(0.08 + intensity * 0.2).toFixed(3)})`
        );
        rayGrad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = rayGrad;
        ctx.beginPath();
        ctx.moveTo(emitterX * 0.2, emitterY * 0.2);
        ctx.lineTo(R, -Math.tan(sector * 0.22) * R);
        ctx.lineTo(R, Math.tan(sector * 0.22) * R);
        ctx.closePath();
        ctx.fill();

        // Refracted crystal facets
        for (const c of crystals) {
          const px = Math.cos(c.angle) * c.radius + emitterX * 0.28;
          const py = Math.sin(c.angle) * c.radius + emitterY * 0.28;
          const cHue = (hue + c.hueOffset) % 360;
          const alpha = 0.14 + intensity * 0.34;
          ctx.fillStyle = `hsla(${cHue.toFixed(0)}, 92%, 68%, ${alpha.toFixed(3)})`;
          ctx.beginPath();
          for (let v = 0; v < c.sides; v++) {
            const va = (v / c.sides) * TWO_PI + elapsed * 0.4 + c.angle;
            const vx = px + Math.cos(va) * c.size;
            const vy = py + Math.sin(va) * c.size;
            if (v === 0) ctx.moveTo(vx, vy);
            else ctx.lineTo(vx, vy);
          }
          ctx.closePath();
          ctx.fill();
        }

        ctx.restore();
      }
      ctx.restore();

      // Target polarization axis (dashed amber)
      ctx.save();
      ctx.rotate(targetAngle);
      ctx.setLineDash([8, 8]);
      ctx.strokeStyle = "rgba(244, 201, 107, 0.72)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-R, 0);
      ctx.lineTo(R, 0);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Player polarizer axis (solid cyan -> amber at lock)
      ctx.save();
      ctx.rotate(polarizerAngle);
      const axisColor =
        intensity >= CONFIG.lockThreshold
          ? CONFIG.palette.amber
          : CONFIG.palette.cyan;
      ctx.strokeStyle = axisColor;
      ctx.lineWidth = 2.5 + intensity * 1.5;
      ctx.beginPath();
      ctx.moveTo(-R + 8, 0);
      ctx.lineTo(R - 8, 0);
      ctx.stroke();

      // Axis end markers
      ctx.fillStyle = axisColor;
      ctx.beginPath();
      ctx.arc(R - 14, 0, 5, 0, TWO_PI);
      ctx.arc(-R + 14, 0, 5, 0, TWO_PI);
      ctx.fill();
      ctx.restore();

      // Emitter aperture node
      ctx.save();
      ctx.translate(emitterX, emitterY);
      const nodeRadius = 11 + intensity * 4;
      ctx.beginPath();
      ctx.arc(0, 0, nodeRadius, 0, TWO_PI);
      ctx.fillStyle = `rgba(238, 244, 255, ${(0.28 + intensity * 0.6).toFixed(3)})`;
      ctx.fill();
      ctx.strokeStyle = axisColor;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      // Optical ripples
      for (const r of ripples) {
        const alpha = 1 - r.life / r.duration;
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.radius, 0, TWO_PI);
        ctx.strokeStyle = r.color;
        ctx.globalAlpha = alpha * 0.75;
        ctx.lineWidth = 2.5 * alpha + 0.5;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Harmonic lock progress arc
      if (lockProgress > 0) {
        ctx.beginPath();
        ctx.arc(0, 0, R - 10, -Math.PI * 0.5, -Math.PI * 0.5 + TWO_PI * lockProgress);
        ctx.strokeStyle = CONFIG.palette.amber;
        ctx.lineWidth = 5;
        ctx.stroke();
      }

      ctx.restore();
    }

    _renderOuterRing(ctx, cx, cy) {
      const R = CONFIG.apertureRadius;
      ctx.save();
      ctx.translate(cx, cy);

      // Outer brass bezel
      ctx.beginPath();
      ctx.arc(0, 0, R + 2, 0, TWO_PI);
      ctx.strokeStyle = CONFIG.palette.brass;
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, R + 18, 0, TWO_PI);
      ctx.strokeStyle = CONFIG.palette.brassDim;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Degree vernier ticks
      for (let deg = 0; deg < 360; deg += 5) {
        const rad = (deg * Math.PI) / 180;
        const isMajor = deg % 30 === 0;
        const isMid = deg % 15 === 0;
        const inner = R + 4;
        const outer = R + (isMajor ? 16 : isMid ? 12 : 8);
        ctx.beginPath();
        ctx.moveTo(Math.cos(rad) * inner, Math.sin(rad) * inner);
        ctx.lineTo(Math.cos(rad) * outer, Math.sin(rad) * outer);
        ctx.strokeStyle = isMajor
          ? CONFIG.palette.brass
          : "rgba(216, 178, 100, 0.4)";
        ctx.lineWidth = isMajor ? 2 : 1;
        ctx.stroke();
      }

      // Target angle chevron outside bezel
      const tRad = this.state.targetAngle;
      ctx.save();
      ctx.rotate(tRad);
      ctx.fillStyle = CONFIG.palette.amber;
      ctx.beginPath();
      ctx.moveTo(R + 22, 0);
      ctx.lineTo(R + 32, -6);
      ctx.lineTo(R + 32, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.restore();
    }

    _renderHUD(ctx) {
      const {
        polarizerAngle,
        targetAngle,
        symmetryCount,
        intensity,
        score,
        harmonicsCaptured,
        fps,
      } = this.state;

      const pct = Math.round(intensity * 100);

      // Top-left title & score
      ctx.save();
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.font = "700 18px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = CONFIG.palette.brass;
      ctx.fillText(CONFIG.title, 28, 24);

      ctx.font = "500 13px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = CONFIG.palette.muted;
      ctx.fillText(
        `SCORE ${score}   |   HARMONICS ${harmonicsCaptured}   |   SYMMETRY ${symmetryCount}-FOLD`,
        28,
        50
      );

      // Top-right telemetry
      ctx.textAlign = "right";
      ctx.font = "600 13px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle =
        intensity >= CONFIG.lockThreshold
          ? CONFIG.palette.amber
          : CONFIG.palette.cyan;
      ctx.fillText(`ALIGNMENT ${pct}%`, CONFIG.logicalWidth - 28, 26);

      ctx.font = "500 12px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = CONFIG.palette.muted;
      ctx.fillText(
        `POL ${radToDeg(polarizerAngle).toFixed(1)}°  /  TGT ${radToDeg(targetAngle).toFixed(1)}°  ·  ${fps} FPS`,
        CONFIG.logicalWidth - 28,
        48
      );

      // Bottom-center controls hint
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.font = "500 12px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = "rgba(238, 244, 255, 0.5)";
      ctx.fillText(
        "Q/E or Wheel: Rotate Polarizer  ·  WASD/Arrows or Drag: Shift Emitter  ·  1-4: Symmetry  ·  Space: Pulse  ·  R: Reset",
        CONFIG.logicalWidth * 0.5,
        CONFIG.logicalHeight - 20
      );
      ctx.restore();
    }

    _loop(timestamp) {
      const rawDt = (timestamp - this.lastTimestamp) / 1000;
      this.lastTimestamp = timestamp;
      const dt = clamp(rawDt, 0, CONFIG.maxDt);

      this._update(dt);
      this._render();

      this.rafId = requestAnimationFrame(this._loop);
    }
  }

  /* =========================================================================
   * 5. Bootstrap
   * ========================================================================= */
  const canvas = document.getElementById("game-canvas");
  if (!canvas) {
    throw new Error("G0847: #game-canvas element not found.");
  }

  const game = new PolariscopeGame(canvas);
  game.start();

  // Expose minimal read-only handle for debugging
  window.__KALEIDO_POLARISCOPE__ = {
    getState: () => ({
      score: game.state.score,
      harmonicsCaptured: game.state.harmonicsCaptured,
      intensity: game.state.intensity,
      symmetryCount: game.state.symmetryCount,
      polarizerDeg: radToDeg(game.state.polarizerAngle),
      targetDeg: radToDeg(game.state.targetAngle),
    }),
  };
})();
