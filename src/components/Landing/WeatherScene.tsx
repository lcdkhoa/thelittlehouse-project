// ─── WeatherScene — the weather-reactive background layer ─────────────────────
// A full-bleed layer behind the mascot. It blends a weather-tinted gradient over
// the theme background, draws falling rain/snow on a lightweight <canvas>, and
// layers soft CSS decoration (celestial glow, drifting clouds, fog veil, and a
// thunderstorm lightning flash).
//
// Performance + a11y:
//  - Particles run on a single requestAnimationFrame loop, sized to the device
//    pixel ratio and capped by viewport area; the loop is skipped entirely when
//    the visitor prefers reduced motion (a static frame is drawn once instead).
//  - Mounted client-only so the canvas + window measurements never run on the
//    server (mirrors MascotVideo's approach).
"use client";

import { Box, keyframes } from "@mui/material";
import { useEffect, useMemo, useRef, useState } from "react";
import type { WeatherCondition } from "@/hooks/useWeather";
import { sceneFor, type WeatherScene as Scene } from "./weather-visuals";

interface Particle {
  x: number;
  y: number;
  len: number; // rain streak length / snow radius
  speed: number;
  drift: number; // horizontal sway
  sway: number; // snow phase
  alpha: number;
}

const drift = keyframes`
  from { transform: translateX(-8%); }
  to   { transform: translateX(8%); }
`;

