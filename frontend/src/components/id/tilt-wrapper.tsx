import { useCallback, useEffect, useRef } from 'react';
import { clamp, ease } from '../home/ui-util';

const DESKTOP_QUERY = '(min-width: 1024px)';

/* ------------------------------------------------------------------ */
/* Gyro tuning                                                         */
/* ------------------------------------------------------------------ */
const GYRO_RANGE_DEG = 20; // phone rotation (deg) that gives full card deflection
const GYRO_DEADZONE_DEG = 0.6; // ignore hand tremor below this
const GYRO_RECENTER_TAU_S = 4; // neutral pose drifts to your current hold over ~this many seconds
const GYRO_SMOOTH_TAU_S = 0.09; // output smoothing; lower = snappier, higher = smoother
const GYRO_SIGN = { x: -1, y: -1 }; // flip a sign if that axis feels inverted
const GYRO_EPSILON = 0.0005; // skip DOM writes when nothing visibly changed

/* ------------------------------------------------------------------ */
/* Quaternion helpers (w, x, y, z)                                     */
/* ------------------------------------------------------------------ */
type Quat = [number, number, number, number];
const RAD = Math.PI / 180;

// W3C DeviceOrientation Z-X'-Y'' Euler angles -> quaternion
const quatFromEuler = (alphaDeg: number, betaDeg: number, gammaDeg: number): Quat => {
  const cX = Math.cos((betaDeg * RAD) / 2), sX = Math.sin((betaDeg * RAD) / 2);
  const cY = Math.cos((gammaDeg * RAD) / 2), sY = Math.sin((gammaDeg * RAD) / 2);
  const cZ = Math.cos((alphaDeg * RAD) / 2), sZ = Math.sin((alphaDeg * RAD) / 2);
  return [
    cX * cY * cZ - sX * sY * sZ,
    sX * cY * cZ - cX * sY * sZ,
    cX * sY * cZ + sX * cY * sZ,
    cX * cY * sZ + sX * sY * cZ,
  ];
};

const quatMul = (a: Quat, b: Quat): Quat => [
  a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
  a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
  a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
];

const quatConj = (q: Quat): Quat => [q[0], -q[1], -q[2], -q[3]];

// Normalised lerp along the short arc (q and -q are the same rotation)
const quatNlerp = (a: Quat, b: Quat, t: number): Quat => {
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const s = dot < 0 ? -1 : 1;
  const r: Quat = [
    a[0] + (s * b[0] - a[0]) * t,
    a[1] + (s * b[1] - a[1]) * t,
    a[2] + (s * b[2] - a[2]) * t,
    a[3] + (s * b[3] - a[3]) * t,
  ];
  const n = Math.hypot(r[0], r[1], r[2], r[3]) || 1;
  return [r[0] / n, r[1] / n, r[2] / n, r[3] / n];
};

// Rotation of `now` relative to `base` about the PHONE's own axes (radians).
const relativeRotation = (base: Quat, now: Quat): [number, number, number] => {
  let q = quatMul(quatConj(base), now);
  if (q[0] < 0) q = [-q[0], -q[1], -q[2], -q[3]];
  const s = Math.hypot(q[1], q[2], q[3]);
  if (s < 1e-9) return [0, 0, 0];
  const angle = 2 * Math.atan2(s, q[0]);
  return [(q[1] / s) * angle, (q[2] / s) * angle, (q[3] / s) * angle];
};

// Shrinks small values to zero without a visible step at the edge
const deadzone = (v: number, dz: number) =>
  Math.sign(v) * Math.max(0, Math.abs(v) - dz);

/* ------------------------------------------------------------------ */
/* Shared sensor: ONE deviceorientation listener + ONE permission      */
/* flow for every TiltCard on the page, ref-counted.                   */
/* ------------------------------------------------------------------ */
const sensor = {
  refs: 0,
  latest: null as Quat | null,
  rotateListeners: new Set<() => void>(),
  teardown: null as null | (() => void),
};

const GESTURE_EVENTS = ['click', 'touchend'] as const;

