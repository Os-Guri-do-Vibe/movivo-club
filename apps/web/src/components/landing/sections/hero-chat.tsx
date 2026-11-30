import { cn } from '@/lib/utils';

import { IPhone } from '../ui/iphone';
import { ScriptedChat } from '../ui/scripted-chat';

import { HERO_CHAT } from './chat-scripts';
import styles from './hero-chat.module.css';

/**
 * iPhone do Hero com o WhatsApp aberto numa conversa real da MOVIVO, que acontece sozinha:
 * os protocolos chegam, a aluna pede uma troca de exercício e recebe o protocolo atualizado,
 * depois manda a foto do almoço e recebe calorias e macros (ver `chat-scripts.ts`).
 */
export function HeroChat({ className }: { className?: string }) {
  return (
    <figure className={cn(styles.figure, className)}>
      <IPhone time="12:49" className={styles.phone}>
        <ScriptedChat
          items={HERO_CHAT}
          initial={4}
          label="Conversa ilustrativa com a MOVIVO no WhatsApp"
        />
      </IPhone>
      <figcaption className={styles.caption}>Conversa ilustrativa</figcaption>
    </figure>
  );
}
