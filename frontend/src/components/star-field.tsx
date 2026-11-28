import { useEffect, useRef } from "react";

type StarfieldProps = {
  starCount?: number; // overrides the auto count (220 mobile / 450 desktop)
  speed?: number;     // travel speed; 0.08 is slow, 0.3+ is fast
  streak?: number;    // streak length multiplier; 0 gives plain dots
  maxFps?: number;    // frame cap; 30 halves GPU work and is barely visible at slow speeds
  nebulas?: boolean;  // random nebula clouds (the most expensive effect); off by default
  bigStars?: boolean; // the occasional big glowing spheres; off by default
  className?: string;
};

type Star = { x: number; y: number; z: number; warm: boolean };
type BigStar = { x: number; y: number; z: number; size: number; sprite: HTMLCanvasElement };
type Nebula = { x: number; y: number; z: number; sprite: number; size: number; angle: number };

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const NUM_BUCKETS = 8;

// Per-bucket stroke styles never change, so build the strings once
const bucketD = (i: number) => (i + 0.5) / NUM_BUCKETS;
const COOL_STYLE = Array.from(
  { length: NUM_BUCKETS },
  (_, i) => `hsla(210,80%,85%,${(0.15 + bucketD(i) * 0.85).toFixed(2)})`,
);
const WARM_STYLE = Array.from(
  { length: NUM_BUCKETS },
  (_, i) => `hsla(35,80%,85%,${(0.15 + bucketD(i) * 0.85).toFixed(2)})`,
);
const BUCKET_WIDTH = Array.from({ length: NUM_BUCKETS }, (_, i) => 0.4 + bucketD(i) * 1.8);