function startSensor() {
  if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return;

  const DOE = DeviceOrientationEvent as unknown as {
    requestPermission?: () => Promise<string>;
  };

  let cancelled = false;
  let attached = false;

  const onOrientation = (e: DeviceOrientationEvent) => {
    if (e.beta == null || e.gamma == null) return; // desktop / no sensor
    sensor.latest = quatFromEuler(e.alpha ?? 0, e.beta, e.gamma);
  };

  const onScreenRotate = () => {
    sensor.rotateListeners.forEach((fn) => fn());
  };

  const attach = () => {
    if (attached || cancelled) return;
    attached = true;
    window.addEventListener('deviceorientation', onOrientation);
    screen.orientation?.addEventListener?.('change', onScreenRotate);
  };

  const removeGesture = () =>
    GESTURE_EVENTS.forEach((ev) => window.removeEventListener(ev, onGesture));

  const addGesture = () => {
    if (cancelled) return;
    GESTURE_EVENTS.forEach((ev) =>
      window.addEventListener(ev, onGesture, { passive: true }),
    );
  };

  // Automatic permission: first tap anywhere asks, so the user never needs a button
  async function onGesture() {
    try {
      const state = await DOE.requestPermission!();
      if (state === 'granted') {
        attach();
        removeGesture();
      }
    } catch {
      /* keep waiting for the next tap */
    }
  }

  if (typeof DOE.requestPermission !== 'function') {
    attach(); // Android and most others: no permission API
  } else {
    // Try silently first (works if already granted), else wait for the first tap
    DOE.requestPermission()
      .then((state) => {
        if (state === 'granted') attach();
        else addGesture();
      })
      .catch(addGesture);
  }

  sensor.teardown = () => {
    cancelled = true;
    removeGesture();
    window.removeEventListener('deviceorientation', onOrientation);
    screen.orientation?.removeEventListener?.('change', onScreenRotate);
  };
}

function subscribeSensor(onRotate: () => void) {
  sensor.rotateListeners.add(onRotate);
  if (++sensor.refs === 1) startSensor();
  return () => {
    sensor.rotateListeners.delete(onRotate);
    if (--sensor.refs === 0) {
      sensor.teardown?.();
      sensor.teardown = null;
      sensor.latest = null;
    }
  };
}

/* ------------------------------------------------------------------ */

type TiltCardProps = {
  children: React.ReactNode;
  rotateX?: number;
  rotateY?: number;
  rotateZ?: number;
  perspective?: number;
  thickness?: number;
  intensity?: number;
  disabled?: boolean;
  desktopInteractionOnly?: boolean;
  className?: string;
  onClick?: () => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  role?: React.AriaRole;
  tabIndex?: number;
  'aria-label'?: string;
  cursorClass?: string;
  isInteractable?: boolean;
};

