"use strict";

/**
 * G0847: Kaleido Polariscope
 * Phase 2: Structured game-state management system with full Canvas 2D
 * state transitions, level progression, pause/resume, victory & game over.
 */
(() => {
  /* =========================================================================
   * 1. Configuration, States & Levels
   * ========================================================================= */
  const GAME_STATES = Object.freeze({
    MAIN_MENU: "main_menu",
    LEVEL_SELECT: "level_select",
    PLAYING: "playing",
    PAUSED: "paused",
    LEVEL_COMPLETED: "level_completed",
    GAME_OVER: "game_over",
  });

  const LEVELS = Object.freeze([
    {
      id: 1,
      name: "Prism Dawn",
      symmetryIndex: 0, // 6-fold
      requiredHarmonics: 3,
      timeLimit: 60,
      lockThreshold: 0.93,
      lockHoldSeconds: 0.65,
      targetDriftSpeed: 0,
      hueShift: 0,
      guided: true,
    },
    {
      id: 2,
      name: "Chromatic Axis",
      symmetryIndex: 1, // 8-fold
      requiredHarmonics: 4,
      timeLimit: 52,
      lockThreshold: 0.955,
      lockHoldSeconds: 0.72,
      targetDriftSpeed: 0.1,
      hueShift: 45,
      advanced: true,
    },
    {
      id: 3,
      name: "Vernier Drift",
      symmetryIndex: 2, // 10-fold
      requiredHarmonics: 5,
      timeLimit: 58,
      lockThreshold: 0.962,
      lockHoldSeconds: 0.78,
      targetDriftSpeed: 0.15,
      hueShift: 110,
      advanced: true,
    },
    {
      id: 4,
      name: "Harmonic Eclipse",
      symmetryIndex: 3, // 12-fold
      requiredHarmonics: 6,
      timeLimit: 65,
      lockThreshold: 0.968,
      lockHoldSeconds: 0.82,
      targetDriftSpeed: 0.2,
      hueShift: 185,
      advanced: true,
    },
    {
      id: 5,
      name: "Obsidian Prism",
      symmetryIndex: 3, // 12-fold
      requiredHarmonics: 7,
      timeLimit: 68,
      lockThreshold: 0.974,
      lockHoldSeconds: 0.86,
      targetDriftSpeed: 0.26,
      hueShift: 245,
      advanced: true,
    },
    {
      id: 6,
      name: "Sovereign Apex",
      symmetryIndex: 3, // 12-fold
      requiredHarmonics: 8,
      timeLimit: 72,
      lockThreshold: 0.98,
      lockHoldSeconds: 0.9,
      targetDriftSpeed: 0.32,
      hueShift: 310,
      advanced: true,
    },
  ]);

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
    wheelRotateStep: 0.12,
    symmetryOptions: [6, 8, 10, 12],
    palette: {
      bgOuter: "#040712",
      bgInner: "#0b1128",
      leadDark: "#070b18",
      brass: "#d8b264",
      brassDim: "rgba(216, 178, 100, 0.36)",
      cyan: "#38e8ff",
      violet: "#9a6bff",
      violetDim: "rgba(139, 92, 246, 0.28)",
      magenta: "#e85d9e",
      amber: "#f4d284",
      danger: "#ff6b7a",
      white: "#eef4ff",
      muted: "rgba(238, 244, 255, 0.66)",
      panel: "rgba(6, 10, 24, 0.86)",
      panelBorder: "rgba(216, 178, 100, 0.52)",
      buttonIdle: "rgba(16, 24, 52, 0.9)",
      buttonHover: "rgba(44, 54, 104, 0.96)",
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

  function pointInRect(px, py, rect) {
    return (
      px >= rect.x &&
      px <= rect.x + rect.w &&
      py >= rect.y &&
      py <= rect.y + rect.h
    );
  }

  function pointInRotatedRect(px, py, rx, ry, rw, rh, angle) {
    const dx = px - rx;
    const dy = py - ry;
    const cos = Math.cos(-angle);
    const sin = Math.sin(-angle);
    const localX = dx * cos - dy * sin;
    const localY = dx * sin + dy * cos;
    return Math.abs(localX) <= rw * 0.5 && Math.abs(localY) <= rh * 0.5;
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  const PREVENT_KEY_CODES = new Set([
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "Space",
  ]);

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
        moved: false,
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
      window.addEventListener("wheel", this._onWheel, { passive: false });
    }

    detach() {
      window.removeEventListener("keydown", this._onKeyDown);
      window.removeEventListener("keyup", this._onKeyUp);
      window.removeEventListener("blur", this._onBlur);

      this.canvas.removeEventListener("pointermove", this._onPointerMove);
      this.canvas.removeEventListener("pointerdown", this._onPointerDown);
      window.removeEventListener("pointerup", this._onPointerUp);
      this.canvas.removeEventListener("pointerleave", this._onPointerLeave);
      window.removeEventListener("wheel", this._onWheel);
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

    consumePointerMoved() {
      const m = this.pointer.moved;
      this.pointer.moved = false;
      return m;
    }

    _updatePointerCoords(event) {
      const rect = this.canvas.getBoundingClientRect();
      this.pointer.screenX = event.clientX - rect.left;
      this.pointer.screenY = event.clientY - rect.top;
      this.pointer.x =
        (this.pointer.screenX - this.transform.offsetX) / this.transform.scale;
      this.pointer.y =
        (this.pointer.screenY - this.transform.offsetY) / this.transform.scale;
      this.pointer.active = true;
      this.pointer.moved = true;
      this.pointer.inside = true;
    }

    _onKeyDown(event) {
      if (PREVENT_KEY_CODES.has(event.code)) {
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
   * 4. Polariscope Game Engine & State Machine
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

      this.currentState = GAME_STATES.MAIN_MENU;
      this.previousState = null;
      this.uiButtons = [];
      this.menuFocusIndex = 0;
      this.showControlsModal = false;
      this.buttonHoverMap = new Map();
      this.audioCtx = null;
      this.gameplayObjects = null;

      this.state = {
        elapsed: 0,
        fps: 60,
        soundEnabled: true,
        masterVolume: 0.8,
        lastRotTick: 0,
        levelIndex: 0,
        unlockedLevel: LEVELS.length - 1,
        bestScore: 0,
        levelScore: 0,
        totalScore: 0,
        timeRemaining: LEVELS[0].timeLimit,
        polarizerAngle: Math.PI * 0.12,
        targetAngle: Math.PI * 0.36,
        targetDriftDir: 1,
        emitterX: 0,
        emitterY: 0,
        symmetryIndex: LEVELS[0].symmetryIndex,
        symmetryCount: CONFIG.symmetryOptions[LEVELS[0].symmetryIndex],
        intensity: 0,
        lockProgress: 0,
        harmonicsCaptured: 0,
        pulseFlash: 0,
        alignmentZone: "partial",
        stealthExposure: 0,
        gameOverReason: "Time expired before objective",
        stabilityBonus: 0,
        timeBonus: 0,
        ripples: [],
        crystals: [],
        motes: [],
      };

      this.glassTexture = null;

      this.stateHandlers = this._buildStateHandlers();

      this.rafId = 0;
      this.lastTimestamp = 0;
      this._fpsAccumulator = 0;
      this._fpsFrames = 0;

      this._onResize = this._onResize.bind(this);
      this._loop = this._loop.bind(this);
    }

    /* -----------------------------------------------------------------------
     * Reusable Lifecycle / Initialization Helpers
     * ----------------------------------------------------------------------- */
    init() {
      this.state.crystals = this._createInitialCrystals();
      this.state.motes = this._createAmbientMotes();
      this.glassTexture = this._createGlassTexture();
      this.gameplayObjects = this._createGameplayObjects();
      this._onResize();
      window.addEventListener("resize", this._onResize);
      this.input.attach();
      this.transitionTo(GAME_STATES.MAIN_MENU);
      this.lastTimestamp = performance.now();
      this.rafId = requestAnimationFrame(this._loop);
    }

    start() {
      this.init();
    }

    destroy() {
      cancelAnimationFrame(this.rafId);
      window.removeEventListener("resize", this._onResize);
      this.input.detach();
    }

    _buildStateHandlers() {
      return {
        [GAME_STATES.MAIN_MENU]: {
          enter: () => {
            this.state.pulseFlash = 0.25;
            this.showControlsModal = false;
            this.menuFocusIndex = 0;
            this._spawnRipple(0, 0, CONFIG.palette.cyan, CONFIG.apertureRadius * 0.9);
          },
          update: (dt, presses) => this._updateMenu(dt, presses),
          render: (ctx) => this._renderMainMenu(ctx),
        },
        [GAME_STATES.LEVEL_SELECT]: {
          enter: () => {
            this.state.pulseFlash = 0.2;
          },
          update: (dt, presses) => this._updateLevelSelect(dt, presses),
          render: (ctx) => this._renderLevelSelect(ctx),
        },
        [GAME_STATES.PLAYING]: {
          enter: (options) => {
            if (!options || !options.resume) {
              this._initLevel(this.state.levelIndex);
            }
          },
          update: (dt, presses) => this._updatePlaying(dt, presses),
          render: (ctx) => this._renderPlayingHUD(ctx),
        },
        [GAME_STATES.PAUSED]: {
          enter: () => {},
          update: (dt, presses) => this._updatePaused(dt, presses),
          render: (ctx) => this._renderPausedOverlay(ctx),
        },
        [GAME_STATES.LEVEL_COMPLETED]: {
          enter: () => {
            this.state.pulseFlash = 0.9;
            this._spawnRipple(0, 0, CONFIG.palette.amber, CONFIG.apertureRadius * 1.15);
            this._playVictoryChord();
            if (this.state.levelIndex + 1 > this.state.unlockedLevel) {
              this.state.unlockedLevel = Math.min(
                LEVELS.length - 1,
                this.state.levelIndex + 1
              );
            }
            if (this.state.totalScore > this.state.bestScore) {
              this.state.bestScore = this.state.totalScore;
            }
          },
          update: (dt, presses) => this._updateLevelCompleted(dt, presses),
          render: (ctx) => this._renderLevelCompletedOverlay(ctx),
        },
        [GAME_STATES.GAME_OVER]: {
          enter: () => {
            this.state.pulseFlash = 0.6;
            this._spawnRipple(0, 0, CONFIG.palette.danger, CONFIG.apertureRadius);
            this._playDefeatChord();
            if (this.state.totalScore > this.state.bestScore) {
              this.state.bestScore = this.state.totalScore;
            }
          },
          update: (dt, presses) => this._updateGameOver(dt, presses),
          render: (ctx) => this._renderGameOverOverlay(ctx),
        },
      };
    }

    /**
     * Reusable state transition function.
     */
    transitionTo(nextState, options = {}) {
      if (!this.stateHandlers[nextState]) {
        throw new Error(`G0847: Unknown game state "${nextState}"`);
      }
      this.previousState = this.currentState;
      this.currentState = nextState;
      this.uiButtons = [];
      this.input.consumePresses();
      this.input.consumeWheel();
      const handler = this.stateHandlers[nextState];
      if (typeof handler.enter === "function") {
        handler.enter(options);
      }
    }

    _initLevel(levelIndex) {
      const clampedIdx = clamp(levelIndex, 0, LEVELS.length - 1);
      const level = LEVELS[clampedIdx];
      this.state.levelIndex = clampedIdx;
      this.state.symmetryIndex = level.symmetryIndex;
      this.state.symmetryCount = CONFIG.symmetryOptions[level.symmetryIndex];
      this.state.timeRemaining = level.timeLimit;
      this.state.polarizerAngle = Math.PI * 0.12;
      this.state.targetAngle = normalizeAngle(Math.PI * 0.36 + clampedIdx * 0.45);
      this.state.targetDriftDir = clampedIdx % 2 === 0 ? 1 : -1;
      this.state.emitterX = 0;
      this.state.emitterY = 0;
      this.state.lockProgress = 0;
      this.state.harmonicsCaptured = 0;
      this.state.levelScore = 0;
      this.state.alignmentZone = "partial";
      this.state.stealthExposure = 0;
      this.state.gameOverReason = "Time expired before objective";
      this.state.stabilityBonus = 0;
      this.state.timeBonus = 0;
      this.state.pulseFlash = 0.4;
      this.state.ripples.length = 0;
      if (this.gameplayObjects) {
        this.gameplayObjects = this._createGameplayObjects(level);
      }
      this._spawnRipple(0, 0, CONFIG.palette.cyan, CONFIG.apertureRadius * 0.9);
    }

    _getCurrentLevel() {
      return LEVELS[this.state.levelIndex] || LEVELS[0];
    }

    _createInitialCrystals() {
      const crystals = [];
      for (let i = 0; i < 9; i++) {
        const ring = 48 + (i % 3) * 58 + ((i * 11) % 24);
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

    _createAmbientMotes() {
      const motes = [];
      for (let i = 0; i < 36; i++) {
        motes.push({
          x: Math.random() * CONFIG.logicalWidth,
          y: Math.random() * CONFIG.logicalHeight,
          r: 0.9 + Math.random() * 2.1,
          vy: -6 - Math.random() * 14,
          vx: (Math.random() - 0.5) * 8,
          phase: Math.random() * TWO_PI,
          tone: i % 3 === 0 ? "gold" : i % 2 === 0 ? "cyan" : "violet",
        });
      }
      return motes;
    }

    _createGameplayObjects(level = LEVELS[0]) {
      const R = CONFIG.apertureRadius;
      const isStarter = Boolean(level && level.guided);
      const isAdvanced = Boolean(level && level.advanced);
      const bridges = isStarter
        ? [
            { x: -162, y: 84, width: 112, height: 16, rotation: -0.22, hiddenAngle: 0.42, safe: true, reveal: 0, chimed: false, integrity: 100, status: "hidden", hovered: false, alpha: 0.46, stress: 0 },
            { x: 162, y: 84, width: 112, height: 16, rotation: 0.22, hiddenAngle: 1.18, safe: false, reveal: 0, chimed: false, integrity: 100, status: "hidden", hovered: false, alpha: 0.46, stress: 0 },
          ]
        : isAdvanced
        ? [
            { x: -168, y: 84, width: 106, height: 15, rotation: -0.24, hiddenAngle: 0.35, safe: true, reveal: 0, chimed: false, integrity: 100, status: "hidden", hovered: false, alpha: 0.42, stress: 0 },
            { x: 168, y: 84, width: 106, height: 15, rotation: 0.24, hiddenAngle: 1.02, safe: false, reveal: 0, chimed: false, integrity: 100, status: "hidden", hovered: false, alpha: 0.42, stress: 0 },
            { x: -146, y: -96, width: 96, height: 14, rotation: 0.56, hiddenAngle: 1.68, safe: false, reveal: 0, chimed: false, integrity: 100, status: "hidden", hovered: false, alpha: 0.36, stress: 0 },
            { x: 146, y: -96, width: 96, height: 14, rotation: -0.56, hiddenAngle: 2.28, safe: true, reveal: 0, chimed: false, integrity: 100, status: "hidden", hovered: false, alpha: 0.36, stress: 0 },
            { x: 0, y: -158, width: 110, height: 13, rotation: 0, hiddenAngle: 2.75, safe: true, reveal: 0, chimed: false, integrity: 100, status: "hidden", hovered: false, alpha: 0.34, stress: 0 },
            { x: 0, y: 158, width: 108, height: 13, rotation: 0, hiddenAngle: 0.72, safe: false, reveal: 0, chimed: false, integrity: 100, status: "hidden", hovered: false, alpha: 0.34, stress: 0 },
          ]
        : [
            { x: -162, y: 84, width: 108, height: 16, rotation: -0.22, hiddenAngle: 0.42, safe: true, reveal: 0, chimed: false, integrity: 100, status: "hidden", hovered: false, alpha: 0.42, stress: 0 },
            { x: 162, y: 84, width: 108, height: 16, rotation: 0.22, hiddenAngle: 1.18, safe: false, reveal: 0, chimed: false, integrity: 100, status: "hidden", hovered: false, alpha: 0.42, stress: 0 },
            { x: -128, y: -116, width: 92, height: 14, rotation: 0.62, hiddenAngle: 2.05, safe: true, reveal: 0, chimed: false, integrity: 100, status: "hidden", hovered: false, alpha: 0.34, stress: 0 },
            { x: 128, y: -116, width: 92, height: 14, rotation: -0.62, hiddenAngle: 2.72, safe: false, reveal: 0, chimed: false, integrity: 100, status: "hidden", hovered: false, alpha: 0.34, stress: 0 },
          ];
      return {
        polariscope: {
          x: 0,
          y: 0,
          radius: 74,
          innerRadius: 42,
          rotation: 0,
          shardCount: 6,
          intensity: 0,
        },
        beam: {
          x: 0,
          y: 66,
          width: 248,
          height: 12,
          rotation: 0,
          angularVelocity: 0,
          maxTilt: isStarter ? 0.2 : isAdvanced ? 0.3 : 0.28,
          stress: 0,
          stabilityLevel: "safe",
        },
        payload: {
          x: 0,
          y: 34,
          width: 26,
          height: 44,
          rotation: 0,
          slideOffset: 0,
          velocity: 0,
          gravity: isStarter ? 175 : isAdvanced ? 275 : 260,
          damping: isAdvanced ? 2.4 : 2.6,
          safeTiltLimit: isStarter ? 0.16 : isAdvanced ? 0.11 : 0.12,
          maxOffset: 108,
          stability: 1,
          stress: 0,
          pulse: 0,
        },
        bridges,
        revealedBridges: 0,
        symmetryAxes: [],
        stressLines: Array.from({ length: 8 }, (_, i) => ({
          angle: (i / 8) * TWO_PI,
          length: 28 + (i % 3) * 14,
          width: 1.4,
          intensity: 0,
          phase: i * 0.85,
        })),
        apertureRadius: R,
      };
    }

    _updateGameplayObjects(dt) {
      const objs = this.gameplayObjects;
      if (!objs) return;

      const level = this._getCurrentLevel();
      const intensity = this.state.intensity;
      const symCount = this.state.symmetryCount;
      const emitterNormX = clamp(
        this.state.emitterX / CONFIG.emitterMaxOffset,
        -1,
        1
      );

      // 1. Symmetry-Shard Polariscope
      objs.polariscope.rotation = this.state.polarizerAngle;
      objs.polariscope.shardCount = Math.max(6, Math.floor(symCount));
      objs.polariscope.intensity = intensity;

      // 2. Tilting Support Beam (smooth spring-damped reaction to emitter & crystal torque)
      const crystalTorque = (objs.payload.slideOffset / objs.payload.maxOffset) * 0.09;
      const targetTilt = clamp(
        emitterNormX * objs.beam.maxTilt +
          Math.sin(this.state.polarizerAngle) * 0.05 +
          crystalTorque,
        -objs.beam.maxTilt,
        objs.beam.maxTilt
      );
      const tiltError = targetTilt - objs.beam.rotation;
      objs.beam.angularVelocity += tiltError * 26 * dt;
      objs.beam.angularVelocity *= Math.max(0, 1 - 6.8 * dt);
      objs.beam.rotation = clamp(
        objs.beam.rotation + objs.beam.angularVelocity * dt,
        -objs.beam.maxTilt,
        objs.beam.maxTilt
      );
      const structuralStress = clamp(
        (1 - intensity) * 0.55 + Math.abs(objs.beam.rotation) * 1.4,
        0,
        1
      );
      objs.beam.stress = structuralStress;

      // 3. Fragile Crystal Payload physics simulation (balance, gravity, displacement, stability)
      const pLoad = objs.payload;
      const tilt = objs.beam.rotation;
      const absTilt = Math.abs(tilt);
      const gravAccel = pLoad.gravity * Math.sin(tilt);

      if (absTilt > pLoad.safeTiltLimit) {
        // Beyond safe limit: gravity gradually pulls crystal away from center
        pLoad.velocity += gravAccel * dt * 1.45;
      } else {
        // Within safe limit: gentle centering balance force
        pLoad.velocity += (-pLoad.slideOffset * 3.8 + gravAccel * 0.35) * dt;
      }

      pLoad.velocity *= Math.max(0, 1 - pLoad.damping * dt);
      pLoad.slideOffset = clamp(
        pLoad.slideOffset + pLoad.velocity * dt,
        -pLoad.maxOffset,
        pLoad.maxOffset
      );

      pLoad.x = Math.cos(tilt) * pLoad.slideOffset;
      pLoad.y = objs.beam.y - 28 + Math.sin(tilt) * pLoad.slideOffset;
      pLoad.rotation = tilt * 0.9;
      const distanceFromCenter = Math.abs(pLoad.slideOffset);
      pLoad.stability = clamp(1 - distanceFromCenter / pLoad.maxOffset, 0, 1);

      const prevStabLevel = objs.beam.stabilityLevel;
      objs.beam.stabilityLevel =
        pLoad.stability > 0.62
          ? "safe"
          : pLoad.stability > 0.3
          ? "warning"
          : "critical";
      if (
        objs.beam.stabilityLevel === "critical" &&
        prevStabLevel !== "critical" &&
        this.currentState === GAME_STATES.PLAYING
      ) {
        this._playTone(233.08, 0.12, "triangle", 0.04);
      }
      pLoad.stress = clamp(structuralStress * 0.7 + (1 - pLoad.stability) * 0.55, 0, 1);
      pLoad.pulse =
        0.5 + 0.5 * Math.sin(this.state.elapsed * (3 + pLoad.stress * 6));

      if (pLoad.stability <= 0.08 && this.currentState === GAME_STATES.PLAYING) {
        this.state.gameOverReason = "Crystal payload lost stability";
        this._playTone(146.83, 0.25, "sawtooth", 0.05);
        this.transitionTo(GAME_STATES.GAME_OVER);
        return;
      }

      // 4. Transparent Glass Bridge Structures & progressive stress-line detection
      const cx = CONFIG.logicalWidth * 0.5;
      const cy = CONFIG.logicalHeight * 0.5;
      const localPx = this.input.pointer.x - cx;
      const localPy = this.input.pointer.y - cy;

      let revealedCount = 0;
      for (const b of objs.bridges) {
        b.stress = structuralStress;
        b.hovered =
          this.input.pointer.inside &&
          pointInRotatedRect(localPx, localPy, b.x, b.y, b.width + 8, b.height + 10, b.rotation);

        // Fragile bridges degrade slightly under sustained high stress
        if (!b.safe && b.stress > 0.68 && b.status !== "cracked") {
          b.integrity = Math.max(0, b.integrity - dt * 5.5);
          if (b.integrity <= 0) {
            b.status = "cracked";
          }
        }

        const scanAlign = malusIntensity(this.state.polarizerAngle, b.hiddenAngle);
        if (scanAlign >= 0.88) {
          b.reveal = Math.min(1, b.reveal + dt * 1.45);
          if (b.reveal >= 0.8 && !b.chimed) {
            b.chimed = true;
            this._playTone(b.safe ? 698.46 : 523.25, 0.14, "sine", 0.045);
          }
        } else if (b.status !== "verified") {
          b.reveal = Math.max(0, b.reveal - dt * 0.16);
          if (b.reveal < 0.3) b.chimed = false;
        }

        if (b.status !== "verified" && b.status !== "cracked") {
          b.status = b.reveal >= 0.72 ? "revealed" : "hidden";
        }
        if (b.reveal >= 0.72 || b.status === "verified") revealedCount += 1;
      }
      objs.revealedBridges = revealedCount;

      // 5. Multiple Symmetry Axes (independent drift, alignment, and danger threat)
      if (objs.symmetryAxes.length !== symCount) {
        const step = TWO_PI / symCount;
        objs.symmetryAxes = Array.from({ length: symCount }, (_, i) => ({
          baseAngle: i * step,
          angle: i * step,
          driftSpeed: 0.04 + (i % 3) * 0.025,
          driftDir: i % 2 === 0 ? 1 : -1,
          length: objs.apertureRadius - 12,
          primary: i % 2 === 0,
          intensity,
          alignment: 1,
          danger: 0,
          status: "stable",
        }));
      }

      let totalAxisDanger = 0;
      for (const axis of objs.symmetryAxes) {
        axis.intensity = intensity;
        axis.angle = normalizeAngle(
          axis.angle + axis.driftSpeed * axis.driftDir * dt * (0.6 + level.targetDriftSpeed * 2.5)
        );
        const alignToShard = malusIntensity(this.state.polarizerAngle, axis.angle);
        axis.alignment = alignToShard;

        if (alignToShard >= 0.78) {
          axis.danger = Math.max(0, axis.danger - dt * 0.45);
        } else {
          axis.danger = Math.min(1, axis.danger + dt * (0.04 + (1 - alignToShard) * 0.05));
        }

        axis.status =
          axis.danger >= 0.7 ? "critical" : axis.danger >= 0.35 ? "drifting" : "stable";
        totalAxisDanger += axis.danger;
      }

      const avgAxisDanger = objs.symmetryAxes.length > 0 ? totalAxisDanger / objs.symmetryAxes.length : 0;
      if (avgAxisDanger > 0.55 && this.currentState === GAME_STATES.PLAYING) {
        this.state.stealthExposure = Math.min(
          1,
          this.state.stealthExposure + dt * (avgAxisDanger - 0.5) * 0.14
        );
      }

      // 6. Stress-Line Indicators
      for (const line of objs.stressLines) {
        line.phase += dt * (2.5 + structuralStress * 5);
        line.intensity = clamp(
          structuralStress * (0.55 + 0.45 * Math.sin(line.phase)),
          0,
          1
        );
      }
    }

    _createGlassTexture() {
      const size = 256;
      const off = document.createElement("canvas");
      off.width = size;
      off.height = size;
      const g = off.getContext("2d");

      g.fillStyle = "rgba(10, 14, 34, 0)";
      g.fillRect(0, 0, size, size);

      // Subtle mottled cathedral glass patches
      for (let i = 0; i < 90; i++) {
        const x = Math.random() * size;
        const y = Math.random() * size;
        const rad = 10 + Math.random() * 26;
        const grad = g.createRadialGradient(x, y, 0, x, y, rad);
        const tone =
          i % 3 === 0
            ? "rgba(154, 107, 255, 0.045)"
            : i % 2 === 0
            ? "rgba(56, 232, 255, 0.035)"
            : "rgba(244, 210, 132, 0.025)";
        grad.addColorStop(0, tone);
        grad.addColorStop(1, "rgba(0, 0, 0, 0)");
        g.fillStyle = grad;
        g.beginPath();
        g.arc(x, y, rad, 0, TWO_PI);
        g.fill();
      }

      // Faint diagonal glass sheen striations
      g.strokeStyle = "rgba(255, 255, 255, 0.022)";
      g.lineWidth = 1;
      for (let d = -size; d < size * 2; d += 14) {
        g.beginPath();
        g.moveTo(d, 0);
        g.lineTo(d + size, size);
        g.stroke();
      }

      return off;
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

    /* -----------------------------------------------------------------------
     * Lightweight Web Audio Synthesizer (no external audio files)
     * ----------------------------------------------------------------------- */
    _playTone(freq, duration = 0.09, type = "sine", volume = 0.045) {
      if (!this.state.soundEnabled || this.state.masterVolume <= 0) return;
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        if (!this.audioCtx) this.audioCtx = new AudioCtx();
        if (this.audioCtx.state === "suspended") {
          this.audioCtx.resume().catch(() => {});
        }
        const now = this.audioCtx.currentTime;
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        const scaledVol = Math.max(0.0001, volume * this.state.masterVolume);
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(scaledVol, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
        osc.connect(gain);
        gain.connect(this.audioCtx.destination);
        osc.start(now);
        osc.stop(now + duration);
      } catch (_err) {
        // Ignore audio errors in restricted environments
      }
    }

    _playRotationTick() {
      const now = this.state.elapsed;
      if (now - this.state.lastRotTick < 0.14) return;
      this.state.lastRotTick = now;
      this._playTone(320 + this.state.intensity * 180, 0.035, "sine", 0.016);
    }

    _playVictoryChord() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
        setTimeout(() => this._playTone(f, 0.28, "triangle", 0.05), idx * 75);
      });
    }

    _playDefeatChord() {
      [293.66, 261.63, 220.0].forEach((f, idx) => {
        setTimeout(() => this._playTone(f, 0.3, "sawtooth", 0.035), idx * 95);
      });
    }

    _adjustVolume(delta) {
      this.state.masterVolume = clamp(
        Math.round((this.state.masterVolume + delta) * 10) / 10,
        0,
        1
      );
      if (this.state.masterVolume > 0 && !this.state.soundEnabled) {
        this.state.soundEnabled = true;
      }
      this._playTone(587.33, 0.07, "sine", 0.04);
    }

    _toggleSound() {
      this.state.soundEnabled = !this.state.soundEnabled;
      if (this.state.soundEnabled) {
        this._playTone(587.33, 0.12, "triangle", 0.05);
      }
    }

    /* -----------------------------------------------------------------------
     * Reusable Effects & Gameplay Helpers
     * ----------------------------------------------------------------------- */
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
      this.state.targetDriftDir = direction;
      this.state.lockProgress = 0;
    }

    _setSymmetry(index) {
      if (index < 0 || index >= CONFIG.symmetryOptions.length) return;
      this.state.symmetryIndex = index;
      this.state.symmetryCount = CONFIG.symmetryOptions[index];
      this._spawnRipple(0, 0, CONFIG.palette.magenta, CONFIG.apertureRadius * 0.72);
    }

    _completeCapture() {
      const level = this._getCurrentLevel();
      const bonus = 100 + this.state.symmetryCount * 10;
      this.state.levelScore += bonus;
      this.state.totalScore += bonus;
      this.state.harmonicsCaptured += 1;
      this.state.pulseFlash = 1.0;
      this._spawnRipple(0, 0, CONFIG.palette.amber, CONFIG.apertureRadius * 1.12);
      this._spawnRipple(
        this.state.emitterX,
        this.state.emitterY,
        CONFIG.palette.cyan,
        CONFIG.apertureRadius * 0.78
      );

      if (this.state.harmonicsCaptured >= level.requiredHarmonics) {
        const timeBonus = Math.round(this.state.timeRemaining * 5);
        const stabVal =
          this.gameplayObjects && this.gameplayObjects.payload
            ? this.gameplayObjects.payload.stability
            : 1;
        const stabilityBonus = Math.round(stabVal * 150);
        this.state.timeBonus = timeBonus;
        this.state.stabilityBonus = stabilityBonus;
        this.state.levelScore += timeBonus + stabilityBonus;
        this.state.totalScore += timeBonus + stabilityBonus;
        this.transitionTo(GAME_STATES.LEVEL_COMPLETED);
      } else {
        this._nextTarget();
      }
    }

    _handleButtonClicks(presses) {
      if (!presses.includes("PointerDown")) return false;
      const px = this.input.pointer.x;
      const py = this.input.pointer.y;
      for (const btn of this.uiButtons) {
        if (!btn.disabled && pointInRect(px, py, btn)) {
          this._playTone(523.25, 0.08, "triangle", 0.045);
          btn.onClick();
          return true;
        }
      }
      return false;
    }

    _animateAmbientField(dt, speedScale = 0.55) {
      this.state.pulseFlash = Math.max(0, this.state.pulseFlash - dt * 2.1);

      for (const crystal of this.state.crystals) {
        crystal.angle = normalizeAngle(
          crystal.angle + crystal.speed * speedScale * dt
        );
      }

      for (const mote of this.state.motes) {
        mote.x += mote.vx * dt;
        mote.y += mote.vy * dt;
        mote.phase += dt * 1.4;
        if (mote.y < -12) {
          mote.y = CONFIG.logicalHeight + 12;
          mote.x = Math.random() * CONFIG.logicalWidth;
        }
        if (mote.x < -12) mote.x = CONFIG.logicalWidth + 12;
        else if (mote.x > CONFIG.logicalWidth + 12) mote.x = -12;
      }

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

    /* -----------------------------------------------------------------------
     * Per-State Update Functions
     * ----------------------------------------------------------------------- */
    _getMainMenuActions() {
      return [
        () => this.transitionTo(GAME_STATES.PLAYING),
        () => this.transitionTo(GAME_STATES.LEVEL_SELECT),
        () => {
          this.showControlsModal = !this.showControlsModal;
        },
        () => this._toggleSound(),
      ];
    }

    _updateMenu(dt, presses) {
      this.state.polarizerAngle = normalizeAngle(
        this.state.polarizerAngle + dt * 0.22
      );
      this._animateAmbientField(dt, 0.45);
      this.input.consumeWheel();

      if (this._handleButtonClicks(presses)) return;

      const actions = this._getMainMenuActions();
      for (const code of presses) {
        if (this.showControlsModal) {
          if (code === "Escape" || code === "Enter" || code === "Space" || code === "KeyC") {
            this.showControlsModal = false;
            this._playTone(392, 0.07, "sine", 0.04);
          }
          return;
        }
        if (code === "ArrowDown" || code === "KeyS" || code === "Tab") {
          this.menuFocusIndex = (this.menuFocusIndex + 1) % actions.length;
          this._playTone(440, 0.045, "sine", 0.03);
          return;
        }
        if (code === "ArrowUp" || code === "KeyW") {
          this.menuFocusIndex =
            (this.menuFocusIndex - 1 + actions.length) % actions.length;
          this._playTone(440, 0.045, "sine", 0.03);
          return;
        }
        if (code === "Enter" || code === "Space") {
          this._playTone(523.25, 0.08, "triangle", 0.045);
          actions[this.menuFocusIndex]();
          return;
        }
        if (code === "KeyL") {
          this._playTone(523.25, 0.08, "triangle", 0.045);
          this.transitionTo(GAME_STATES.LEVEL_SELECT);
          return;
        }
        if (code === "KeyC") {
          this.showControlsModal = true;
          this._playTone(493.88, 0.07, "sine", 0.04);
          return;
        }
        if (code === "KeyM") {
          this._toggleSound();
          return;
        }
      }
    }

    _updateLevelSelect(dt, presses) {
      this.state.polarizerAngle = normalizeAngle(
        this.state.polarizerAngle + dt * 0.16
      );
      this._animateAmbientField(dt, 0.35);
      this.input.consumeWheel();

      if (this._handleButtonClicks(presses)) return;
      for (const code of presses) {
        if (code === "Escape" || code === "Backspace") {
          this.transitionTo(GAME_STATES.MAIN_MENU);
          return;
        }
        if (code === "Digit1") this._selectAndPlayLevel(0);
        else if (code === "Digit2") this._selectAndPlayLevel(1);
        else if (code === "Digit3") this._selectAndPlayLevel(2);
        else if (code === "Digit4") this._selectAndPlayLevel(3);
        else if (code === "Digit5") this._selectAndPlayLevel(4);
        else if (code === "Digit6") this._selectAndPlayLevel(5);
      }
    }

    _selectAndPlayLevel(index) {
      if (index < 0 || index >= LEVELS.length) return;
      if (index > this.state.unlockedLevel) return;
      this.state.levelIndex = index;
      this.transitionTo(GAME_STATES.PLAYING);
    }

    _updatePlaying(dt, presses) {
      const level = this._getCurrentLevel();

      for (const code of presses) {
        if (code === "Escape" || code === "KeyP") {
          this.transitionTo(GAME_STATES.PAUSED);
          return;
        }
        if (code === "Digit1") this._setSymmetry(0);
        else if (code === "Digit2") this._setSymmetry(1);
        else if (code === "Digit3") this._setSymmetry(2);
        else if (code === "Digit4") this._setSymmetry(3);
        else if (code === "KeyR") {
          this._initLevel(this.state.levelIndex);
          return;
        } else if (code === "PointerDown" && this.gameplayObjects) {
          const cx = CONFIG.logicalWidth * 0.5;
          const cy = CONFIG.logicalHeight * 0.5;
          const lpx = this.input.pointer.x - cx;
          const lpy = this.input.pointer.y - cy;
          for (const b of this.gameplayObjects.bridges) {
            if (
              b.reveal >= 0.72 &&
              b.status !== "verified" &&
              b.status !== "cracked" &&
              pointInRotatedRect(lpx, lpy, b.x, b.y, b.width + 8, b.height + 10, b.rotation)
            ) {
              if (b.safe) {
                b.status = "verified";
                b.reveal = 1;
                b.integrity = 100;
                this.state.levelScore += 50;
                this.state.totalScore += 50;
                this.state.stealthExposure = Math.max(0, this.state.stealthExposure - 0.12);
                for (const ax of this.gameplayObjects.symmetryAxes) {
                  ax.danger = Math.max(0, ax.danger - 0.22);
                }
                this._spawnRipple(b.x, b.y, "#3ef5c5", 64);
                this._playTone(783.99, 0.14, "triangle", 0.05);
              } else {
                b.integrity = Math.max(0, b.integrity - 22);
                this.state.stealthExposure = Math.min(1, this.state.stealthExposure + 0.08);
                this._spawnRipple(b.x, b.y, CONFIG.palette.danger, 64);
                this._playTone(196, 0.16, "sawtooth", 0.04);
                if (b.integrity <= 0) b.status = "cracked";
              }
              break;
            }
          }
        } else if (code === "Space") {
          this.state.pulseFlash = Math.max(this.state.pulseFlash, 0.55);
          this._spawnRipple(
            this.state.emitterX,
            this.state.emitterY,
            CONFIG.palette.amber,
            CONFIG.apertureRadius * 0.85
          );
          if (this.state.intensity >= level.lockThreshold) {
            this._completeCapture();
            return;
          }
        }
      }

      // Countdown timer
      this.state.timeRemaining = Math.max(0, this.state.timeRemaining - dt);
      if (this.state.timeRemaining <= 0) {
        this.state.gameOverReason = "Time expired before objective";
        this.transitionTo(GAME_STATES.GAME_OVER);
        return;
      }

      // Optional target drift on higher levels
      if (level.targetDriftSpeed > 0) {
        this.state.targetAngle = normalizeAngle(
          this.state.targetAngle +
            level.targetDriftSpeed * this.state.targetDriftDir * dt
        );
      }

      const fine =
        this.input.isDown("ShiftLeft") || this.input.isDown("ShiftRight");
      const rotSpeed =
        CONFIG.rotateSpeedRad * (fine ? CONFIG.fineRotateScale : 1);

      if (this.input.isDown("KeyQ")) {
        this.state.polarizerAngle = normalizeAngle(
          this.state.polarizerAngle - rotSpeed * dt
        );
        this._playRotationTick();
      }
      if (this.input.isDown("KeyE")) {
        this.state.polarizerAngle = normalizeAngle(
          this.state.polarizerAngle + rotSpeed * dt
        );
        this._playRotationTick();
      }

      const wheel = this.input.consumeWheel();
      if (wheel !== 0) {
        this.state.polarizerAngle = normalizeAngle(
          this.state.polarizerAngle +
            wheel * CONFIG.wheelRotateStep * (fine ? 0.5 : 1)
        );
        this._playRotationTick();
      }

      // Emitter movement
      let moveX = 0;
      let moveY = 0;
      if (this.input.isDown("KeyA") || this.input.isDown("ArrowLeft")) moveX -= 1;
      if (this.input.isDown("KeyD") || this.input.isDown("ArrowRight")) moveX += 1;
      if (this.input.isDown("KeyW") || this.input.isDown("ArrowUp")) moveY -= 1;
      if (this.input.isDown("KeyS") || this.input.isDown("ArrowDown")) moveY += 1;

      const pointerMoved = this.input.consumePointerMoved();

      if (moveX !== 0 || moveY !== 0) {
        const len = Math.hypot(moveX, moveY);
        this.state.emitterX += (moveX / len) * CONFIG.emitterSpeed * dt;
        this.state.emitterY += (moveY / len) * CONFIG.emitterSpeed * dt;
      } else if (
        this.input.pointer.down &&
        this.input.pointer.inside &&
        !this.input.isDown("KeyQ") &&
        !this.input.isDown("KeyE") &&
        wheel === 0
      ) {
        // Dragging smoothly rotates the polariscope wheel and guides the emitter
        const cx = CONFIG.logicalWidth * 0.5;
        const cy = CONFIG.logicalHeight * 0.5;
        const dx = this.input.pointer.x - cx;
        const dy = this.input.pointer.y - cy;
        const pointerAngle = Math.atan2(dy, dx);
        const delta = shortestAngleDelta(
          this.state.polarizerAngle,
          pointerAngle
        );
        const aimSpeed = fine ? 4.0 : 12.0;
        this.state.polarizerAngle = normalizeAngle(
          this.state.polarizerAngle + delta * Math.min(1, dt * aimSpeed)
        );
        this.state.emitterX +=
          (dx * 0.65 - this.state.emitterX) * Math.min(1, dt * 10);
        this.state.emitterY +=
          (dy * 0.65 - this.state.emitterY) * Math.min(1, dt * 10);
      }

      const offsetDist = Math.hypot(this.state.emitterX, this.state.emitterY);
      if (offsetDist > CONFIG.emitterMaxOffset) {
        const s = CONFIG.emitterMaxOffset / offsetDist;
        this.state.emitterX *= s;
        this.state.emitterY *= s;
      }

      const intensity = malusIntensity(
        this.state.polarizerAngle,
        this.state.targetAngle
      );
      this.state.intensity = intensity;

      // Phase 7: Rotation-driven stealth alignment evaluation
      const prevZone = this.state.alignmentZone;
      if (intensity >= level.lockThreshold) {
        this.state.alignmentZone = "aligned";
        this.state.stealthExposure = Math.max(
          0,
          this.state.stealthExposure - dt * 0.28
        );
      } else if (intensity >= 0.42) {
        this.state.alignmentZone = "partial";
        this.state.stealthExposure = Math.max(
          0,
          this.state.stealthExposure - dt * 0.06
        );
      } else {
        this.state.alignmentZone = "misaligned";
        const baseDanger = level.guided ? 0.08 : 0.11;
        const dangerRate = baseDanger + (1 - intensity) * (level.guided ? 0.12 : 0.15);
        this.state.stealthExposure = Math.min(
          1,
          this.state.stealthExposure + dt * dangerRate
        );
        if (prevZone !== "misaligned") {
          this._playTone(220, 0.12, "sawtooth", 0.03);
        }
        if (this.state.stealthExposure >= 1) {
          this.state.gameOverReason = "Stage instability overwhelmed";
          this.transitionTo(GAME_STATES.GAME_OVER);
          return;
        }
      }

      if (intensity >= level.lockThreshold) {
        this.state.lockProgress = clamp(
          this.state.lockProgress + dt / level.lockHoldSeconds,
          0,
          1
        );
        if (this.state.lockProgress >= 1) {
          this._completeCapture();
          return;
        }
      } else {
        this.state.lockProgress = Math.max(
          0,
          this.state.lockProgress - dt * 0.9
        );
      }

      this._animateAmbientField(dt, 0.55 + intensity * 1.15);
      this._updateGameplayObjects(dt);
    }

    _updatePaused(dt, presses) {
      this.input.consumeWheel();
      if (this._handleButtonClicks(presses)) return;
      for (const code of presses) {
        if (code === "Escape" || code === "KeyP" || code === "Space") {
          this.transitionTo(GAME_STATES.PLAYING, { resume: true });
          return;
        }
        if (code === "KeyR") {
          this.transitionTo(GAME_STATES.PLAYING);
          return;
        }
        if (code === "KeyM") {
          this.transitionTo(GAME_STATES.MAIN_MENU);
          return;
        }
      }
    }

    _updateLevelCompleted(dt, presses) {
      this.state.polarizerAngle = normalizeAngle(
        this.state.polarizerAngle + dt * 0.35
      );
      this._animateAmbientField(dt, 0.85);
      this.input.consumeWheel();
      if (this._handleButtonClicks(presses)) return;
      for (const code of presses) {
        if (code === "Enter" || code === "Space") {
          if (this.state.levelIndex < LEVELS.length - 1) {
            this.state.levelIndex += 1;
            this.transitionTo(GAME_STATES.PLAYING);
          } else {
            this.transitionTo(GAME_STATES.LEVEL_SELECT);
          }
          return;
        }
        if (code === "KeyR") {
          this.transitionTo(GAME_STATES.PLAYING);
          return;
        }
        if (code === "Escape") {
          this.transitionTo(GAME_STATES.MAIN_MENU);
          return;
        }
      }
    }

    _updateGameOver(dt, presses) {
      this._animateAmbientField(dt, 0.25);
      this.input.consumeWheel();
      if (this._handleButtonClicks(presses)) return;
      for (const code of presses) {
        if (code === "Enter" || code === "Space" || code === "KeyR") {
          this.transitionTo(GAME_STATES.PLAYING);
          return;
        }
        if (code === "KeyL") {
          this.transitionTo(GAME_STATES.LEVEL_SELECT);
          return;
        }
        if (code === "Escape") {
          this.transitionTo(GAME_STATES.MAIN_MENU);
          return;
        }
      }
    }

    /* -----------------------------------------------------------------------
     * Reusable UI Drawing Helper
     * ----------------------------------------------------------------------- */
    _drawButton(ctx, x, y, w, h, label, onClick, options = {}) {
      const rect = { x, y, w, h, onClick, disabled: Boolean(options.disabled) };
      this.uiButtons.push(rect);

      const pointerHovered =
        !rect.disabled &&
        this.input.pointer.inside &&
        pointInRect(this.input.pointer.x, this.input.pointer.y, rect);

      if (pointerHovered && typeof options.focusIndex === "number") {
        this.menuFocusIndex = options.focusIndex;
      }

      const active =
        pointerHovered ||
        (!rect.disabled && Boolean(options.focused));

      const key = options.id || label;
      const prev = this.buttonHoverMap.get(key) || 0;
      const target = active ? 1 : 0;
      const t = prev + (target - prev) * 0.22;
      this.buttonHoverMap.set(key, t);

      const liftY = -2.2 * t;
      const scaleX = 1 + 0.025 * t;
      const drawW = w * scaleX;
      const drawX = x - (drawW - w) * 0.5;
      const drawY = y + liftY;

      ctx.save();
      if (t > 0.05 && !rect.disabled) {
        ctx.shadowColor = options.accent
          ? "rgba(244, 210, 132, 0.35)"
          : "rgba(56, 232, 255, 0.28)";
        ctx.shadowBlur = 14 * t;
      }

      roundRectPath(ctx, drawX, drawY, drawW, h, 9);
      ctx.fillStyle = rect.disabled
        ? "rgba(18, 22, 34, 0.65)"
        : t > 0.15
        ? CONFIG.palette.buttonHover
        : options.accent
        ? "rgba(216, 178, 100, 0.22)"
        : CONFIG.palette.buttonIdle;
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.strokeStyle = rect.disabled
        ? "rgba(238, 244, 255, 0.16)"
        : t > 0.2
        ? CONFIG.palette.amber
        : options.accent
        ? CONFIG.palette.brass
        : CONFIG.palette.panelBorder;
      ctx.lineWidth = 1.5 + t * 0.9;
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = options.font || "600 15px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = rect.disabled
        ? "rgba(238, 244, 255, 0.32)"
        : t > 0.2 || options.accent
        ? CONFIG.palette.amber
        : CONFIG.palette.white;
      ctx.fillText(label, drawX + drawW * 0.5, drawY + h * 0.5);
      ctx.restore();
    }

    _drawPanel(ctx, x, y, w, h) {
      roundRectPath(ctx, x, y, w, h, 14);
      ctx.fillStyle = CONFIG.palette.panel;
      ctx.fill();
      ctx.strokeStyle = CONFIG.palette.panelBorder;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    /* -----------------------------------------------------------------------
     * Render Pipeline
     * ----------------------------------------------------------------------- */
    _render() {
      const ctx = this.ctx;
      const { width, height, dpr, scale, offsetX, offsetY } = this.viewport;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = CONFIG.palette.bgOuter;
      ctx.fillRect(0, 0, width, height);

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

      // Subtle optical tremor when stage danger approaches overwhelm threshold
      let shakeX = 0;
      let shakeY = 0;
      if (
        this.currentState === GAME_STATES.PLAYING &&
        this.state.stealthExposure > 0.72
      ) {
        const amp = ((this.state.stealthExposure - 0.72) / 0.28) * 2.4;
        shakeX = Math.sin(this.state.elapsed * 47) * amp;
        shakeY = Math.cos(this.state.elapsed * 53) * amp;
      }

      ctx.setTransform(
        dpr * scale,
        0,
        0,
        dpr * scale,
        dpr * (offsetX + shakeX * scale),
        dpr * (offsetY + shakeY * scale)
      );

      const cx = CONFIG.logicalWidth * 0.5;
      const cy = CONFIG.logicalHeight * 0.5;

      this._renderBackdropArchitecture(ctx, cx, cy);
      this._renderPolariscopeField(ctx, cx, cy);
      this._renderOuterRing(ctx, cx, cy);
      this._renderAmbientMotes(ctx);

      // Escalating crimson edge vignette distortion when stage danger rises
      if (
        this.currentState === GAME_STATES.PLAYING &&
        this.state.stealthExposure > 0.42
      ) {
        const intensityV = clamp((this.state.stealthExposure - 0.42) / 0.58, 0, 1);
        const pulseV = 0.72 + 0.28 * Math.sin(this.state.elapsed * (4 + intensityV * 6));
        const vig = ctx.createRadialGradient(
          cx,
          cy,
          CONFIG.apertureRadius * 0.65,
          cx,
          cy,
          CONFIG.logicalWidth * 0.58
        );
        vig.addColorStop(0, "rgba(255, 45, 85, 0)");
        vig.addColorStop(
          1,
          `rgba(255, 65, 95, ${(intensityV * pulseV * 0.34).toFixed(3)})`
        );
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, CONFIG.logicalWidth, CONFIG.logicalHeight);
      }

      this.uiButtons = [];
      const handler = this.stateHandlers[this.currentState];
      if (handler && typeof handler.render === "function") {
        handler.render(ctx);
      }
    }

    _renderBackdropArchitecture(ctx, cx, cy) {
      const W = CONFIG.logicalWidth;
      const H = CONFIG.logicalHeight;

      // Subtle atmospheric violet & cyan bloom behind the rose window
      const halo = ctx.createRadialGradient(cx, cy, 120, cx, cy, 520);
      halo.addColorStop(0, "rgba(154, 107, 255, 0.22)");
      halo.addColorStop(0.45, "rgba(56, 232, 255, 0.08)");
      halo.addColorStop(1, "rgba(4, 7, 18, 0)");
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, W, H);

      // Decorative cathedral frame border
      ctx.save();
      ctx.strokeStyle = "rgba(216, 178, 100, 0.18)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(14, 14, W - 28, H - 28);
      ctx.strokeStyle = "rgba(154, 107, 255, 0.14)";
      ctx.lineWidth = 1;
      ctx.strokeRect(20, 20, W - 40, H - 40);

      // Symmetrical side lancet diamond tracery
      const sides = [110, W - 110];
      for (const sx of sides) {
        ctx.save();
        ctx.translate(sx, cy);
        ctx.strokeStyle = "rgba(216, 178, 100, 0.16)";
        ctx.lineWidth = 1.25;
        for (const offset of [-180, 0, 180]) {
          ctx.beginPath();
          ctx.moveTo(0, offset - 52);
          ctx.lineTo(28, offset);
          ctx.lineTo(0, offset + 52);
          ctx.lineTo(-28, offset);
          ctx.closePath();
          ctx.fillStyle =
            offset === 0
              ? "rgba(56, 232, 255, 0.045)"
              : "rgba(154, 107, 255, 0.045)";
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }
      ctx.restore();
    }

    _renderAmbientMotes(ctx) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const m of this.state.motes) {
        const pulse = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(m.phase));
        ctx.fillStyle =
          m.tone === "gold"
            ? `rgba(244, 210, 132, ${pulse.toFixed(3)})`
            : m.tone === "cyan"
            ? `rgba(56, 232, 255, ${(pulse * 0.85).toFixed(3)})`
            : `rgba(154, 107, 255, ${(pulse * 0.9).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, TWO_PI);
        ctx.fill();
      }
      ctx.restore();
    }

    _renderPolariscopeField(ctx, cx, cy) {
      const R = CONFIG.apertureRadius;
      const level = this._getCurrentLevel();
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

      ctx.beginPath();
      ctx.arc(0, 0, R, 0, TWO_PI);
      ctx.clip();

      // Deep navy-violet glass field
      const fieldGrad = ctx.createRadialGradient(
        emitterX * 0.5,
        emitterY * 0.5,
        8,
        0,
        0,
        R
      );
      const glowAlpha = 0.24 + intensity * 0.3 + pulseFlash * 0.2;
      fieldGrad.addColorStop(0, `rgba(56, 232, 255, ${glowAlpha.toFixed(3)})`);
      fieldGrad.addColorStop(0.38, "rgba(62, 36, 128, 0.56)");
      fieldGrad.addColorStop(0.75, "rgba(14, 20, 48, 0.94)");
      fieldGrad.addColorStop(1, "#040712");
      ctx.fillStyle = fieldGrad;
      ctx.fillRect(-R, -R, R * 2, R * 2);

      // Symmetrical stained-glass rose window petal panes
      const petalCount = symmetryCount;
      const petalStep = TWO_PI / petalCount;
      for (let i = 0; i < petalCount; i++) {
        ctx.save();
        ctx.rotate(i * petalStep);

        // Outer lancet petal
        ctx.beginPath();
        ctx.moveTo(R * 0.34, 0);
        ctx.quadraticCurveTo(R * 0.68, -R * 0.2, R * 0.96, 0);
        ctx.quadraticCurveTo(R * 0.68, R * 0.2, R * 0.34, 0);
        ctx.closePath();
        const isEven = i % 2 === 0;
        ctx.fillStyle = isEven
          ? `rgba(154, 107, 255, ${(0.1 + intensity * 0.12).toFixed(3)})`
          : `rgba(56, 232, 255, ${(0.08 + intensity * 0.11).toFixed(3)})`;
        ctx.fill();
        ctx.strokeStyle = "rgba(7, 11, 24, 0.85)";
        ctx.lineWidth = 3.2;
        ctx.stroke();
        ctx.strokeStyle = isEven
          ? "rgba(216, 178, 100, 0.26)"
          : "rgba(56, 232, 255, 0.22)";
        ctx.lineWidth = 1;
        ctx.stroke();

        // Subtle inner trefoil diamond near bezel
        const dx = R * 0.82;
        ctx.beginPath();
        ctx.moveTo(dx + 14, 0);
        ctx.lineTo(dx, -9);
        ctx.lineTo(dx - 14, 0);
        ctx.lineTo(dx, 9);
        ctx.closePath();
        ctx.fillStyle = isEven
          ? "rgba(244, 210, 132, 0.14)"
          : "rgba(154, 107, 255, 0.16)";
        ctx.fill();
        ctx.strokeStyle = "rgba(216, 178, 100, 0.35)";
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.restore();
      }

      // Overlay cached cathedral glass texture
      if (this.glassTexture) {
        ctx.save();
        ctx.globalAlpha = 0.72;
        ctx.drawImage(this.glassTexture, -R, -R, R * 2, R * 2);
        ctx.restore();
      }

      // Animated sweeping stained-glass light glint
      ctx.save();
      const glintAngle = this.state.elapsed * 0.18;
      ctx.rotate(glintAngle);
      const glintGrad = ctx.createLinearGradient(-R, -R * 0.25, R, R * 0.25);
      glintGrad.addColorStop(0, "rgba(255, 255, 255, 0)");
      glintGrad.addColorStop(0.5, "rgba(238, 244, 255, 0.045)");
      glintGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = glintGrad;
      ctx.fillRect(-R, -R * 0.28, R * 2, R * 0.56);
      ctx.restore();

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

      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const sector = TWO_PI / symmetryCount;

      for (let s = 0; s < symmetryCount; s++) {
        ctx.save();
        ctx.rotate(s * sector + polarizerAngle * 0.5);
        if (s % 2 === 1) ctx.scale(1, -1);

        const rayGrad = ctx.createLinearGradient(0, 0, R, 0);
        const hue =
          (180 + level.hueShift + (1 - intensity) * 120 + elapsed * 14) % 360;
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

      // Target axis & player polarizer axis shown most clearly during play/pause
      const showAxes =
        this.currentState === GAME_STATES.PLAYING ||
        this.currentState === GAME_STATES.PAUSED;

      if (showAxes) {
        this._renderGameplayObjects(ctx);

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

        ctx.save();
        ctx.rotate(polarizerAngle);
        const axisColor =
          intensity >= level.lockThreshold
            ? CONFIG.palette.amber
            : CONFIG.palette.cyan;
        ctx.strokeStyle = axisColor;
        ctx.lineWidth = 2.5 + intensity * 1.5;
        ctx.beginPath();
        ctx.moveTo(-R + 8, 0);
        ctx.lineTo(R - 8, 0);
        ctx.stroke();

        ctx.fillStyle = axisColor;
        ctx.beginPath();
        ctx.arc(R - 14, 0, 5, 0, TWO_PI);
        ctx.arc(-R + 14, 0, 5, 0, TWO_PI);
        ctx.fill();
        ctx.restore();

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
      }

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

      if (showAxes && lockProgress > 0) {
        ctx.beginPath();
        ctx.arc(
          0,
          0,
          R - 10,
          -Math.PI * 0.5,
          -Math.PI * 0.5 + TWO_PI * lockProgress
        );
        ctx.strokeStyle = CONFIG.palette.amber;
        ctx.lineWidth = 5;
        ctx.stroke();
      }

      ctx.restore();
    }

    _renderGameplayObjects(ctx) {
      const objs = this.gameplayObjects;
      if (!objs) return;

      // 1. Multiple Symmetry Axes with threat state indicators
      ctx.save();
      for (const axis of objs.symmetryAxes) {
        ctx.save();
        ctx.rotate(axis.angle);
        const isCrit = axis.status === "critical";
        const isDrift = axis.status === "drifting";
        ctx.setLineDash(isCrit ? [6, 5] : axis.primary ? [10, 10] : [4, 12]);
        ctx.strokeStyle = isCrit
          ? `rgba(255, 107, 122, ${(0.45 + 0.35 * Math.sin(this.state.elapsed * 8)).toFixed(3)})`
          : isDrift
          ? "rgba(244, 210, 132, 0.38)"
          : axis.primary
          ? `rgba(154, 107, 255, ${(0.18 + axis.intensity * 0.16).toFixed(3)})`
          : `rgba(56, 232, 255, ${(0.12 + axis.intensity * 0.14).toFixed(3)})`;
        ctx.lineWidth = isCrit ? 2 : axis.primary ? 1.2 : 0.9;
        ctx.beginPath();
        ctx.moveTo(-axis.length, 0);
        ctx.lineTo(axis.length, 0);
        ctx.stroke();

        // Rim warning chevron on critical misaligned axis
        if (isCrit) {
          ctx.setLineDash([]);
          ctx.fillStyle = CONFIG.palette.danger;
          ctx.beginPath();
          ctx.moveTo(axis.length + 2, 0);
          ctx.lineTo(axis.length - 8, -5);
          ctx.lineTo(axis.length - 8, 5);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
      ctx.setLineDash([]);
      ctx.restore();

      // 2. Transparent Glass Bridge Structures
      for (const b of objs.bridges) {
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.rotation);
        const stressTint = b.stress > 0.65 ? "244, 210, 132" : "56, 232, 255";
        ctx.fillStyle = `rgba(${stressTint}, ${(0.08 + b.alpha * 0.12).toFixed(3)})`;
        ctx.fillRect(-b.width * 0.5, -b.height * 0.5, b.width, b.height);
        ctx.strokeStyle = `rgba(${stressTint}, ${(0.3 + b.stress * 0.3).toFixed(3)})`;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(-b.width * 0.5, -b.height * 0.5, b.width, b.height);

        // Inner glass bevel line
        ctx.beginPath();
        ctx.moveTo(-b.width * 0.45, -b.height * 0.22);
        ctx.lineTo(b.width * 0.45, -b.height * 0.22);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.2)";
        ctx.lineWidth = 1;
        ctx.stroke();

        // Anchor node endpoints connecting rose-window nodes
        for (const endX of [-b.width * 0.5, b.width * 0.5]) {
          ctx.beginPath();
          ctx.arc(endX, 0, 4, 0, TWO_PI);
          ctx.fillStyle = b.status === "verified" ? "#3ef5c5" : CONFIG.palette.brass;
          ctx.fill();
        }

        // Hover highlight & integrity bar when revealed
        if (b.hovered && b.reveal >= 0.72 && b.status !== "cracked") {
          ctx.strokeStyle = b.safe ? "#3ef5c5" : CONFIG.palette.amber;
          ctx.lineWidth = 2;
          ctx.strokeRect(-b.width * 0.5 - 2, -b.height * 0.5 - 2, b.width + 4, b.height + 4);
        }

        if (b.reveal >= 0.72 || b.status === "verified") {
          const intFrac = clamp(b.integrity / 100, 0, 1);
          const barY = b.height * 0.5 + 3;
          ctx.fillStyle = "rgba(7, 11, 24, 0.8)";
          ctx.fillRect(-b.width * 0.35, barY, b.width * 0.7, 3);
          ctx.fillStyle =
            intFrac > 0.6 ? "#3ef5c5" : intFrac > 0.3 ? CONFIG.palette.amber : CONFIG.palette.danger;
          ctx.fillRect(-b.width * 0.35, barY, b.width * 0.7 * intFrac, 3);
        }

        // Progressive glowing hidden stress lines (only revealed on valid alignment)
        if (b.reveal > 0.02) {
          ctx.save();
          const lineRgb = b.safe
            ? "62, 245, 197"
            : b.stress > 0.65
            ? "255, 107, 122"
            : "244, 210, 132";
          ctx.shadowColor = `rgba(${lineRgb}, ${(b.reveal * 0.75).toFixed(3)})`;
          ctx.shadowBlur = 10 * b.reveal;
          ctx.strokeStyle = `rgba(${lineRgb}, ${(b.reveal * 0.96).toFixed(3)})`;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          const segs = 4;
          const visibleSegs = Math.max(1, Math.ceil(segs * b.reveal));
          for (let s = 0; s < visibleSegs; s++) {
            const frac = clamp(segs * b.reveal - s, 0, 1);
            const x0 = -b.width * 0.42 + (s / segs) * (b.width * 0.84);
            const x1 = x0 + b.width * 0.16 * frac;
            const y0 = s % 2 === 0 ? -b.height * 0.35 : b.height * 0.35;
            const y1 = y0 + (-y0 - y0) * frac;
            ctx.moveTo(x0, y0);
            ctx.lineTo(x1, y1);
          }
          ctx.stroke();

          if (b.reveal >= 0.72) {
            ctx.shadowBlur = 0;
            ctx.font = "700 9px 'Segoe UI', system-ui, sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "bottom";
            ctx.fillStyle = `rgba(${lineRgb}, 0.95)`;
            ctx.fillText(b.safe ? "SAFE" : "STRESS", 0, -b.height * 0.5 - 3);
          }
          ctx.restore();
        }
        ctx.restore();
      }

      // 3. Symmetry-Shard Polariscope
      const p = objs.polariscope;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);

      // Optical scanning cone beams (dual opposing polariscope sweep)
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const scanHalf = 0.28;
      const scanRadius = objs.apertureRadius - 6;
      for (const dir of [0, Math.PI]) {
        ctx.save();
        ctx.rotate(dir);
        const scanGrad = ctx.createRadialGradient(0, 0, 18, 0, 0, scanRadius);
        scanGrad.addColorStop(0, "rgba(56, 232, 255, 0.32)");
        scanGrad.addColorStop(0.55, "rgba(154, 107, 255, 0.14)");
        scanGrad.addColorStop(1, "rgba(56, 232, 255, 0)");
        ctx.fillStyle = scanGrad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, scanRadius, -scanHalf, scanHalf);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      const shardStep = TWO_PI / p.shardCount;
      for (let i = 0; i < p.shardCount; i++) {
        ctx.save();
        ctx.rotate(i * shardStep);
        ctx.beginPath();
        ctx.moveTo(p.innerRadius, 0);
        ctx.lineTo(p.radius, -10);
        ctx.lineTo(p.radius + 14, 0);
        ctx.lineTo(p.radius, 10);
        ctx.closePath();
        ctx.fillStyle =
          i % 2 === 0
            ? `rgba(56, 232, 255, ${(0.12 + p.intensity * 0.22).toFixed(3)})`
            : `rgba(154, 107, 255, ${(0.14 + p.intensity * 0.22).toFixed(3)})`;
        ctx.fill();
        ctx.strokeStyle =
          p.intensity >= this._getCurrentLevel().lockThreshold
            ? CONFIG.palette.amber
            : "rgba(216, 178, 100, 0.55)";
        ctx.lineWidth = 1.25;
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();

      // 4. Tilting Support Beam
      const beam = objs.beam;
      ctx.save();
      ctx.translate(beam.x, beam.y);
      ctx.rotate(beam.rotation);
      const beamGrad = ctx.createLinearGradient(0, -beam.height * 0.5, 0, beam.height * 0.5);
      beamGrad.addColorStop(0, "#d8b264");
      beamGrad.addColorStop(0.5, "#1d2747");
      beamGrad.addColorStop(1, "#8d6e35");
      ctx.fillStyle = beamGrad;
      roundRectPath(ctx, -beam.width * 0.5, -beam.height * 0.5, beam.width, beam.height, 4);
      ctx.fill();
      ctx.strokeStyle =
        beam.stress > 0.72
          ? "rgba(255, 107, 122, 0.75)"
          : "rgba(216, 178, 100, 0.65)";
      ctx.lineWidth = 1.3;
      ctx.stroke();

      // Safe-zone balance markers on the beam
      ctx.strokeStyle = "rgba(62, 245, 197, 0.6)";
      ctx.lineWidth = 1.5;
      for (const markX of [-36, 36]) {
        ctx.beginPath();
        ctx.moveTo(markX, -beam.height * 0.5 - 2);
        ctx.lineTo(markX, beam.height * 0.5 + 2);
        ctx.stroke();
      }

      // Fulcrum jewel
      ctx.beginPath();
      ctx.arc(0, beam.height * 0.5 + 3, 6, 0, TWO_PI);
      ctx.fillStyle = CONFIG.palette.cyan;
      ctx.fill();
      ctx.strokeStyle = CONFIG.palette.brass;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();

      // Crystal stability meter below beam fulcrum (safe / warning / critical)
      const stab = objs.payload.stability;
      const stabLevel = objs.beam.stabilityLevel;
      const stabColor =
        stabLevel === "safe"
          ? "#3ef5c5"
          : stabLevel === "warning"
          ? CONFIG.palette.amber
          : CONFIG.palette.danger;
      const sbW = 128;
      const sbH = 6;
      const sbX = beam.x - sbW * 0.5;
      const sbY = beam.y + 20;
      ctx.save();
      ctx.fillStyle = "rgba(7, 11, 24, 0.85)";
      roundRectPath(ctx, sbX, sbY, sbW, sbH, 3);
      ctx.fill();
      ctx.fillStyle = stabColor;
      if (stab > 0.01) {
        roundRectPath(ctx, sbX, sbY, sbW * stab, sbH, 3);
        ctx.fill();
      }
      ctx.strokeStyle = "rgba(216, 178, 100, 0.45)";
      ctx.lineWidth = 0.9;
      roundRectPath(ctx, sbX, sbY, sbW, sbH, 3);
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.font = "700 9px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = stabColor;
      ctx.fillText(
        `STABILITY ${Math.round(stab * 100)}% · ${stabLevel.toUpperCase()}`,
        beam.x,
        sbY + sbH + 4
      );
      ctx.restore();

      // 5. Fragile Crystal Payload
      const c = objs.payload;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rotation);

      // Stress glow halo
      const haloColor =
        c.stress > 0.7
          ? `rgba(255, 107, 122, ${(0.22 + c.pulse * 0.18).toFixed(3)})`
          : c.stress > 0.4
          ? `rgba(244, 210, 132, ${(0.18 + c.pulse * 0.12).toFixed(3)})`
          : `rgba(56, 232, 255, ${(0.16 + c.pulse * 0.14).toFixed(3)})`;
      ctx.fillStyle = haloColor;
      ctx.beginPath();
      ctx.arc(0, 0, c.height * 0.55, 0, TWO_PI);
      ctx.fill();

      // Diamond crystal body
      ctx.beginPath();
      ctx.moveTo(0, -c.height * 0.5);
      ctx.lineTo(c.width * 0.5, 0);
      ctx.lineTo(0, c.height * 0.5);
      ctx.lineTo(-c.width * 0.5, 0);
      ctx.closePath();
      const cGrad = ctx.createLinearGradient(-c.width * 0.5, -c.height * 0.5, c.width * 0.5, c.height * 0.5);
      cGrad.addColorStop(0, "rgba(238, 244, 255, 0.92)");
      cGrad.addColorStop(0.5, c.stress > 0.7 ? "#ff6b7a" : "#9a6bff");
      cGrad.addColorStop(1, "rgba(56, 232, 255, 0.8)");
      ctx.fillStyle = cGrad;
      ctx.fill();
      ctx.strokeStyle = CONFIG.palette.amber;
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Internal facet line
      ctx.beginPath();
      ctx.moveTo(0, -c.height * 0.5);
      ctx.lineTo(0, c.height * 0.5);
      ctx.moveTo(-c.width * 0.5, 0);
      ctx.lineTo(c.width * 0.5, 0);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
      ctx.lineWidth = 1;
      ctx.stroke();

      // 6. Stress-Line Indicators radiating from crystal
      if (c.stress > 0.25) {
        for (const line of objs.stressLines) {
          if (line.intensity <= 0.15) continue;
          ctx.save();
          ctx.rotate(line.angle);
          ctx.beginPath();
          ctx.moveTo(c.width * 0.58, 0);
          ctx.lineTo(c.width * 0.58 + line.length * line.intensity, 0);
          ctx.strokeStyle =
            c.stress > 0.7
              ? `rgba(255, 107, 122, ${(line.intensity * 0.8).toFixed(3)})`
              : `rgba(244, 210, 132, ${(line.intensity * 0.65).toFixed(3)})`;
          ctx.lineWidth = line.width;
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.restore();
    }

    _renderOuterRing(ctx, cx, cy) {
      const R = CONFIG.apertureRadius;
      ctx.save();
      ctx.translate(cx, cy);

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

      // Ornate scalloped rose-window outer arch ring
      ctx.beginPath();
      const scallopCount = 24;
      for (let i = 0; i < scallopCount; i++) {
        const a1 = (i / scallopCount) * TWO_PI;
        const a2 = ((i + 1) / scallopCount) * TWO_PI;
        const mid = (a1 + a2) * 0.5;
        const x1 = Math.cos(a1) * (R + 18);
        const y1 = Math.sin(a1) * (R + 18);
        const x2 = Math.cos(a2) * (R + 18);
        const y2 = Math.sin(a2) * (R + 18);
        const cxOut = Math.cos(mid) * (R + 30);
        const cyOut = Math.sin(mid) * (R + 30);
        if (i === 0) ctx.moveTo(x1, y1);
        ctx.quadraticCurveTo(cxOut, cyOut, x2, y2);
      }
      ctx.closePath();
      ctx.strokeStyle = "rgba(216, 178, 100, 0.26)";
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // Cardinal diamond jewels (N/E/S/W)
      for (let q = 0; q < 4; q++) {
        ctx.save();
        ctx.rotate(q * Math.PI * 0.5);
        ctx.translate(R + 24, 0);
        ctx.beginPath();
        ctx.moveTo(9, 0);
        ctx.lineTo(0, -6);
        ctx.lineTo(-9, 0);
        ctx.lineTo(0, 6);
        ctx.closePath();
        ctx.fillStyle = q % 2 === 0 ? CONFIG.palette.cyan : CONFIG.palette.violet;
        ctx.fill();
        ctx.strokeStyle = CONFIG.palette.brass;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
      }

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

      if (
        this.currentState === GAME_STATES.PLAYING ||
        this.currentState === GAME_STATES.PAUSED
      ) {
        ctx.save();
        ctx.rotate(this.state.targetAngle);
        ctx.fillStyle = CONFIG.palette.amber;
        ctx.beginPath();
        ctx.moveTo(R + 22, 0);
        ctx.lineTo(R + 32, -6);
        ctx.lineTo(R + 32, 6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      ctx.restore();
    }

    /* -----------------------------------------------------------------------
     * Per-State Renderers
     * ----------------------------------------------------------------------- */
    _renderMainMenu(ctx) {
      const cx = CONFIG.logicalWidth * 0.5;
      const cy = CONFIG.logicalHeight * 0.5;

      this._drawPanel(ctx, cx - 280, cy - 205, 560, 410);

      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      // Title
      ctx.font = "700 34px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = CONFIG.palette.brass;
      ctx.fillText(CONFIG.title, cx, cy - 140);

      // Subtitle
      ctx.font = "500 14px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = CONFIG.palette.cyan;
      ctx.fillText(
        "Optical Symmetry & Harmonic Alignment Puzzle",
        cx,
        cy - 104
      );

      // Divider rule
      ctx.strokeStyle = "rgba(216, 178, 100, 0.28)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - 180, cy - 80);
      ctx.lineTo(cx + 180, cy - 80);
      ctx.stroke();

      // Compact progress readout
      ctx.font = "500 12px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = CONFIG.palette.muted;
      ctx.fillText(
        `BEST SCORE: ${this.state.bestScore}   ·   LEVELS UNLOCKED: ${this.state.unlockedLevel + 1}/${LEVELS.length}`,
        cx,
        cy - 58
      );
      ctx.restore();

      const soundLabel = `SOUND: ${this.state.soundEnabled ? `ON · ${Math.round(this.state.masterVolume * 100)}%` : "OFF"} (M)`;
      const actions = this._getMainMenuActions();

      this._drawButton(
        ctx,
        cx - 150,
        cy - 30,
        300,
        46,
        "PLAY (Enter)",
        actions[0],
        {
          id: "menu_play",
          accent: true,
          focused: this.menuFocusIndex === 0 && !this.showControlsModal,
          focusIndex: 0,
        }
      );
      this._drawButton(
        ctx,
        cx - 150,
        cy + 26,
        300,
        42,
        "LEVEL SELECTION (L)",
        actions[1],
        {
          id: "menu_levels",
          focused: this.menuFocusIndex === 1 && !this.showControlsModal,
          focusIndex: 1,
        }
      );
      this._drawButton(
        ctx,
        cx - 150,
        cy + 78,
        300,
        42,
        "CONTROLS (C)",
        actions[2],
        {
          id: "menu_controls",
          focused: this.menuFocusIndex === 2 && !this.showControlsModal,
          focusIndex: 2,
        }
      );
      this._drawButton(
        ctx,
        cx - 150,
        cy + 130,
        300,
        42,
        soundLabel,
        actions[3],
        {
          id: "menu_sound",
          focused: this.menuFocusIndex === 3 && !this.showControlsModal,
          focusIndex: 3,
        }
      );

      // Keyboard navigation hint
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.font = "500 11px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = "rgba(238, 244, 255, 0.45)";
      ctx.fillText(
        "Use ↑/↓ or Mouse to navigate  ·  Enter/Click to select",
        cx,
        cy + 194
      );
      ctx.restore();

      if (this.showControlsModal) {
        this._renderControlsModal(ctx, cx, cy);
      }
    }

    _renderControlsModal(ctx, cx, cy) {
      ctx.save();
      ctx.fillStyle = "rgba(4, 7, 18, 0.65)";
      ctx.fillRect(0, 0, CONFIG.logicalWidth, CONFIG.logicalHeight);
      ctx.restore();

      this._drawPanel(ctx, cx - 250, cy - 165, 500, 330);

      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "700 22px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = CONFIG.palette.brass;
      ctx.fillText("CONTROLS", cx, cy - 122);

      const rows = [
        ["Q / E or Mouse Wheel", "Rotate polarizer axis (Shift: fine)"],
        ["WASD / Arrows or Drag", "Shift emitter aperture position"],
        ["1 / 2 / 3 / 4", "Switch mirror symmetry (6–12 fold)"],
        ["Space", "Emit optical pulse / capture lock"],
        ["P / Esc", "Pause or resume gameplay"],
        ["R", "Restart current level"],
      ];

      ctx.font = "600 13px 'Segoe UI', system-ui, sans-serif";
      rows.forEach((row, i) => {
        const y = cy - 72 + i * 30;
        ctx.textAlign = "left";
        ctx.fillStyle = CONFIG.palette.cyan;
        ctx.fillText(row[0], cx - 210, y);
        ctx.textAlign = "right";
        ctx.fillStyle = CONFIG.palette.white;
        ctx.fillText(row[1], cx + 210, y);
      });
      ctx.restore();

      this._drawButton(
        ctx,
        cx - 100,
        cy + 106,
        200,
        40,
        "CLOSE (Esc)",
        () => {
          this.showControlsModal = false;
        },
        { id: "controls_close", accent: true }
      );
    }

    _renderLevelSelect(ctx) {
      const cx = CONFIG.logicalWidth * 0.5;
      const cy = CONFIG.logicalHeight * 0.5;

      this._drawPanel(ctx, cx - 340, cy - 245, 680, 490);

      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "700 28px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = CONFIG.palette.brass;
      ctx.fillText("LEVEL SELECTION", cx, cy - 200);
      ctx.restore();

      const cardW = 290;
      const cardH = 88;
      const gapX = 24;
      const gapY = 16;
      const startX = cx - cardW - gapX * 0.5;
      const startY = cy - 158;

      LEVELS.forEach((level, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const x = startX + col * (cardW + gapX);
        const y = startY + row * (cardH + gapY);
        const locked = idx > this.state.unlockedLevel;
        const fold = CONFIG.symmetryOptions[level.symmetryIndex];

        this._drawButton(
          ctx,
          x,
          y,
          cardW,
          cardH,
          locked
            ? `Level ${level.id}: Locked`
            : `${level.id}. ${level.name}`,
          () => this._selectAndPlayLevel(idx),
          {
            id: `level_card_${level.id}`,
            disabled: locked,
            accent: idx === this.state.levelIndex && !locked,
            font: "700 15px 'Segoe UI', system-ui, sans-serif",
          }
        );

        ctx.save();
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.font = "500 11px 'Segoe UI', system-ui, sans-serif";
        ctx.fillStyle = locked
          ? "rgba(238, 244, 255, 0.25)"
          : CONFIG.palette.muted;
        ctx.fillText(
          `${fold}-Fold  ·  ${level.requiredHarmonics} Harmonics  ·  ${level.timeLimit}s`,
          x + cardW * 0.5,
          y + cardH - 10
        );
        ctx.restore();
      });

      this._drawButton(
        ctx,
        cx - 110,
        cy + 184,
        220,
        42,
        "BACK TO MENU (Esc)",
        () => this.transitionTo(GAME_STATES.MAIN_MENU)
      );
    }

    _renderPlayingHUD(ctx) {
      const level = this._getCurrentLevel();
      const {
        polarizerAngle,
        targetAngle,
        symmetryCount,
        intensity,
        totalScore,
        harmonicsCaptured,
        timeRemaining,
        fps,
      } = this.state;

      const pct = Math.round(intensity * 100);
      const timeLow = timeRemaining <= 10;
      const scannedCount =
        this.gameplayObjects && typeof this.gameplayObjects.revealedBridges === "number"
          ? this.gameplayObjects.revealedBridges
          : 0;
      const totalBridges =
        this.gameplayObjects && this.gameplayObjects.bridges
          ? this.gameplayObjects.bridges.length
          : 4;
      const verifiedCount =
        this.gameplayObjects && this.gameplayObjects.bridges
          ? this.gameplayObjects.bridges.filter((b) => b.status === "verified").length
          : 0;
      const critAxes =
        this.gameplayObjects && this.gameplayObjects.symmetryAxes
          ? this.gameplayObjects.symmetryAxes.filter((a) => a.status === "critical").length
          : 0;
      const totalAxes =
        this.gameplayObjects && this.gameplayObjects.symmetryAxes
          ? this.gameplayObjects.symmetryAxes.length
          : symmetryCount;
      const stabPct =
        this.gameplayObjects && this.gameplayObjects.payload
          ? Math.round(this.gameplayObjects.payload.stability * 100)
          : 100;
      const stabLevel =
        this.gameplayObjects && this.gameplayObjects.beam
          ? this.gameplayObjects.beam.stabilityLevel
          : "safe";
      const stabColor =
        stabLevel === "safe"
          ? "#3ef5c5"
          : stabLevel === "warning"
          ? CONFIG.palette.amber
          : CONFIG.palette.danger;

      ctx.save();

      // Top-Left Stained-Glass HUD Card: Level, Objective & Bridge Status
      this._drawPanel(ctx, 18, 14, 300, 68);
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.font = "700 14px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = CONFIG.palette.brass;
      ctx.fillText(`LVL ${level.id}: ${level.name.toUpperCase()}`, 30, 24);

      ctx.font = "500 11px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = CONFIG.palette.white;
      ctx.fillText(
        `OBJECTIVE ${harmonicsCaptured}/${level.requiredHarmonics} HARMONICS  ·  SCORE ${totalScore}`,
        30,
        45
      );
      ctx.fillStyle = CONFIG.palette.muted;
      ctx.fillText(
        `BRIDGES: ${scannedCount}/${totalBridges} SCANNED  ·  ${verifiedCount} SAFE`,
        30,
        62
      );

      // Top-Right Stained-Glass HUD Card: Timer, Stability & Symmetry Axes
      this._drawPanel(ctx, CONFIG.logicalWidth - 318, 14, 300, 68);
      ctx.textAlign = "right";
      ctx.font = "700 14px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = timeLow ? CONFIG.palette.danger : CONFIG.palette.white;
      ctx.fillText(`TIME ${timeRemaining.toFixed(1)}s`, CONFIG.logicalWidth - 30, 24);

      ctx.font = "600 11px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = stabColor;
      ctx.fillText(
        `STABILITY ${stabPct}% (${stabLevel.toUpperCase()})  ·  ALIGN ${pct}%`,
        CONFIG.logicalWidth - 30,
        45
      );
      ctx.fillStyle = critAxes > 0 ? CONFIG.palette.danger : CONFIG.palette.cyan;
      ctx.fillText(
        `${symmetryCount}-FOLD  ·  ${critAxes > 0 ? `CRIT ${critAxes}/${totalAxes}` : "AXES NOMINAL"}  ·  ${radToDeg(polarizerAngle).toFixed(0)}°/${radToDeg(targetAngle).toFixed(0)}°`,
        CONFIG.logicalWidth - 30,
        62
      );

      // Top-Center Stage Instability Meter
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      const zone = this.state.alignmentZone;
      const zoneColor =
        zone === "aligned"
          ? CONFIG.palette.amber
          : zone === "partial"
          ? CONFIG.palette.cyan
          : CONFIG.palette.danger;
      const zoneLabel =
        zone === "aligned"
          ? "ALIGNED · STABLE"
          : zone === "partial"
          ? "PARTIAL ALIGNMENT"
          : "MISALIGNED · DANGER";
      ctx.font = "700 11px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = zoneColor;
      ctx.fillText(zoneLabel, CONFIG.logicalWidth * 0.5, 18);

      const barW = 216;
      const barH = 8;
      const barX = CONFIG.logicalWidth * 0.5 - barW * 0.5;
      const barY = 36;
      ctx.fillStyle = "rgba(18, 24, 48, 0.88)";
      roundRectPath(ctx, barX, barY, barW, barH, 4);
      ctx.fill();
      if (this.state.stealthExposure > 0.01) {
        ctx.fillStyle =
          this.state.stealthExposure > 0.68
            ? CONFIG.palette.danger
            : this.state.stealthExposure > 0.35
            ? CONFIG.palette.amber
            : CONFIG.palette.cyan;
        roundRectPath(ctx, barX, barY, barW * this.state.stealthExposure, barH, 4);
        ctx.fill();
      }
      ctx.strokeStyle = "rgba(216, 178, 100, 0.45)";
      ctx.lineWidth = 1;
      roundRectPath(ctx, barX, barY, barW, barH, 4);
      ctx.stroke();

      ctx.font = "500 10px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = "rgba(238, 244, 255, 0.52)";
      ctx.fillText(
        `INSTABILITY ${Math.round(this.state.stealthExposure * 100)}%  ·  ${fps} FPS`,
        CONFIG.logicalWidth * 0.5,
        48
      );

      // Bottom-center controls hint pill
      const hintW = 720;
      const hintH = 26;
      const hintX = CONFIG.logicalWidth * 0.5 - hintW * 0.5;
      const hintY = CONFIG.logicalHeight - 36;
      roundRectPath(ctx, hintX, hintY, hintW, hintH, 6);
      ctx.fillStyle = "rgba(6, 10, 24, 0.72)";
      ctx.fill();
      ctx.strokeStyle = "rgba(216, 178, 100, 0.28)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "500 11px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = "rgba(238, 244, 255, 0.68)";
      ctx.fillText(
        "Q/E or Wheel: Rotate  ·  WASD/Arrows or Drag: Shift  ·  1-4: Symmetry  ·  Click Safe Bridge: Verify  ·  Space: Pulse  ·  P/Esc: Pause  ·  R: Restart",
        CONFIG.logicalWidth * 0.5,
        hintY + hintH * 0.5
      );

      // Level 1 guided contextual instruction banner
      if (level.guided && this.gameplayObjects) {
        const verifiedSafe = verifiedCount > 0;
        let tip =
          "GUIDE 1/3 · Rotate with Q/E, Mouse Wheel, or Drag to scan a transparent bridge";
        if (scannedCount > 0 && !verifiedSafe) {
          tip =
            "GUIDE 2/3 · Click the glowing SAFE bridge to verify it (+50 pts) & calm the axes";
        } else if (verifiedSafe) {
          tip =
            "GUIDE 3/3 · Align the cyan axis with the dashed gold target & hold (or press Space)";
        }

        const gw = 610;
        const gh = 26;
        const gx = CONFIG.logicalWidth * 0.5 - gw * 0.5;
        const gy = 66;
        roundRectPath(ctx, gx, gy, gw, gh, 6);
        ctx.fillStyle = "rgba(6, 12, 28, 0.82)";
        ctx.fill();
        ctx.strokeStyle = "rgba(62, 245, 197, 0.42)";
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = "600 11px 'Segoe UI', system-ui, sans-serif";
        ctx.fillStyle = "#3ef5c5";
        ctx.fillText(tip, CONFIG.logicalWidth * 0.5, gy + gh * 0.5);
      }
      ctx.restore();
    }

    _renderPausedOverlay(ctx) {
      this._renderPlayingHUD(ctx);
      ctx.save();
      ctx.fillStyle = "rgba(5, 7, 13, 0.55)";
      ctx.fillRect(0, 0, CONFIG.logicalWidth, CONFIG.logicalHeight);
      ctx.restore();

      const cx = CONFIG.logicalWidth * 0.5;
      const cy = CONFIG.logicalHeight * 0.5;
      this._drawPanel(ctx, cx - 210, cy - 150, 420, 300);

      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "700 28px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = CONFIG.palette.brass;
      ctx.fillText("PAUSED", cx, cy - 92);
      ctx.restore();

      this._drawButton(
        ctx,
        cx - 130,
        cy - 40,
        260,
        44,
        "RESUME (P / Esc)",
        () => this.transitionTo(GAME_STATES.PLAYING, { resume: true }),
        { accent: true }
      );
      this._drawButton(
        ctx,
        cx - 130,
        cy + 16,
        260,
        44,
        "RESTART LEVEL (R)",
        () => this.transitionTo(GAME_STATES.PLAYING)
      );
      this._drawButton(
        ctx,
        cx - 130,
        cy + 72,
        260,
        44,
        "MAIN MENU (M)",
        () => this.transitionTo(GAME_STATES.MAIN_MENU)
      );
    }

    _renderLevelCompletedOverlay(ctx) {
      const cx = CONFIG.logicalWidth * 0.5;
      const cy = CONFIG.logicalHeight * 0.5;
      const level = this._getCurrentLevel();
      const hasNext = this.state.levelIndex < LEVELS.length - 1;

      ctx.save();
      ctx.fillStyle = "rgba(5, 7, 13, 0.52)";
      ctx.fillRect(0, 0, CONFIG.logicalWidth, CONFIG.logicalHeight);
      ctx.restore();

      this._drawPanel(ctx, cx - 240, cy - 165, 480, 330);

      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "700 28px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = CONFIG.palette.amber;
      ctx.fillText("LEVEL COMPLETED", cx, cy - 106);

      ctx.font = "500 15px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = CONFIG.palette.white;
      ctx.fillText(`${level.id}. ${level.name}`, cx, cy - 68);

      ctx.font = "500 13px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = CONFIG.palette.muted;
      ctx.fillText(
        `Level Score: ${this.state.levelScore}  (Time +${this.state.timeBonus}, Stability +${this.state.stabilityBonus})`,
        cx,
        cy - 36
      );
      ctx.restore();

      this._drawButton(
        ctx,
        cx - 140,
        cy + 4,
        280,
        44,
        hasNext ? "NEXT LEVEL (Enter)" : "LEVEL SELECT (Enter)",
        () => {
          if (hasNext) {
            this.state.levelIndex += 1;
            this.transitionTo(GAME_STATES.PLAYING);
          } else {
            this.transitionTo(GAME_STATES.LEVEL_SELECT);
          }
        },
        { accent: true }
      );
      this._drawButton(
        ctx,
        cx - 140,
        cy + 58,
        280,
        42,
        "REPLAY LEVEL (R)",
        () => this.transitionTo(GAME_STATES.PLAYING)
      );
      this._drawButton(
        ctx,
        cx - 140,
        cy + 108,
        280,
        40,
        "MAIN MENU (Esc)",
        () => this.transitionTo(GAME_STATES.MAIN_MENU)
      );
    }

    _renderGameOverOverlay(ctx) {
      const cx = CONFIG.logicalWidth * 0.5;
      const cy = CONFIG.logicalHeight * 0.5;
      const level = this._getCurrentLevel();

      ctx.save();
      ctx.fillStyle = "rgba(5, 7, 13, 0.58)";
      ctx.fillRect(0, 0, CONFIG.logicalWidth, CONFIG.logicalHeight);
      ctx.restore();

      this._drawPanel(ctx, cx - 240, cy - 160, 480, 320);

      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "700 30px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = CONFIG.palette.danger;
      ctx.fillText("GAME OVER", cx, cy - 102);

      ctx.font = "500 15px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = CONFIG.palette.white;
      ctx.fillText(
        `${this.state.gameOverReason} (${level.id}. ${level.name})`,
        cx,
        cy - 64
      );

      ctx.font = "500 14px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = CONFIG.palette.muted;
      ctx.fillText(
        `Harmonics: ${this.state.harmonicsCaptured}/${level.requiredHarmonics}   ·   Score: ${this.state.totalScore}   ·   Best: ${this.state.bestScore}`,
        cx,
        cy - 32
      );
      ctx.restore();

      this._drawButton(
        ctx,
        cx - 140,
        cy + 6,
        280,
        44,
        "RETRY LEVEL (Enter / R)",
        () => this.transitionTo(GAME_STATES.PLAYING),
        { accent: true }
      );
      this._drawButton(
        ctx,
        cx - 140,
        cy + 60,
        280,
        42,
        "LEVEL SELECT (L)",
        () => this.transitionTo(GAME_STATES.LEVEL_SELECT)
      );
      this._drawButton(
        ctx,
        cx - 140,
        cy + 110,
        280,
        40,
        "MAIN MENU (Esc)",
        () => this.transitionTo(GAME_STATES.MAIN_MENU)
      );
    }

    /* -----------------------------------------------------------------------
     * Main Frame Loop
     * ----------------------------------------------------------------------- */
    _update(dt) {
      this.state.elapsed += dt;
      this._fpsAccumulator += dt;
      this._fpsFrames += 1;
      if (this._fpsAccumulator >= 0.5) {
        this.state.fps = Math.round(this._fpsFrames / this._fpsAccumulator);
        this._fpsAccumulator = 0;
        this._fpsFrames = 0;
      }

      const presses = this.input.consumePresses();
      const handler = this.stateHandlers[this.currentState];
      if (handler && typeof handler.update === "function") {
        handler.update(dt, presses);
      }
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

  window.__KALEIDO_POLARISCOPE__ = {
    states: GAME_STATES,
    transitionTo: (nextState, options) => game.transitionTo(nextState, options),
    getState: () => ({
      currentState: game.currentState,
      levelIndex: game.state.levelIndex,
      unlockedLevel: game.state.unlockedLevel,
      totalScore: game.state.totalScore,
      levelScore: game.state.levelScore,
      timeRemaining: game.state.timeRemaining,
      harmonicsCaptured: game.state.harmonicsCaptured,
      intensity: game.state.intensity,
      symmetryCount: game.state.symmetryCount,
      polarizerDeg: radToDeg(game.state.polarizerAngle),
      targetDeg: radToDeg(game.state.targetAngle),
    }),
  };
})();
