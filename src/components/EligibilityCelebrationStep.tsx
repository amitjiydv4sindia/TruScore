import { useEffect, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { playCelebrationSound } from '../lib/celebrationSound';
import type { DraftSessionState } from '../types/application';

interface EligibilityCelebrationStepProps {
  draft: DraftSessionState;
  onProceedToFee: () => void;
}

interface FireworkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  alpha: number;
  color: string;
  size: number;
}

const FIREWORK_COLORS = [
  '#0F766E',
  '#10B981',
  '#F59E0B',
  '#EF4444',
  '#3B82F6',
  '#EC4899',
];

export function EligibilityCelebrationStep({
  draft,
  onProceedToFee,
}: EligibilityCelebrationStepProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [soundMuted, setSoundMuted] = useState(false);
  const [burstTrigger, setBurstTrigger] = useState(0);

  useEffect(() => {
    if (!soundMuted) {
      playCelebrationSound();
    }
  }, [burstTrigger, soundMuted]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    let animationFrameId = 0;
    const particles: FireworkParticle[] = [];

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const spawnBurst = (cx: number, cy: number) => {
      const count = 44;
      const baseColor = FIREWORK_COLORS[Math.floor(Math.random() * FIREWORK_COLORS.length)];
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.2;
        const speed = 2.2 + Math.random() * 5.2;
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          alpha: 1,
          color: i % 3 === 0 ? '#F59E0B' : baseColor,
          size: 2 + Math.random() * 2.5,
        });
      }
    };

    // Launch celebratory patakha bursts
    const timers: number[] = [];
    const burstSchedule = [50, 320, 680, 1050, 1450, 1950];
    burstSchedule.forEach((delay) => {
      const t = window.setTimeout(() => {
        const x = canvas.width * (0.2 + Math.random() * 0.6);
        const y = canvas.height * (0.16 + Math.random() * 0.36);
        spawnBurst(x, y);
      }, delay);
      timers.push(t);
    });

    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.085; // gravity
        p.vx *= 0.985;
        p.alpha -= 0.015;

        if (p.alpha <= 0.02) {
          particles.splice(i, 1);
          continue;
        }

        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (particles.length > 0 || timers.length > 0) {
        animationFrameId = window.requestAnimationFrame(render);
      }
    };

    animationFrameId = window.requestAnimationFrame(render);

    return () => {
      window.removeEventListener('resize', resize);
      window.cancelAnimationFrame(animationFrameId);
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [burstTrigger]);

  return (
    <div className="relative mx-auto max-w-2xl py-4">
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-50 h-full w-full"
      />

      <section className="relative z-10 rounded-xl border border-emerald-200 bg-white p-8 md:p-10 text-center">
        <div className="mx-auto flex items-center justify-center gap-3">
          <img
            src="/assets/aistudio/truscore_b9fe4fa0.jpeg"
            alt="TruScore Finance Logo"
            referrerPolicy="no-referrer"
            className="h-16 w-16 rounded-xl object-contain border border-slate-200 bg-white"
          />
        </div>

        <div className="mt-5 inline-flex items-center gap-2 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="h-4 w-4" />
          <span>All Documents &amp; KYC Details Submitted Successfully</span>
        </div>

        <h2 className="mt-2 font-display text-3xl md:text-4xl font-bold tracking-tight text-slate-900 text-balance">
          Congratulations, {draft.fullName}!
        </h2>

        <p className="mt-3 text-base text-slate-600">
          Your TruScore Finance eligibility check is complete.
        </p>

        <div className="mx-auto mt-6 max-w-md rounded-xl border border-teal-200 bg-teal-50/70 px-6 py-6">
          <p className="text-xs font-semibold text-teal-800">
            Pre-Approved Credit Eligibility
          </p>
          <p className="mt-2 font-display text-3xl md:text-4xl font-bold text-teal-900 tabular-nums">
            Eligible for ₹20,000 only
          </p>
          <p className="mt-2 text-xs text-teal-800">
            Draft Reference: <span className="font-mono font-semibold">{draft.draftRef}</span> · Masked Aadhaar:{' '}
            <span className="font-mono font-semibold">{draft.maskedAadhaar}</span>
          </p>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => setBurstTrigger((prev) => prev + 1)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-600" />
            Replay Fireworks
          </button>

          <button
            type="button"
            onClick={() => setSoundMuted((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {soundMuted ? (
              <>
                <VolumeX className="h-3.5 w-3.5 text-slate-500" />
                Sound Muted
              </>
            ) : (
              <>
                <Volume2 className="h-3.5 w-3.5 text-teal-700" />
                Sound On
              </>
            )}
          </button>
        </div>

        <div className="mt-8 border-t border-slate-100 pt-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 text-left">
          <p className="text-sm text-slate-600">
            Proceed to the next step to complete your ₹59 one-time platform fee and finalize your application.
          </p>
          <button
            type="button"
            onClick={onProceedToFee}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-teal-700 px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-teal-800 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
          >
            <span>Proceed to ₹59 Platform Fee</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </section>
    </div>
  );
}