export const TiltCard: React.FC<TiltCardProps> = ({
  children,
  rotateX = 20,
  rotateY = 12,
  rotateZ = -20,
  perspective = 700,
  thickness = 14,
  intensity = 9,
  disabled = false,
  desktopInteractionOnly = false,
  className = '',
  onClick,
  onKeyDown,
  role,
  tabIndex,
  'aria-label': ariaLabel,
  cursorClass,
  isInteractable = true,
}) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const tiltRef = useRef<HTMLDivElement>(null);
  const glintRef = useRef<HTMLDivElement>(null);

  const transformFor = useCallback(
    (nx: number, ny: number) =>
      `perspective(${perspective}px) rotateX(${rotateX - ease(ny) * intensity}deg) rotateY(${rotateY + ease(nx) * intensity}deg) rotateZ(${rotateZ}deg)`,
    [perspective, rotateX, rotateY, rotateZ, intensity],
  );

  // Pointer and sensor updates write CSS variables directly so React renders do not reset them.
  const apply = useCallback(
    (nx: number, ny: number, transition: string) => {
      const tilt = tiltRef.current;
      const glint = glintRef.current;
      if (!tilt || !glint) return;

      tilt.style.setProperty('--tilt-transition', transition);
      tilt.style.setProperty('--tilt-transform', transformFor(nx, ny));

      const mag = Math.min(1, Math.hypot(nx, ny));
      // Compositor-only (transform + opacity): no repaint of the gradient per frame
      glint.style.transform = `translateX(${-nx * 40 - ny * 20}%)`;
      glint.style.opacity = String(0.15 + 0.85 * mag);
    },
    [transformFor],
  );

  const reset = useCallback(() => {
    const tilt = tiltRef.current;
    const glint = glintRef.current;
    if (!tilt || !glint) return;
    tilt.style.setProperty('--tilt-transition', 'transform 500ms ease-out');
    tilt.style.setProperty('--tilt-transform', transformFor(0, 0));
    glint.style.opacity = '0';
  }, [transformFor]);

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isInteractable || disabled || e.pointerType !== 'mouse') return;
    if (desktopInteractionOnly && !window.matchMedia(DESKTOP_QUERY).matches) {
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = clamp(((e.clientX - rect.left) / rect.width) * 2 - 1);
    const ny = clamp(((e.clientY - rect.top) / rect.height) * 2 - 1);
    apply(nx, ny, 'transform 80ms ease-out');
  };

  useEffect(() => {
    if (!disabled) return;
    tiltRef.current?.style.setProperty(
      '--tilt-transition',
      'transform 300ms ease-out',
    );
    if (glintRef.current) glintRef.current.style.opacity = '0';
  }, [disabled]);

  // Gyroscope (quaternion pipeline). The rAF loop only runs while the card
  // is on screen and the tab is visible; the sensor itself is shared.
  const gyroEnabled = isInteractable && !disabled && !desktopInteractionOnly;

  useEffect(() => {
    const root = rootRef.current;
    if (
      !gyroEnabled ||
      !root ||
      typeof window === 'undefined' ||
      !('DeviceOrientationEvent' in window)
    )
      return;

    let base: Quat | null = null; // neutral pose, slowly follows the sensor
    let raf = 0;
    let lastT = 0;
    let sx = 0; // smoothed output
    let sy = 0;
    let wroteX = NaN; // last values written to the DOM
    let wroteY = NaN;
    let inView = false;

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const latest = sensor.latest;
      if (!latest) return;
      if (!base) base = latest;

      const dt = lastT ? Math.min((now - lastT) / 1000, 0.1) : 1 / 60;
      lastT = now;

      // Neutral pose drifts toward how the phone is currently held
      base = quatNlerp(base, latest, 1 - Math.exp(-dt / GYRO_RECENTER_TAU_S));

      // Rotation since neutral, about the phone's own axes (radians)
      const [vx, vy] = relativeRotation(base, latest);

      // Express it about the screen's axes so landscape works too
      const a = (screen.orientation?.angle ?? 0) * RAD;
      const pitch = vx * Math.cos(a) - vy * Math.sin(a); // top toward / away from you
      const turn = vx * Math.sin(a) + vy * Math.cos(a); // turning left / right

      const dz = GYRO_DEADZONE_DEG * RAD;
      const range = GYRO_RANGE_DEG * RAD;
      const tx = clamp((GYRO_SIGN.x * deadzone(turn, dz)) / range);
      const ty = clamp((GYRO_SIGN.y * deadzone(pitch, dz)) / range);

      const k = 1 - Math.exp(-dt / GYRO_SMOOTH_TAU_S);
      sx += (tx - sx) * k;
      sy += (ty - sy) * k;

      // Skip the style writes (and the layout/composite work) when nothing changed
      if (
        Math.abs(sx - wroteX) < GYRO_EPSILON &&
        Math.abs(sy - wroteY) < GYRO_EPSILON
      )
        return;
      wroteX = sx;
      wroteY = sy;
      apply(sx, sy, 'none');
    };

    const sync = () => {
      const shouldRun = inView && !document.hidden;
      if (shouldRun && !raf) {
        lastT = 0; // avoid a big dt after a pause
        raf = requestAnimationFrame(tick);
      } else if (!shouldRun && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };

    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      sync();
    });
    observer.observe(root);
    document.addEventListener('visibilitychange', sync);

    // Portrait <-> landscape: re-centre
    const unsubscribe = subscribeSensor(() => {
      base = sensor.latest;
    });

    return () => {
      if (raf) cancelAnimationFrame(raf);
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
      unsubscribe();
    };
  }, [apply, gyroEnabled]);

  const rest = disabled ? 'none' : transformFor(0, 0);

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      {/* Hover area: untransformed and only as big as the card, so it never moves while tilting */}
      <div
        className={`relative -m-3 p-3${cursorClass ? ` ${cursorClass}` : ''}`}
        onPointerMove={onPointerMove}
        onPointerLeave={(e) => {
          if (
            e.relatedTarget instanceof Node &&
            e.currentTarget.contains(e.relatedTarget)
          ) {
            return;
          }
          reset();
        }}
        onClick={onClick}
        onKeyDown={onKeyDown}
        role={role}
        tabIndex={tabIndex}
        aria-label={ariaLabel}
      >
        <div
          ref={tiltRef}
          className={`relative ${
            desktopInteractionOnly
              ? '[transform:var(--tilt-rest-transform)] [transition:none] lg:[transform:var(--tilt-transform)] lg:[transition:var(--tilt-transition)]'
              : '[transform:var(--tilt-transform)] [transition:var(--tilt-transition)]'
          }`}
          style={{
            ['--tilt-rest-transform' as string]: rest,
            ['--tilt-transform' as string]: rest,
            transformStyle: 'preserve-3d',
          }}
        >
          {thickness > 0 && (
            <div
              aria-hidden
              className="absolute -inset-2 rounded-[1.25rem] border border-white/30 bg-white/10"
              style={{ transform: `translateZ(-${thickness}px)` }}
            />
          )}
          <div className="relative rounded-2xl shadow-[0_20px_50px_rgba(0,177,237,0.24)]">
            {children}
            <div
              aria-hidden
              className={`pointer-events-none absolute inset-0 overflow-hidden rounded-2xl ${
                desktopInteractionOnly ? 'hidden lg:block' : ''
              }`}
            >
              <div
                ref={glintRef}
                className="absolute inset-0"
                style={{
                  opacity: 0,
                  background:
                    'linear-gradient(115deg, transparent 32%, rgba(255,255,255,0.55) 50%, transparent 68%)',
                  transition: 'opacity 300ms ease-out',
                  willChange: 'transform, opacity',
                }}
              />
            </div>
          </div>
        </div>
      </div>

      <div
        aria-hidden
        className="pointer-events-none absolute bottom-3 left-1/2 h-10 w-64 -translate-x-1/2 rounded-[50%] bg-cyan-400/10 blur-2xl"
      />
    </div>
  );
};