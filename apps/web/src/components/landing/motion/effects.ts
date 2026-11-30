/**
 * Efeitos por seção (quase todos ligados ao scroll). Cada efeito recebe o GSAP já carregado, a raiz da seção e
 * as condições de mídia; tudo o que cria é revertido pelo `gsap.matchMedia()` do hook.
 *
 * Regras comuns (NADA SE MOVE SEM MOTIVO):
 *  - movimento reduzido → nenhum scrub, nenhum pin: o HTML já está no estado final;
 *  - nada de scroll hijacking: só `scrub` sobre o scroll nativo, sem pin prolongado;
 *  - mobile recebe versões mais curtas e sem sticky longo.
 */
import type { MotionSetup } from './use-gsap';

type EffectApi = Parameters<MotionSetup>[0];
type Effect = (api: EffectApi) => void | (() => void);

/**
 * Assinatura da página (O problema → A MOVIVO): as três partes, desalinhadas como
 * chegam hoje (treino de um lado, dieta de outro, acompanhamento nenhum), se alinham numa
 * coluna só enquanto o bloco atravessa a tela. Só transform/opacity, scrub sobre o scroll
 * nativo, sem pin. Sem movimento (ou no HTML puro) as linhas já estão alinhadas.
 */
function converge({ gsap, root, conditions }: EffectApi) {
  if (!conditions.motion) return;
  const stage = root.querySelector<HTMLElement>('[data-converge]');
  const words = gsap.utils.toArray<HTMLElement>('[data-converge-word]', root);
  const result = root.querySelector<HTMLElement>('[data-converge-result]');
  if (!stage || !words.length) return;

  // Deslocamento de cada linha em % da própria largura (alternando os lados).
  const spread = conditions.desktop ? [-34, 30, -18] : [-14, 12, -8];
  const timeline = gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: {
      trigger: stage,
      start: 'top 85%',
      end: conditions.desktop ? 'center 45%' : 'center 55%',
      scrub: 0.5,
    },
  });
  words.forEach((word, index) => {
    timeline.fromTo(
      word,
      { xPercent: spread[index % spread.length] ?? 0, opacity: 0.28 },
      { xPercent: 0, opacity: 1 },
      0,
    );
  });
  if (result) {
    timeline.fromTo(result, { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.35 }, 0.65);
  }
}

/**
 * Modalidades: os quatro painéis entram alinhados e, enquanto a faixa sobe na tela,
 * Corrida e Treino híbrido se elevam juntos até o desnível final (alternado com
 * Musculação e HYROX). Sem o efeito (mobile,
 * movimento reduzido, sem JS), o desnível vem pronto do CSS (`translate`). Scrub, sem pin.
 */
function lift({ gsap, root, conditions }: EffectApi) {
  if (!conditions.motion || !conditions.desktop) return;
  const panels = gsap.utils.toArray<HTMLElement>('[data-lift]', root);
  const rail = root.firstElementChild;
  if (!panels.length || !rail) return;
  // Deslocamento final real (o `translate` do CSS já em px), ex.: "0px -57.6px".
  const lifted = getComputedStyle(panels[0] as HTMLElement).translate.split(' ')[1] ?? '';
  const offset = Math.abs(parseFloat(lifted)) || 56;
  // O GSAP incorpora o `translate` do CSS ao próprio transform: o caminho é explícito, do
  // alinhado (0) ao desnível final (-offset).
  gsap.fromTo(
    panels,
    { translate: 'none', y: 0 },
    {
      y: -offset,
      ease: 'none',
      scrollTrigger: { trigger: rail, start: 'top 90%', end: 'top 35%', scrub: 0.6 },
    },
  );
}

/**
 * How it works: o ato em leitura define o visual ativo. Roda também com movimento
 * reduzido (é estado, não animação — a troca vira instantânea pelo CSS).
 */
