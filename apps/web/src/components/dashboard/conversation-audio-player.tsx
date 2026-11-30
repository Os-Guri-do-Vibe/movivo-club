'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';

import { cn } from '@/lib/utils';

/** Barras da onda — o bastante para ler como áudio sem virar ruído num balão estreito. */
const BARS = 36;
/** Velocidades como no WhatsApp; o rótulo usa vírgula decimal. */
const RATES = [1, 1.5, 2] as const;
/** Avisa os outros players quando um começa: só um áudio toca por vez, como no WhatsApp. */
const PLAY_EVENT = 'movivo:conversation-audio-play';

export function audioClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

const rateLabel = (rate: number) => `${String(rate).replace('.', ',')}×`;

/**
 * Onda estável por mensagem. O WhatsApp não manda a forma real da onda pela API, então ela é
 * decorativa: derivada do id (sempre igual para o mesmo áudio), suavizada e com começo e fim
 * mais baixos, como uma fala. O que informa é o tempo ao lado, não a altura das barras.
 */
function waveform(seed: string): number[] {
  let state = 2166136261;
  for (const char of seed) state = Math.imul(state ^ char.charCodeAt(0), 16777619) >>> 0;
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const raw = Array.from({ length: BARS }, () => random());
  return raw.map((_, index) => {
    const neighbours = [raw[index - 1], raw[index], raw[index + 1]].filter(
      (value): value is number => value !== undefined,
    );
    const smooth = neighbours.reduce((sum, value) => sum + value, 0) / neighbours.length;
    const envelope = Math.sin(((index + 0.5) / BARS) * Math.PI) * 0.45 + 0.55;
    return Math.round((0.18 + smooth * 0.82 * envelope) * 100);
  });
}

/**
 * Nota de voz do WhatsApp no balão do painel: play/pausa, onda que se enche com o progresso
 * (arrastável), tempo e velocidade. O `<audio>` fica escondido com `preload="none"`: cada
 * abertura do arquivo é um acesso auditado a dado de saúde e só acontece no play.
 */
