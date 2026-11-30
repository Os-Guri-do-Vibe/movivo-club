import Image from 'next/image';

import { cn } from '@/lib/utils';
import { LANDING_EVENTS } from '@/lib/landing/analytics';
import { movivoAssets } from '@/lib/landing/assets';
import { SECTION_IDS } from '@/lib/landing/site';
import { TRIAL_DAYS, formatBRL, lowestMonthlyCents } from '@/lib/landing/pricing';

import landing from '../landing.module.css';
import { TrialCta } from '../ui/pulse-button';
import { RevealLines } from '../ui/reveal-lines';

import styles from './final-cta.module.css';

/**
 * Fechamento: a frase da marca em corpo de cartaz e o CTA, ao lado da fotografia de
 * corredores vistos de cima (no mobile, a foto vira o fundo). Sem WebGL: a imagem faz o
 * trabalho que os fios de luz faziam, com uma fração do custo.
 */
export function FinalCta() {
  return (
    <section
      id={SECTION_IDS.finalCta}
      className={cn(landing.themeDeep, styles.final)}
      aria-labelledby="final-title"
    >
      <div className={styles.media} data-reveal-media="" aria-hidden="true">
        <Image
          src={movivoAssets.photos.finale}
          alt=""
          fill
          sizes="(min-width: 1024px) 42vw, 100vw"
          className={styles.photo}
        />
      </div>
      <div className={landing.grain} aria-hidden="true" />

      <div className={cn(landing.containerWide, styles.content)}>
        <RevealLines
          id="final-title"
          className={cn(landing.poster, styles.display)}
          lines={[
            'Você já tem',
            'o potencial.',
            <span key="s" className={styles.accent}>
              Agora tem a estrutura.
            </span>,
          ]}
        />
        <p className={styles.lead}>
          Treino, nutrição e acompanhamento no seu WhatsApp. Responda a anamnese, receba o seu plano
          e teste por {TRIAL_DAYS} dias, sem cartão.
        </p>
        <div className={styles.action}>
          <TrialCta event={LANDING_EVENTS.finalStartTrial}>
            Começar {TRIAL_DAYS} dias grátis
          </TrialCta>
          <p className={styles.micro}>
            Depois, a partir de {formatBRL(lowestMonthlyCents())}/mês · cancele quando quiser
          </p>
        </div>
      </div>
    </section>
  );
}