const flash = keyframes`
  0%, 92%, 100% { opacity: 0; }
  93%           { opacity: 0.55; }
  94%           { opacity: 0.1; }
  95%           { opacity: 0.5; }
  97%           { opacity: 0; }
`;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export default function WeatherScene({
  condition,
  isDay,
  dark,
}: {
  condition: WeatherCondition | null | undefined;
  isDay: boolean;
  dark: boolean;
}) {
  const [mounted, setMounted] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const scene: Scene = useMemo(() => sceneFor(condition, isDay, dark), [condition, isDay, dark]);

  useEffect(() => {
    setMounted(true);
  }, []);

  // ── Particle loop (rain / snow) ────────────────────────────────────────────
  useEffect(() => {
    if (!mounted) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (scene.precip === "none" || scene.intensity <= 0) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const reduce = prefersReducedMotion();
    let raf = 0;
    let particles: Particle[] = [];
    let w = 0;
    let h = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const isSnow = scene.precip === "snow";

    function resize() {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas!.width = Math.floor(w * dpr);
      canvas!.height = Math.floor(h * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Density scales with viewport area, capped for performance.
      const base = (w * h) / (isSnow ? 14000 : 9000);
      const count = Math.min(Math.round(base * scene.intensity), isSnow ? 220 : 320);
      particles = Array.from({ length: count }, () => spawn(true));
    }

    function spawn(initial: boolean): Particle {
      if (isSnow) {
        return {
          x: Math.random() * w,
          y: initial ? Math.random() * h : -8,
          len: 1.4 + Math.random() * 2.6,
          speed: 0.4 + Math.random() * 0.9,
          drift: 0.3 + Math.random() * 0.7,
          sway: Math.random() * Math.PI * 2,
          alpha: 0.5 + Math.random() * 0.45,
        };
      }
      return {
        x: Math.random() * w,
        y: initial ? Math.random() * h : -20,
        len: 9 + Math.random() * 14,
        speed: 7 + Math.random() * 6,
        drift: 0.6 + Math.random() * 0.8,
        sway: 0,
        alpha: 0.18 + Math.random() * 0.25,
      };
    }

    function drawFrame() {
      ctx!.clearRect(0, 0, w, h);
      if (isSnow) {
        ctx!.fillStyle = "#FFFFFF";
        for (const p of particles) {
          ctx!.globalAlpha = p.alpha;
          ctx!.beginPath();
          ctx!.arc(p.x, p.y, p.len, 0, Math.PI * 2);
          ctx!.fill();
        }
      } else {
        ctx!.strokeStyle = dark ? "rgba(180,200,255,1)" : "rgba(120,150,210,1)";
        ctx!.lineWidth = 1.1;
        for (const p of particles) {
          ctx!.globalAlpha = p.alpha;
          ctx!.beginPath();
          ctx!.moveTo(p.x, p.y);
          ctx!.lineTo(p.x - p.drift, p.y + p.len);
          ctx!.stroke();
        }
      }
      ctx!.globalAlpha = 1;
    }

    function step() {
      for (const p of particles) {
        if (isSnow) {
          p.sway += 0.01;
          p.y += p.speed;
          p.x += Math.sin(p.sway) * p.drift;
        } else {
          p.y += p.speed;
          p.x -= p.drift;
        }
        if (p.y > h + 20) Object.assign(p, spawn(false));
      }
      drawFrame();
      raf = requestAnimationFrame(step);
    }

    resize();
    window.addEventListener("resize", resize);

    if (reduce) {
      drawFrame(); // single static frame, no animation
    } else {
      raf = requestAnimationFrame(step);
    }

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [mounted, scene, dark]);

  if (!mounted) return null;

  return (
    <Box aria-hidden sx={{ position: "absolute", inset: 0, zIndex: 0, overflow: "hidden" }}>
      {/* Weather-tinted gradient over the theme background */}
      <Box
        sx={{
          position: "absolute",
          inset: 0,
          transition: "background 1.2s ease",
          background: `radial-gradient(130% 90% at 50% -10%, ${scene.tintA} 0%, transparent 55%),
            linear-gradient(180deg, ${scene.tintB} 0%, transparent 70%)`,
        }}
      />

      {/* Celestial glow (sun / moon) */}
      {scene.glow ? (
        <Box
          sx={{
            position: "absolute",
            top: "8%",
            right: "14%",
            width: "min(34vw, 360px)",
            aspectRatio: "1 / 1",
            borderRadius: "50%",
            filter: "blur(8px)",
            background: `radial-gradient(circle, ${scene.glow} 0%, transparent 65%)`,
          }}
        />
      ) : null}

      {/* Drifting clouds */}
      {scene.clouds
        ? [0, 1, 2].map((i) => (
            <Box
              key={i}
              sx={{
                position: "absolute",
                top: `${8 + i * 16}%`,
                left: `${i * 26 - 10}%`,
                width: `${260 + i * 90}px`,
                height: `${70 + i * 18}px`,
                borderRadius: "9999px",
                filter: "blur(26px)",
                opacity: dark ? 0.16 : 0.28,
                background: dark
                  ? "rgba(180,188,220,1)"
                  : "rgba(255,255,255,1)",
                animation: `${drift} ${26 + i * 9}s ease-in-out ${i * 2}s infinite alternate`,
                "@media (prefers-reduced-motion: reduce)": { animation: "none" },
              }}
            />
          ))
        : null}

      {/* Fog veil */}
      {scene.fog ? (
        <Box
          sx={{
            position: "absolute",
            inset: 0,
            backdropFilter: "blur(2px)",
            background: dark
              ? "linear-gradient(180deg, rgba(40,44,70,0.32), rgba(40,44,70,0.12))"
              : "linear-gradient(180deg, rgba(226,229,241,0.5), rgba(226,229,241,0.18))",
          }}
        />
      ) : null}

      {/* Rain / snow canvas */}
      <Box
        component="canvas"
        ref={canvasRef}
        sx={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
      />

      {/* Thunderstorm lightning flash */}
      {scene.lightning ? (
        <Box
          sx={{
            position: "absolute",
            inset: 0,
            background: dark ? "rgba(200,205,255,1)" : "rgba(255,255,255,1)",
            mixBlendMode: "screen",
            animation: `${flash} 9s ease-out infinite`,
            "@media (prefers-reduced-motion: reduce)": { animation: "none", opacity: 0 },
          }}
        />
      ) : null}
    </Box>
  );
}
