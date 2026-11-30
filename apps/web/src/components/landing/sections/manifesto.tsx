import { cn } from '@/lib/utils';
import { SECTION_IDS } from '@/lib/landing/site';

import landing from '../landing.module.css';
import { SectionMotion } from '../motion/section-motion';
import { RevealLines } from '../ui/reveal-lines';
import { SectionIndex } from '../ui/section-index';

import styles from './manifesto.module.css';

/* Situações reconhecíveis, sem culpa: o problema é a falta de estrutura, não a pessoa. */
const SITUATIONS = [
  'Começa motivado e, em poucas semanas, a rotina vence o treino.',
  'Treina com esforço, mas não sabe se está fazendo o certo para o seu objetivo.',
  'O treino vem de um lugar, a dieta de outro, e um não conversa com o outro.',
  'Segue um plano feito para a semana perfeita, que quase nunca acontece.',
  'Organiza, ajusta e cobra tudo sozinho, e torce para dar certo.',
] as const;

const PILLARS = [
  {
    title: 'Treino individualizado',
    text: 'Plano da sua modalidade, para o seu nível, os seus dias e o equipamento que você tem. O treino do dia chega em um check-in diário diretamente no seu WhatsApp.',
  },
  {
    title: 'Nutrição integrada',
    text: 'Plano alimentar calculado para o seu objetivo e para o seu treino, com a comida da sua rotina e refeições livres previstas.',
  },
  {
    title: 'Acompanhamento contínuo',
    text: 'Check-ins, leitura da sua semana e ajustes no treino e na alimentação quando a realidade pede. Dúvidas a qualquer hora.',
  },
] as const;

/* As três partes que hoje chegam separadas e que a MOVIVO alinha numa estratégia só. */
const PARTS = ['Treino.', 'Nutrição.', 'Acompanhamento.'] as const;

/**
 * Ato 01 — o problema e a resposta, numa seção só. Primeiro a identificação (sem culpa);
 * depois o momento de assinatura da página: treino, nutrição e acompanhamento chegam
 * desalinhados e se alinham numa coluna só com o scroll ("uma estratégia só").
 */
export function Manifesto() {
  return (
    <section
      id={SECTION_IDS.problem}
      className={cn(landing.section, landing.themeLight, styles.manifesto)}
      aria-labelledby="problem-title"
      data-section-view="problem"
    >
      <div className={landing.container}>
        <div className={styles.problem}>
          <header className={styles.header}>
            <SectionIndex label="O problema" />
            <RevealLines
              id="problem-title"
              className={cn(landing.h2, styles.title)}
              lines={['Você não precisa de', 'mais uma ficha de treino.']}
            />
            <p className={cn(landing.lead, landing.secondaryText)}>
              Precisa de uma estratégia que acompanhe a sua vida, inclusive nas semanas que não saem
              como planejado.
            </p>
          </header>

          <ol className={styles.list}>
            {SITUATIONS.map((situation, index) => (
              <li key={situation} className={styles.item}>
                <span className={styles.index} aria-hidden="true">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <p>{situation}</p>
              </li>
            ))}
          </ol>
        </div>

        <p className={styles.turn}>
          Não é falta de <s className={styles.strike}>força de vontade</s>.{' '}
          <strong>É falta de estrutura</strong> e de alguém acompanhando o processo com você.
        </p>
      </div>

      <div
        id={SECTION_IDS.solution}
        className={styles.solution}
        aria-labelledby="solution-title"
        data-anchor=""
        data-section-view="solution"
      >
        <SectionMotion effect="converge" className={landing.container}>
          <p className={styles.kicker}>A MOVIVO</p>
          <h2 id="solution-title" className={styles.converge} data-converge="">
            {PARTS.map((part) => (
              <span key={part} className={styles.part} data-converge-word="">
                {part}{' '}
              </span>
            ))}
            <span className={styles.result} data-converge-result="">
              Uma estratégia só.
            </span>
          </h2>

          <div className={styles.answer}>
            <p className={cn(landing.lead, styles.answerLead)}>
              Em vez de juntar profissionais, aplicativos e planilhas, você tem tudo integrado num
              só lugar. Cada parte considera as outras, e tudo parte de você: objetivo, rotina,
              preferências e evolução.
            </p>
            <ol className={styles.pillars}>
              {PILLARS.map((pillar) => (
                <li key={pillar.title} className={styles.pillar}>
                  <h3 className={styles.pillarTitle}>
                    {/* Duas linhas iguais nas três colunas: uma palavra por linha no desktop. */}
                    {pillar.title.split(' ').map((word, index) => (
                      <span key={word} className={styles.pillarTitleLine}>
                        {index > 0 ? ' ' : null}
                        {word}
                      </span>
                    ))}
                  </h3>
                  <p>{pillar.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </SectionMotion>
      </div>
    </section>
  );
}
