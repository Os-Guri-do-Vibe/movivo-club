'use client';

import { useEffect, useLayoutEffect } from 'react';

import { captureFirstTouch } from '@/lib/first-touch';
import {
  LANDING_SECTIONS,
  sectionViewEvent,
  trackLandingEvent,
  type LandingSection,
} from '@/lib/landing/analytics';
import { selectPlan } from '@/lib/landing/plan-selection';

import { scrollToSection } from '../ui/scroll-to-section';
import { LANDING_ROOT_SELECTOR } from '../ui/use-landing-portal';

import { MOTION_QUERIES } from './gsap';

/** Reveals da página: títulos de cartaz (linha a linha) e fotografias (cortina). */
const REVEAL_SELECTOR = '[data-reveal-lines], [data-reveal-media]';

const SECTION_SET = new Set<string>(LANDING_SECTIONS);

function isLandingSection(value: string | undefined): value is LandingSection {
  return value !== undefined && SECTION_SET.has(value);
}

/** Clique simples (sem modificador): Ctrl/⌘/Shift/botão do meio seguem o navegador. */
function isPlainClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

/**
 * Comportamento global da landing, montado uma vez:
 *  - a landing sempre abre no hero (F5 e "voltar" da anamnese incluídos) e a URL fica
 *    sem `#seção`; âncoras internas rolam via script (`scrollToSection`);
 *  - o plano escolhido vale só para esta visita: ao sair (ex.: para a anamnese) ele é
 *    esquecido, e quem volta encontra os CTAs genéricos levando aos planos de novo;
 *  - primeiro toque (US-8.2): a query string chega aqui e some ao navegar para a anamnese;
 *  - `section_view_*`: uma vez por seção por visita, quando ~35% dela aparece;
 *  - reveals só onde contam (títulos de cartaz e fotografias), em CSS: o runtime marca o
 *    que está abaixo da dobra como pendente e um IntersectionObserver o revela uma vez.
 *    Blocos de texto comuns não animam: quem rola rápido nunca espera pelo conteúdo.
 */
export function LandingRuntime() {
  /*
   * Layout effect: ao voltar da anamnese, a landing precisa aparecer já no topo, sem
   * pintar um quadro na rolagem herdada. Com `manual`, o navegador não restaura a
   * rolagem desta entrada no F5/voltar. Um link externo com âncora (`/#planos`) ainda
   * leva à seção, e o hash sai da URL — o próximo F5 já abre no hero.
   *
   * `history.state` é repassado de propósito: na hidratação este efeito roda antes de o
   * App Router instalar o patch de `replaceState`, e um `null` apagaria o estado interno
   * do Next desta entrada — o "voltar" até ela voltaria a ser ignorado.
   */
  useLayoutEffect(() => {
    const { history } = window;
    const previous = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    const { hash, pathname, search } = window.location;
    const deepLink = hash ? document.getElementById(hash.slice(1)) : null;
    if (hash) history.replaceState(history.state, '', pathname + search);
    // Instantâneo: a rolagem suave nativa até o fragmento é interrompida na hidratação.
    if (deepLink) deepLink.scrollIntoView({ block: 'start', behavior: 'instant' });
    else window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    return () => {
      history.scrollRestoration = previous;
    };
  }, []);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      // `defaultPrevented`: o menu mobile trata a própria âncora depois de fechar.
      if (event.defaultPrevented || !isPlainClick(event)) return;
      const anchor = event.target instanceof Element ? event.target.closest('a') : null;
      const href = anchor?.getAttribute('href');
      if (!href?.startsWith('#') || href.length < 2) return;
      if (scrollToSection(href.slice(1))) event.preventDefault();
    }
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  useEffect(() => {
    captureFirstTouch();
  }, []);

  // A navegação para a anamnese é client-side: sem isto, a escolha sobrevive em memória e,
  // na volta, "Começar grátis" abriria o formulário direto em vez de levar aos planos.
  useEffect(() => () => selectPlan(null), []);

  useEffect(() => {
    if (typeof IntersectionObserver !== 'function') return;
    const seen = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const section = (entry.target as HTMLElement).dataset.sectionView;
          if (!entry.isIntersecting || !isLandingSection(section) || seen.has(section)) continue;
          seen.add(section);
          trackLandingEvent(sectionViewEvent(section));
          observer.unobserve(entry.target);
        }
      },
      { threshold: 0.35 },
    );
    document
      .querySelectorAll<HTMLElement>('[data-section-view]')
      .forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const root = document.querySelector<HTMLElement>(LANDING_ROOT_SELECTOR);
    if (!root || typeof IntersectionObserver !== 'function') return;
    if (!window.matchMedia(MOTION_QUERIES.motion).matches) return;

    // Só o que ainda está abaixo da dobra é preparado: nada que já está visível pisca.
    const pending = Array.from(root.querySelectorAll<HTMLElement>(REVEAL_SELECTOR)).filter(
      (element) => element.getBoundingClientRect().top > window.innerHeight * 0.92,
    );
    if (!pending.length) return;

    for (const element of pending) element.setAttribute('data-reveal-pending', '');
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.setAttribute('data-revealed', '');
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: '0px 0px -12% 0px' },
    );
    pending.forEach((element) => observer.observe(element));

    return () => {
      observer.disconnect();
      for (const element of pending) {
        element.removeAttribute('data-reveal-pending');
        element.removeAttribute('data-revealed');
      }
    };
  }, []);

  return null;
}
