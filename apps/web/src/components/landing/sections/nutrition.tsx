import { cn } from '@/lib/utils';
import { SECTION_IDS } from '@/lib/landing/site';

import landing from '../landing.module.css';
import { IPhone } from '../ui/iphone';
import { ScriptedChat } from '../ui/scripted-chat';
import { SectionIndex } from '../ui/section-index';

import { MEAL_ADAPT_CHAT } from './chat-scripts';
import styles from './nutrition.module.css';

const FEATURES = [
  {
    title: 'Um plano com a sua comida',
    text: 'Calorias e proteínas definidas para o seu objetivo e o seu treino, com alimentos que você gosta e sem os que você evita.',
  },
  {
    title: 'Registro em segundos',
    text: 'Mande o prato por foto, áudio ou texto. Calorias, proteínas, carboidratos e gorduras voltam na hora.',
  },
  {
    title: 'Faltou um ingrediente? Tudo bem.',
    text: 'Conte o que tem em casa e receba uma refeição possível, com o resto do dia equilibrado.',
  },
  {
    title: 'Refeições livres no plano',
    text: 'Previstas desde o início, sem culpa, para a estratégia caber na vida real.',
  },
  {
    title: 'Revista toda semana',
    text: 'Peso, registros e treino lidos juntos para ajustar a alimentação quando necessário.',
  },
] as const;

export function Nutrition() {
  return (
    <section
      id={SECTION_IDS.nutrition}
      className={cn(landing.section, landing.themeLight)}
      aria-labelledby="nutrition-title"
      data-section-view="nutrition"
    >
      <div className={cn(landing.container, styles.layout)}>
        <div className={styles.copy}>
          <SectionIndex label="Nutrição integrada" />
          <h2 id="nutrition-title" className={cn(landing.h2, styles.title)}>
            Seu treino e sua alimentação na mesma direção.
          </h2>
          <p className={cn(landing.lead, landing.secondaryText)}>
            O plano alimentar nasce do seu objetivo, do seu treino e da sua rotina, e continua sendo
            acompanhado depois. Incluso na assinatura, sem custo extra.
          </p>

          <ul className={styles.features}>
            {FEATURES.map((feature, index) => (
              <li key={feature.title}>
                <span className={styles.featureIndex} aria-hidden="true">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <strong>{feature.title}</strong>
                <span>{feature.text}</span>
              </li>
            ))}
          </ul>

          <p className={styles.disclaimer}>
            A orientação alimentar da MOVIVO não substitui o acompanhamento de profissionais de
            saúde em casos clínicos.
          </p>
        </div>

        <figure className={styles.figure}>
          <IPhone time="07:11" className={styles.phone}>
            <ScriptedChat
              items={MEAL_ADAPT_CHAT}
              initial={1}
              label="Conversa ilustrativa: adaptar uma refeição"
            />
          </IPhone>
          <figcaption className={styles.caption}>Conversa ilustrativa</figcaption>
        </figure>
      </div>
    </section>
  );
}