const makeNebulaSprite = (baseHue: number) => {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.globalCompositeOperation = "lighter";
  for (let i = 0; i < 8; i++) {
    const x = rand(70, 186), y = rand(70, 186), r = rand(50, 100);
    const hue = baseHue + rand(-25, 25);
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `hsla(${hue},80%,55%,0.35)`);
    grad.addColorStop(1, `hsla(${hue},80%,40%,0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
  }
  return c;
};

// Rendered once per big star; drawing it is a cheap drawImage instead of a new gradient every frame
const makeBigStarSprite = (hue: number) => {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, `hsla(${hue},60%,98%,1)`);
  grad.addColorStop(0.25, `hsla(${hue},90%,75%,0.6)`);
  grad.addColorStop(1, `hsla(${hue},90%,60%,0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return c;
};

export default function Starfield({
  starCount,
  speed = 0.08,
  streak = 1,
  maxFps = 30,
  nebulas: nebulasOn = false,
  bigStars: bigStarsOn = false,
  className = "",
}: StarfieldProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const reduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isMobile =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(max-width: 768px), (pointer: coarse)").matches;

    const count = starCount ?? (isMobile ? 220 : 450);
    const maxBigStars = bigStarsOn && !reduced ? 2 : 0;
    const maxNebulas = nebulasOn && !reduced ? (isMobile ? 1 : 2) : 0;
    const dprCap = isMobile ? 1 : 1.5;
    const minInterval = Math.max(0, 1000 / maxFps - 2); // -2ms tolerates vsync jitter

    let w = 0, h = 0, raf = 0, last = performance.now();
    let nextBig = 6, nextNebula = 4;
    let visible = false;

    const coolBuf = Array.from({ length: NUM_BUCKETS }, () => new Float32Array(count * 4));
    const warmBuf = Array.from({ length: NUM_BUCKETS }, () => new Float32Array(count * 4));
    const coolN = new Int32Array(NUM_BUCKETS);
    const warmN = new Int32Array(NUM_BUCKETS);

    const resetStar = (s: Star, far: boolean) => {
      s.x = rand(-1, 1);
      s.y = rand(-1, 1);
      s.z = far ? 1 : rand(0.02, 1);
      s.warm = Math.random() >= 0.7;
    };
    const stars: Star[] = Array.from({ length: count }, () => {
      const s = { x: 0, y: 0, z: 0, warm: false };
      resetStar(s, false);
      return s;
    });

    const bigStars: BigStar[] = [];
    const nebulas: Nebula[] = [];
    const sprites = maxNebulas > 0 ? [210, 275, 330].map(makeNebulaSprite) : [];

    const spawnBigStar = () => {
      if (bigStars.length >= maxBigStars) return;
      bigStars.push({
        x: (Math.random() < 0.5 ? -1 : 1) * rand(0.35, 0.9),
        y: rand(-0.7, 0.7),
        z: 1,
        size: rand(0.04, 0.09),
        sprite: makeBigStarSprite(rand(190, 320)),
      });
    };

    // Tuning: where nebulas may appear (as fractions of half the screen width/height)
    const NEBULA_MIN_OFFSET = 0.9;
    const NEBULA_MAX_OFFSET = 1.0;
    const NEBULA_Y_RANGE = 0.1;

    const spawnNebula = () => {
      if (nebulas.length >= maxNebulas || sprites.length === 0) return;
      const scale = (w + h) / 3;
      const side = Math.random() < 0.5 ? -1 : 1;
      const x = (side * rand(NEBULA_MIN_OFFSET, NEBULA_MAX_OFFSET) * (w / 2)) / scale;
      const y = (rand(-NEBULA_Y_RANGE, NEBULA_Y_RANGE) * (h / 2)) / scale;
      const size = Math.min(rand(0.25, 0.5), Math.abs(x) * 0.5);
      nebulas.push({
        x,
        y,
        z: 1,
        sprite: Math.floor(Math.random() * sprites.length),
        size,
        angle: rand(0, Math.PI * 2),
      });
    };

    const flush = (bufs: Float32Array[], counts: Int32Array, styles: string[]) => {
      for (let i = 0; i < NUM_BUCKETS; i++) {
        const n = counts[i];
        if (n === 0) continue;
        ctx.strokeStyle = styles[i];
        ctx.lineWidth = BUCKET_WIDTH[i];
        ctx.beginPath();
        const buf = bufs[i];
        for (let j = 0; j < n; j += 4) {
          ctx.moveTo(buf[j], buf[j + 1]);
          ctx.lineTo(buf[j + 2], buf[j + 3]);
        }
        ctx.stroke();
        counts[i] = 0;
      }
    };

    const draw = (dt: number) => {
      if (w === 0) return;

      ctx.clearRect(0, 0, w, h);
      const cx = w / 2, cy = h / 2;
      const scale = (w + h) / 3; // balanced for portrait and landscape
      const short = Math.min(w, h);
      const maxNebulaR = short * 1.0;
      const maxStarR = short * 0.2;
      const move = reduced ? 0 : speed * dt;

      // Nebulas (behind stars): only exist when the flag is on
      if (maxNebulas > 0) {
        nextNebula -= dt;
        if (nextNebula <= 0) {
          spawnNebula();
          nextNebula = rand(25, 50);
        }
        for (let i = nebulas.length - 1; i >= 0; i--) {
          const n = nebulas[i];
          n.z -= move * 0.2;
          const sx = cx + (n.x / n.z) * scale;
          const sy = cy + (n.y / n.z) * scale;
          const r = Math.min((n.size / n.z) * scale, maxNebulaR);
          if (n.z < 0.25 || sx < -r || sx > w + r || sy < -r || sy > h + r) {
            nebulas.splice(i, 1);
            continue;
          }
          const alpha = Math.min(1, (1 - n.z) * 5) * Math.min(1, (n.z - 0.25) * 4) * 0.5;
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.translate(sx, sy);
          ctx.rotate(n.angle);
          ctx.drawImage(sprites[n.sprite], -r, -r, r * 2, r * 2);
          ctx.restore();
        }
      }

      // Stars
      for (const s of stars) {
        const prevZ = s.z + speed * 0.05 * streak;
        s.z -= move;
        const sx = cx + (s.x / s.z) * scale;
        const sy = cy + (s.y / s.z) * scale;
        if (s.z < 0.02 || sx < -50 || sx > w + 50 || sy < -50 || sy > h + 50) {
          resetStar(s, true);
          continue;
        }
        const px = cx + (s.x / prevZ) * scale;
        const py = cy + (s.y / prevZ) * scale;
        const bi = Math.max(0, Math.min(NUM_BUCKETS - 1, Math.floor((1 - s.z) * NUM_BUCKETS)));
        const buf = s.warm ? warmBuf[bi] : coolBuf[bi];
        const counts = s.warm ? warmN : coolN;
        const k = counts[bi];
        buf[k] = px;
        buf[k + 1] = py;
        buf[k + 2] = sx + 0.01;
        buf[k + 3] = sy;
        counts[bi] = k + 4;
      }
      flush(coolBuf, coolN, COOL_STYLE);
      flush(warmBuf, warmN, WARM_STYLE);

      // Occasional big stars
      if (maxBigStars > 0) {
        nextBig -= dt;
        if (nextBig <= 0) {
          spawnBigStar();
          nextBig = rand(15, 35);
        }
      }
      for (let i = bigStars.length - 1; i >= 0; i--) {
        const b = bigStars[i];
        b.z -= move * 0.35;
        const sx = cx + (b.x / b.z) * scale;
        const sy = cy + (b.y / b.z) * scale;
        const r = Math.min((b.size / b.z) * scale, maxStarR);
        if (b.z < 0.2 || sx < -r || sx > w + r || sy < -r || sy > h + r) {
          bigStars.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = Math.min(1, (1 - b.z) * 6) * Math.min(1, (b.z - 0.2) * 5);
        ctx.drawImage(b.sprite, sx - r, sy - r, r * 2, r * 2);
      }
      ctx.globalAlpha = 1;
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const elapsed = now - last;
      if (elapsed < minInterval) return; // frame cap
      last = now;
      draw(Math.min(elapsed / 1000, 0.05));
    };

    // Only spin the loop while the canvas is on screen and the tab is visible.
    // With reduced motion nothing animates, so no loop at all (one static draw on resize).
    const sync = () => {
      const shouldRun = visible && !document.hidden && !reduced;
      if (shouldRun && !raf) {
        last = performance.now();
        raf = requestAnimationFrame(loop);
      } else if (!shouldRun && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };

    // Size from the canvas itself (it's position: fixed, so the parent's size is irrelevant)
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      const nw = canvas.clientWidth;
      const nh = canvas.clientHeight;
      const pw = Math.round(nw * dpr);
      const ph = Math.round(nh * dpr);
      w = nw;
      h = nh;
      // Assigning width/height clears and resets the context, so only do it when it changed
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = "lighter";
      ctx.lineCap = "round";
      if (reduced) draw(0);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();

    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      sync();
    });
    io.observe(canvas);
    document.addEventListener("visibilitychange", sync);

    return () => {
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, [starCount, speed, streak, maxFps, nebulasOn, bigStarsOn]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className={`fixed left-0 top-0 z-50 w-full h-[100lvh] pointer-events-none ${className}`}
    />
  );
}