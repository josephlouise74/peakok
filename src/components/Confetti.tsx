"use client";

import { useEffect, useRef } from "react";

const CONFETTI_COLORS = ["#f97316", "#ffd500", "#15803d", "#171717", "#fb923c"];
const PARTICLE_COUNT = 160;
const DURATION_MS = 3200;
const FADE_MS = 700;

type ConfettiShape = "rect" | "circle";

interface ConfettiParticle {
  color: string;
  height: number;
  rotation: number;
  rotationSpeed: number;
  shape: ConfettiShape;
  swayOffset: number;
  swaySpeed: number;
  width: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function createParticle(width: number): ConfettiParticle {
  const side = Math.random() < 0.5 ? -1 : 1;
  return {
    color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
    height: randomBetween(6, 12),
    rotation: randomBetween(0, Math.PI * 2),
    rotationSpeed: randomBetween(-0.15, 0.15),
    shape: Math.random() < 0.75 ? "rect" : "circle",
    swayOffset: randomBetween(0, Math.PI * 2),
    swaySpeed: randomBetween(0.04, 0.1),
    width: randomBetween(5, 9),
    x: width / 2 + randomBetween(-width * 0.1, width * 0.1),
    y: -20,
    vx: side * randomBetween(1, 4),
    vy: randomBetween(2, 5.5),
  };
}

export function Confetti() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const particles: ConfettiParticle[] = Array.from({ length: PARTICLE_COUNT }, () =>
      createParticle(window.innerWidth),
    );
    const startedAt = performance.now();
    let frameId = 0;

    const draw = (now: number) => {
      const elapsed = now - startedAt;
      context.clearRect(0, 0, window.innerWidth, window.innerHeight);

      // fade the whole burst out over the last stretch so it melts away
      const fade = Math.min(1, (DURATION_MS - elapsed) / FADE_MS);
      context.globalAlpha = Math.max(0, fade);

      for (const particle of particles) {
        particle.vy = Math.min(particle.vy + 0.08, 5.5);
        particle.x += particle.vx + Math.sin(now * particle.swaySpeed + particle.swayOffset) * 0.8;
        particle.y += particle.vy;
        particle.rotation += particle.rotationSpeed;

        context.save();
        context.translate(particle.x, particle.y);
        context.rotate(particle.rotation);
        context.fillStyle = particle.color;
        if (particle.shape === "circle") {
          context.beginPath();
          context.arc(0, 0, particle.width / 2, 0, Math.PI * 2);
          context.fill();
        } else {
          context.fillRect(-particle.width / 2, -particle.height / 2, particle.width, particle.height);
        }
        context.restore();
      }

      if (elapsed < DURATION_MS) {
        frameId = requestAnimationFrame(draw);
      } else {
        context.clearRect(0, 0, window.innerWidth, window.innerHeight);
      }
    };
    frameId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="confetti-canvas" aria-hidden="true" />;
}