function howItWorks({ ScrollTrigger, root, conditions }: EffectApi) {
  const layout = root.querySelector<HTMLElement>('[data-how-layout]');
  const acts = Array.from(root.querySelectorAll<HTMLElement>('[data-act]'));
  const visuals = Array.from(root.querySelectorAll<HTMLElement>('[data-visual]'));
  if (!layout || !acts.length) return;
  const toggle = (elements: HTMLElement[], active: number) =>
    elements.forEach((element, index) => {
      if (index === active) element.setAttribute('data-active', '');
      else element.removeAttribute('data-active');
    });

  acts.forEach((act, index) => {
    ScrollTrigger.create({
      trigger: act,
      start: conditions.desktop ? 'top 55%' : 'top 75%',
      end: conditions.desktop ? 'bottom 55%' : 'bottom 25%',
      onToggle: (self) => {
        if (!self.isActive) return;
        layout.dataset.activeAct = String(index);
        toggle(acts, index);
        toggle(visuals, index);
      },
    });
  });

  return () => {
    layout.dataset.activeAct = '0';
    toggle(acts, -1);
    toggle(visuals, -1);
  };
}

/**
 * Ritmo do acompanhamento: a linha Pulse avança com o scroll (horizontal no desktop,
 * vertical no mobile) e cada etapa acende quando a linha a alcança. Sem pin.
 */
function adaptive({ gsap, root, conditions }: EffectApi) {
  if (!conditions.motion) return;
  const track = root.querySelector<HTMLElement>('[data-track-fill]')?.parentElement;
  const fill = root.querySelector('[data-track-fill]');
  const head = root.querySelector('[data-track-head]');
  const steps = gsap.utils.toArray<HTMLElement>('[data-step]', root);
  if (!track || !fill || !head || !steps.length) return;

  const horizontal = conditions.desktop;
  let thresholds: number[] = [];
  const measure = () => {
    const box = track.getBoundingClientRect();
    thresholds = steps.map((step) => {
      const node = step.firstElementChild?.getBoundingClientRect() ?? step.getBoundingClientRect();
      const offset = horizontal ? node.left - box.left : node.top - box.top;
      return Math.max(0, offset / Math.max(1, horizontal ? box.width : box.height));
    });
  };
  const update = (progress: number) =>
    steps.forEach((step, index) => {
      if (progress >= (thresholds[index] ?? 1) - 0.005) step.setAttribute('data-reached', '');
      else step.removeAttribute('data-reached');
    });

  root.setAttribute('data-motion-live', '');
  const timeline = gsap.timeline({
    scrollTrigger: {
      trigger: root,
      start: horizontal ? 'top 72%' : 'top 70%',
      end: horizontal ? 'bottom 40%' : 'bottom 55%',
      scrub: 0.6,
      onRefresh: measure,
      onUpdate: (self) => update(self.progress),
    },
  });
  timeline
    .fromTo(fill, horizontal ? { scaleX: 0 } : { scaleY: 0 }, {
      ...(horizontal ? { scaleX: 1 } : { scaleY: 1 }),
      ease: 'none',
    })
    .fromTo(
      head,
      horizontal ? { left: '0%' } : { top: '0%' },
      { ...(horizontal ? { left: '100%' } : { top: '100%' }), ease: 'none' },
      0,
    );
  measure();
  update(timeline.scrollTrigger?.progress ?? 0);

  return () => {
    root.removeAttribute('data-motion-live');
    steps.forEach((step) => step.removeAttribute('data-reached'));
  };
}

/**
 * Rodapé: a assinatura "movivo" em vidro surge quando entra na tela. A transição
 * (opacidade + escala) é do CSS, na curva orgânica; o efeito só marca o momento.
 */
function footer({ ScrollTrigger, root, conditions }: EffectApi) {
  if (!conditions.motion) return;
  const word = root.querySelector<HTMLElement>('[data-footer-glass]');
  if (!word) return;

  root.setAttribute('data-motion-live', '');
  ScrollTrigger.create({
    trigger: word,
    start: 'top 95%',
    once: true,
    onEnter: () => word.setAttribute('data-in', ''),
  });

  return () => {
    root.removeAttribute('data-motion-live');
    word.removeAttribute('data-in');
  };
}

export const SECTION_EFFECTS = {
  lift,
  converge,
  howItWorks,
  adaptive,
  footer,
} satisfies Record<string, Effect>;

export type SectionEffect = keyof typeof SECTION_EFFECTS;
