import { Fragment, type CSSProperties, type ReactNode } from 'react';

import styles from '../landing.module.css';

type RevealLinesProps = {
  as?: 'h1' | 'h2' | 'h3' | 'p';
  lines: readonly ReactNode[];
  className?: string;
  id?: string;
  lang?: string;
};

/**
 * Título com máscara por linha para o reveal editorial (reservado aos títulos de cartaz).
 * Continua um único elemento de texto semântico: as linhas são `span`s separados por
 * espaço, então leitor de tela e busca leem a frase inteira. O runtime só esconde as
 * linhas de títulos abaixo da dobra; sem JS ou com movimento reduzido, o texto já está lá.
 */
export function RevealLines({ as: Tag = 'h2', lines, className, id, lang }: RevealLinesProps) {
  return (
    <Tag className={className} id={id} lang={lang} data-reveal-lines="">
      {lines.map((line, index) => (
        <Fragment key={index}>
          <span className={styles.line}>
            <span className={styles.lineInner} style={{ '--l': index } as CSSProperties}>
              {line}
            </span>
          </span>
          {index < lines.length - 1 ? ' ' : null}
        </Fragment>
      ))}
    </Tag>
  );
}
