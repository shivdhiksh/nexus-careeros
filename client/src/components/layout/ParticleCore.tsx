import { useEffect, useRef } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';

interface ParticleCoreProps {
  readinessScore: number;
  isProcessing?: boolean;
  size?: number;
}

interface Particle {
  angle: number;
  radiusRatio: number;
  speed: number;
  size: number;
  crimson: boolean;
}

function drawOrbitalParticles(
  ctx: CanvasRenderingContext2D,
  particles: Particle[],
  centerX: number,
  centerY: number,
  maxRadius: number,
  isProcessing: boolean,
  reducedMotion: boolean,
) {
  const speedScale = isProcessing ? 2.3 : 1;
  for (const p of particles) {
    if (!reducedMotion) {
      p.angle += p.speed * speedScale;
    }
    const r = maxRadius * p.radiusRatio;
    const x = centerX + Math.cos(p.angle) * r;
    const y = centerY + Math.sin(p.angle) * r;

    ctx.fillStyle = p.crimson ? 'rgba(224, 79, 103, 0.88)' : 'rgba(237, 240, 245, 0.72)';
    ctx.beginPath();
    ctx.arc(x, y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function ParticleCore({
  readinessScore,
  isProcessing = false,
  size = 168,
}: ParticleCoreProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = size / 2;
    const cy = size / 2;
    const maxRadius = size * 0.42;

    const particles: Particle[] = Array.from({ length: 42 }, (_, idx) => ({
      angle: (idx / 42) * Math.PI * 2,
      radiusRatio: 0.44 + ((idx * 17) % 100) / 180,
      speed: (idx % 2 === 0 ? 1 : -1) * (0.0025 + (idx % 7) * 0.0007),
      size: idx % 5 === 0 ? 2.2 : 1.3,
      crimson: idx % 4 === 0,
    }));

    let frameId = 0;
    let pulsePhase = 0;

    const drawFrame = () => {
      ctx.clearRect(0, 0, size, size);
      ctx.strokeStyle = 'rgba(166, 176, 192, 0.14)';
      ctx.lineWidth = 1;
      [0.45, 0.72, 0.96].forEach((ratio) => {
        ctx.beginPath();
        ctx.arc(cx, cy, maxRadius * ratio, 0, Math.PI * 2);
        ctx.stroke();
      });

      const progressAngle = (Math.max(4, readinessScore) / 100) * Math.PI * 2;
      ctx.strokeStyle = isProcessing ? '#E04F67' : '#B81D3A';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(cx, cy, maxRadius * 0.96, -Math.PI / 2, -Math.PI / 2 + progressAngle);
      ctx.stroke();

      const pulseAmp = isProcessing ? 0.09 : 0.035;
      const pulse = reducedMotion ? 1 : 1 + Math.sin(pulsePhase) * pulseAmp;
      const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, maxRadius * 0.42 * pulse);
      grad.addColorStop(0, 'rgba(224, 79, 103, 0.42)');
      grad.addColorStop(0.55, 'rgba(158, 27, 50, 0.14)');
      grad.addColorStop(1, 'rgba(9, 10, 13, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, maxRadius * 0.45, 0, Math.PI * 2);
      ctx.fill();

      drawOrbitalParticles(ctx, particles, cx, cy, maxRadius, isProcessing, reducedMotion);

      if (isProcessing && !reducedMotion && !document.hidden) {
        pulsePhase += 0.08;
        frameId = window.requestAnimationFrame(drawFrame);
      }
    };

    const handleVisibility = () => {
      if (reducedMotion || !isProcessing) return;
      if (document.hidden && frameId) {
        window.cancelAnimationFrame(frameId);
        frameId = 0;
      } else if (!document.hidden && !frameId) {
        frameId = window.requestAnimationFrame(drawFrame);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    drawFrame();

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      if (frameId) window.cancelAnimationFrame(frameId);
    };
  }, [isProcessing, readinessScore, reducedMotion, size]);

  return (
    <div
      className="relative flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <canvas
        ref={canvasRef}
        style={{ width: size, height: size }}
        className="block rounded-full"
      />
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
        <span className="font-mono-tech text-2xl font-semibold text-[#EDF0F5]">
          {readinessScore}%
        </span>
        <span className="font-mono-tech text-[10px] tracking-widest uppercase text-[#A6B0C0]">
          {isProcessing ? 'SYNCING' : 'ESTIMATE'}
        </span>
      </div>
    </div>
  );
}