export function ConversationAudioPlayer({
  id,
  src,
  seconds,
  label,
  outbound,
  onError,
}: {
  /** Id da mensagem: semente da onda e identidade do player. */
  id: string;
  src: string;
  /** Duração informada pelo WhatsApp (o arquivo ainda não foi baixado). */
  seconds: number | null;
  /** Quem enviou, para o nome acessível ("Áudio de Ana Souza"). */
  label: string;
  outbound: boolean;
  onError: () => void;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const frame = useRef<number | null>(null);
  /** Posição escolhida antes de o arquivo carregar (0–1): aplicada quando os metadados chegam. */
  const pendingSeek = useRef<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [current, setCurrent] = useState(0);
  const [loadedDuration, setLoadedDuration] = useState<number | null>(null);
  const [rate, setRate] = useState<(typeof RATES)[number]>(1);
  const bars = useMemo(() => waveform(id), [id]);
  const duration = loadedDuration ?? (seconds && seconds > 0 ? seconds : null);

  /** Progresso visual numa variável CSS — sem re-render a cada quadro. */
  const paint = useCallback((fraction: number) => {
    rootRef.current?.style.setProperty('--progress', String(Math.min(Math.max(fraction, 0), 1)));
  }, []);

  const stopLoop = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
  }, []);

  const startLoop = useCallback(() => {
    stopLoop();
    const tick = () => {
      const audio = audioRef.current;
      if (!audio) return;
      const total = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : null;
      if (total) paint(audio.currentTime / total);
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }, [paint, stopLoop]);

  useEffect(() => stopLoop, [stopLoop]);

  // Outro áudio começou: este pausa.
  useEffect(() => {
    const onOtherPlay = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== id) audioRef.current?.pause();
    };
    window.addEventListener(PLAY_EVENT, onOtherPlay);
    return () => window.removeEventListener(PLAY_EVENT, onOtherPlay);
  }, [id]);

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.paused) {
      audio.pause();
      return;
    }
    window.dispatchEvent(new CustomEvent(PLAY_EVENT, { detail: id }));
    audio.playbackRate = rate;
    if (audio.readyState < 3) setLoading(true);
    void audio.play()?.catch(() => setLoading(false));
  };

  const seek = (fraction: number) => {
    const audio = audioRef.current;
    paint(fraction);
    const total =
      audio && Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : null;
    if (audio && total) {
      audio.currentTime = fraction * total;
      setCurrent(audio.currentTime);
    } else {
      // Ainda sem arquivo: guarda a posição e mostra o tempo pela duração informada.
      pendingSeek.current = fraction;
      if (duration) setCurrent(fraction * duration);
    }
  };

  const cycleRate = () => {
    const next = RATES[(RATES.indexOf(rate) + 1) % RATES.length] ?? 1;
    setRate(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  };

  const started = playing || current > 0;
  const shown = started ? current : (duration ?? 0);
  const accessibleName = `Áudio de ${label}${duration ? `, ${audioClock(duration)}` : ''}`;
  const sliderMax = duration ?? 0;

  return (
    <div
      ref={rootRef}
      role="group"
      aria-label={accessibleName}
      className="flex w-[17rem] max-w-full items-center gap-3 py-0.5"
      style={{ '--progress': '0' } as CSSProperties}
    >
      <audio
        ref={audioRef}
        preload="none"
        src={src}
        className="hidden"
        onError={() => {
          stopLoop();
          setLoading(false);
          setPlaying(false);
          onError();
        }}
        onLoadedMetadata={(event) => {
          const audio = event.currentTarget;
          if (Number.isFinite(audio.duration) && audio.duration > 0) {
            setLoadedDuration(audio.duration);
            if (pendingSeek.current !== null) {
              audio.currentTime = pendingSeek.current * audio.duration;
              pendingSeek.current = null;
            }
          }
        }}
        onWaiting={() => setLoading(true)}
        onPlaying={() => {
          setLoading(false);
          setPlaying(true);
          startLoop();
        }}
        onPause={() => {
          setPlaying(false);
          setLoading(false);
          stopLoop();
        }}
        onTimeUpdate={(event) => setCurrent(event.currentTarget.currentTime)}
        onEnded={(event) => {
          stopLoop();
          setPlaying(false);
          setCurrent(0);
          event.currentTarget.currentTime = 0;
          paint(0);
        }}
      />

      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? 'Pausar áudio' : 'Reproduzir áudio'}
        aria-pressed={playing}
        className={cn(
          'relative grid size-10 shrink-0 place-items-center rounded-full',
          'bg-verde-pulso text-[color:var(--petroleo-vivo)] shadow-sm',
          'transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97]',
          'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none',
          'motion-reduce:transition-none',
        )}
      >
        <PlayGlyph visible={!playing && !loading} />
        <PauseGlyph visible={playing && !loading} />
        <span
          aria-hidden="true"
          className={cn(
            'absolute size-5 rounded-full border-2 border-current border-r-transparent',
            'transition-opacity duration-150 motion-safe:animate-spin',
            loading ? 'opacity-100' : 'opacity-0',
          )}
        />
      </button>

      <div className="min-w-0 flex-1">
        <div className="relative h-8">
          <Bars bars={bars} className="bg-foreground/20" />
          <Bars
            bars={bars}
            className={outbound ? 'bg-foreground/75' : 'bg-foreground/70'}
            style={{ clipPath: 'inset(0 calc((1 - var(--progress)) * 100%) 0 0)' }}
          />
          {/* Ponto do progresso, como no WhatsApp. */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-verde-pulso shadow-[0_0_0_2px_var(--card)]"
            style={{ left: 'calc(var(--progress) * 100%)' }}
          />
          <input
            type="range"
            min={0}
            max={sliderMax || 1}
            step={0.1}
            value={sliderMax ? Math.min(current, sliderMax) : 0}
            disabled={!sliderMax}
            aria-label="Posição no áudio"
            aria-valuetext={`${audioClock(current)} de ${duration ? audioClock(duration) : '—'}`}
            onChange={(event) => {
              if (sliderMax) seek(Number(event.currentTarget.value) / sliderMax);
            }}
            className="absolute inset-0 h-full w-full cursor-pointer appearance-none opacity-0 disabled:cursor-default"
          />
        </div>
        <div className="mt-0.5 flex items-center justify-between text-[0.6875rem] text-muted-foreground tabular-nums">
          <span aria-live="off">{duration || started ? audioClock(shown) : '—:—'}</span>
          <button
            type="button"
            onClick={cycleRate}
            aria-label={`Velocidade ${rateLabel(rate)}`}
            className={cn(
              'rounded-full px-2 py-0.5 font-semibold transition-[transform,background-color] duration-150',
              'ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] motion-reduce:transition-none',
              'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              rate === 1 ? 'bg-foreground/10 text-foreground/70' : 'bg-foreground text-background',
            )}
          >
            {rateLabel(rate)}
          </button>
        </div>
      </div>
    </div>
  );
}

function Bars({
  bars,
  className,
  style,
}: {
  bars: readonly number[];
  className: string;
  style?: CSSProperties;
}) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 flex items-center justify-between"
      style={style}
    >
      {bars.map((height, index) => (
        <span
          key={index}
          className={cn('w-[3px] rounded-full', className)}
          style={{ height: `${height}%` }}
        />
      ))}
    </div>
  );
}

const glyphClass = (visible: boolean) =>
  cn(
    'absolute size-[18px] fill-current transition-[opacity,transform,filter] duration-150',
    'ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none',
    visible ? 'scale-100 opacity-100 blur-0' : 'scale-50 opacity-0 blur-[2px]',
  );

function PlayGlyph({ visible }: { visible: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={cn(glyphClass(visible), 'translate-x-px')}
    >
      <path d="M8 5.6v12.8a1 1 0 0 0 1.52.85l10.2-6.4a1 1 0 0 0 0-1.7L9.52 4.75A1 1 0 0 0 8 5.6Z" />
    </svg>
  );
}

function PauseGlyph({ visible }: { visible: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={glyphClass(visible)}>
      <rect x="6.5" y="5" width="4" height="14" rx="1.2" />
      <rect x="13.5" y="5" width="4" height="14" rx="1.2" />
    </svg>
  );
}
