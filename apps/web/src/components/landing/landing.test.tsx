/**
 * Landing inteira em jsdom: estrutura semântica e guardrails de linguagem.
 *
 * WebGL, GSAP e observers ficam inertes no jsdom — é exatamente o cenário "sem JS de
 * motion": todo o conteúdo precisa estar presente e legível mesmo assim.
 */
import { render, screen, within } from '@testing-library/react';
import { afterAll, describe, expect, it, vi } from 'vitest';

vi.mock('./fonts', () => ({ landingFontVariables: '' }));

import { buildFaq } from '@/lib/landing/faq';
import { anamnesisHref } from '@/lib/landing/pricing';

import { Landing } from './landing';
import { loadGsap } from './motion/gsap';

/*
 * O runtime e as seções pedem o GSAP por `import()` dinâmico e não esperam a resposta.
 * Sem aguardar aqui, num runner lento o import termina depois de o ambiente do arquivo
 * ser desmontado e o Vitest acusa `EnvironmentTeardownError` (o CI falha com os testes
 * verdes). É a mesma promessa que os componentes já iniciaram.
 */
afterAll(() => loadGsap());

describe('Landing', () => {
  it('tem um único H1 e as seções na ordem narrativa', () => {
    const { container } = render(<Landing />);
    const h1 = screen.getAllByRole('heading', { level: 1 });
    expect(h1).toHaveLength(1);
    expect(h1[0]).toHaveTextContent(
      /Treino e dieta que cabem na sua rotina\. Acompanhados todo dia no WhatsApp\./,
    );

    const ids = [...container.querySelectorAll('main > section')].map((section) => section.id);
    expect(ids).toEqual([
      'topo',
      'o-problema',
      'como-funciona',
      'modalidades',
      'nutricao',
      'acompanhamento',
      'quem-esta-por-tras',
      'planos',
      'perguntas-frequentes',
      'comecar',
    ]);
    // Blocos fundidos continuam com âncora e `section_view` próprios.
    for (const [id, view] of [
      ['a-solucao', 'solution'],
      ['whatsapp', 'whatsapp'],
      ['para-quem', 'audience'],
    ]) {
      expect(container.querySelector(`#${id}`)).toHaveAttribute('data-section-view', view);
    }
  });

  it('o iPhone do Hero mostra uma conversa com os textos reais do produto, como texto', () => {
    render(<Landing />);
    const hero = screen.getByRole('region', { name: /Treino e dieta que cabem na sua rotina/ });
    const thread = within(hero).getByRole('list', { name: /Conversa ilustrativa com a MOVIVO/ });
    const text = thread.textContent ?? '';
    // Mesmo formato das mensagens que a API envia (ver `sections/chat-scripts.ts`).
    expect(text).toMatch(/seu protocolo de treino e dieta estão prontos\./); // protocolsReadyBubbles
    expect(text).toMatch(/protocolo-de-treino-ana-souza\.pdf/);
    expect(text).toMatch(
      /Você quer fazer essa troca só no treino de hoje, ou quer que eu atualize/,
    );
    expect(text).toMatch(/Protocolo de treino atualizado: substitui a versão anterior\./);
    expect(text).toMatch(/Registrei seu almoço:/); // foodLogMessage
    expect(text).toMatch(/Essa refeição teve:\s*Calorias: 454 kcal/);
    expect(within(hero).getByRole('img', { name: /Foto do almoço/ })).toBeInTheDocument();
    expect(hero).toHaveTextContent('Conversa ilustrativa');
  });

  it('respaldo CREF visível e nenhuma credencial inventada', () => {
    const { container } = render(<Landing />);
    const text = container.textContent ?? '';
    expect(text).toMatch(/Regulamentado CREF sob o nº 206778-G\/SP/);
    expect(text).toMatch(/profissionais registrados/i);
    expect(text).not.toMatch(/\bm[ée]dico\b|nutricionista/i);
  });

  it('respeita os guardrails de linguagem e não inventa prova social', () => {
    const { container } = render(<Landing />);
    const text = container.textContent ?? '';
    expect(text).not.toMatch(/diagn[óo]stico|tratamento|\bcura\b|resultado garantido/i);
    expect(text).not.toMatch(/mais vendido|mais popular|depoimento|avalia[çc][õo]es/i);
    expect(text).not.toMatch(/first 100|founding/i);
  });

  it('a oferta responde o essencial: WhatsApp sem app, modalidades, nutrição e preço', () => {
    const { container } = render(<Landing />);
    const text = container.textContent ?? '';
    expect(text).toMatch(/Sem baixar outro aplicativo/);
    expect(text).toMatch(/Nutrição integrada/);
    expect(text).toMatch(/a partir de R\$\s67,90\/mês/);
    expect(text).toMatch(/Um plano\. Tudo incluso\./);
  });

  it('CTA principal leva direto à anamnese com o plano mensal e os planos também', () => {
    render(<Landing />);
    const hero = screen.getByRole('region', { name: /Treino e dieta que cabem na sua rotina/ });
    expect(hero.querySelector('[data-analytics-event="hero_start_trial"]')).toHaveAttribute(
      'href',
      anamnesisHref('MONTHLY'),
    );
    const planLinks = [...document.querySelectorAll('a[href^="/anamnese?plano="]')].map((link) =>
      link.getAttribute('href'),
    );
    // Hero vai com o mensal; a oferta começa no período recomendado pelo catálogo.
    expect(new Set(planLinks)).toEqual(
      new Set(['/anamnese?plano=MONTHLY', '/anamnese?plano=SEMIANNUAL']),
    );
    // Os demais CTAs também vão direto à anamnese (mensal, trocável no checkout).
    const whatsappCta = document.querySelector('[data-analytics-event="whatsapp_start_trial"]');
    expect(whatsappCta).toHaveAttribute('href', '/anamnese?plano=MONTHLY');
  });

  it('conteúdo essencial fora de canvas e imagens decorativas sem texto alternativo', () => {
    const { container } = render(<Landing />);
    expect(container.querySelectorAll('canvas')).toHaveLength(0);
    for (const modality of ['Musculação', 'Corrida', 'HYROX', 'Treino híbrido']) {
      expect(screen.getByRole('heading', { level: 3, name: modality })).toBeInTheDocument();
    }
    for (const image of container.querySelectorAll('img')) {
      expect(image.hasAttribute('alt')).toBe(true);
    }
  });

  it('FAQ: respostas no HTML, JSON-LD parseável e todo heading com nome', () => {
    const { container } = render(<Landing />);
    const faq = container.querySelector('#perguntas-frequentes');
    expect(faq?.querySelectorAll('details')).toHaveLength(buildFaq().length);
    // Conteúdo no DOM mesmo com as perguntas fechadas: é o que buscadores e IAs leem.
    expect(faq?.textContent).toMatch(
      /consultoria de treino e nutrição potencializada por IA que acontece no WhatsApp/,
    );

    const script = container.querySelector('script[type="application/ld+json"]');
    const data = JSON.parse(script?.textContent ?? '{}') as { '@graph': { '@type': string }[] };
    expect(data['@graph'].map((node) => node['@type'])).toContain('FAQPage');

    for (const heading of container.querySelectorAll('h1, h2, h3')) {
      expect(heading.textContent?.trim()).not.toBe('');
    }
  });
});
