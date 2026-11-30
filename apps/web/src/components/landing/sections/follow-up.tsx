import { cn } from '@/lib/utils';
import { LANDING_EVENTS } from '@/lib/landing/analytics';
import { TRIAL_DAYS } from '@/lib/landing/pricing';
import { SECTION_IDS } from '@/lib/landing/site';

import landing from '../landing.module.css';
import { SectionMotion } from '../motion/section-motion';
import { TrialCta } from '../ui/pulse-button';
import { SectionIndex } from '../ui/section-index';

import styles from './follow-up.module.css';

/* O ritmo real do acompanhamento: cada item corresponde a uma rotina que existe no produto. */
const RHYTHM = [
  {
    when: 'Todo dia',
    items: [
      'Treino do dia no WhatsApp',
      'Registro de treino e refeições',
      'Feedback depois do treino',
      'Dúvidas a qualquer hora',
    ],
  },
  {
    when: 'Toda semana',
    items: [
      'Check-in de domingo, com registro claro da evolução',
      'Leitura da semana de treino e alimentação',
      'Ajustes no plano quando necessário',
    ],
  },
  {
    when: 'Todo mês',
    items: ['Relatório de evolução em PDF', 'Previsão de prova para quem corre ou faz HYROX'],
  },
  {
    when: 'A cada ciclo',
    items: ['Reavaliação completa', 'Comparação início × agora', 'Novo plano para a próxima fase'],
  },
] as const;

const CHANGES = [
  { signal: 'Dormiu mal', answer: 'O treino do dia pode ficar mais leve ou mais curto.' },
  {
    signal: 'A agenda apertou',
    answer: 'A semana é reorganizada para caber no tempo que você tem.',
  },
  {
    signal: 'Apareceu um desconforto',
    answer: 'Exercícios adaptados e, se preciso, avaliação de um profissional.',
  },
  { signal: 'Sumiu por uns dias', answer: 'A MOVIVO chama você de volta, sem cobrança nem culpa.' },
] as const;

export function FollowUp() {
  return (
    <section
      id={SECTION_IDS.followUp}
      className={cn(landing.section, landing.themeDeep, styles.followUp)}
      aria-labelledby="follow-up-title"
      data-section-view="follow_up"
    >
      <div className={landing.container}>
        <header className={styles.header}>
          <SectionIndex label="O diferencial" />
          <h2 id="follow-up-title" className={cn(landing.h2, styles.title)}>
            Um bom plano no primeiro dia é só o começo.
          </h2>
          <p className={cn(landing.lead, landing.secondaryText)}>
            Um aplicativo ou uma IA conseguem montar um treino. Mas a rotina muda, a disposição
            muda, os resultados aparecem e surgem dificuldades novas. A MOVIVO acompanha tudo isso e
            ajusta a estratégia com você.
          </p>
        </header>

        <SectionMotion effect="adaptive" className={styles.rhythmWrap}>
          <div className={styles.track} aria-hidden="true">
            <span className={styles.trackFill} data-track-fill="" />
            <span className={styles.trackHead} data-track-head="" />
          </div>
          <ol className={styles.rhythm}>
            {RHYTHM.map((step) => (
              <li key={step.when} className={styles.step} data-step="">
                <span className={styles.node} aria-hidden="true" />
                <h3 className={styles.when}>{step.when}</h3>
                <ul className={styles.items}>
                  {step.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </SectionMotion>

        <div className={styles.changes}>
          <h3 className={cn(landing.h3, styles.changesTitle)}>
            Quando algo muda, o plano muda junto.
          </h3>
          <dl className={styles.changeList}>
            {CHANGES.map((change) => (
              <div key={change.signal} className={styles.change}>
                <dt>{change.signal}</dt>
                <dd>{change.answer}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className={styles.cta}>
          <TrialCta event={LANDING_EVENTS.followUpStart} width="block">
            Quero ser acompanhado
          </TrialCta>
          <p className={styles.ctaNote}>{TRIAL_DAYS} dias grátis · sem cartão</p>
        </div>
      </div>
    </section>
  );
}
