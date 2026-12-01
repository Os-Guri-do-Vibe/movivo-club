import { cn } from '@/lib/utils';
import { buildLandingStructuredData } from '@/lib/landing/structured-data';
import { publicEnv } from '@/lib/env';

import { landingFontVariables } from './fonts';
import styles from './landing.module.css';
import { Footer } from './layout/footer';
import { MobileStickyCta } from './layout/mobile-sticky-cta';
import { Navbar } from './layout/navbar';
import { LandingRuntime } from './motion/landing-runtime';
import { Faq } from './sections/faq';
import { FinalCta } from './sections/final-cta';
import { FollowUp } from './sections/follow-up';
import { Hero } from './sections/hero';
import { HowItWorks } from './sections/how-it-works';
import { Manifesto } from './sections/manifesto';
import { Modalities } from './sections/modalities';
import { Nutrition } from './sections/nutrition';
import { Pricing } from './sections/pricing';
import { Trust } from './sections/trust';

/** Dados estruturados só com fatos da página: organização, site, serviço, planos e FAQ. */
function StructuredData() {
  const data = buildLandingStructuredData(publicEnv.siteUrl);
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    />
  );
}

/**
 * Página de vendas da MOVIVO, em dez atos. Sequência de decisão: a dor e a oferta (Hero)
 * → o problema e a resposta (uma estratégia só) → como funciona, no WhatsApp → o
 * acompanhamento que evita o recomeço → quem está por trás (responde "é só uma IA?" logo
 * depois de a dúvida nascer) → modalidades e para quem é → nutrição → a oferta → objeções
 * (FAQ) → CTA final. Os temas seguem alternando escuro e claro. Um só caminho de conversão:
 * o trial pela anamnese.
 */
export function Landing() {
  return (
    <div className={cn(styles.root, landingFontVariables)} data-landing-root="">
      <a href="#conteudo" className={styles.skipLink}>
        Pular para o conteúdo
      </a>
      <Navbar />
      <main id="conteudo" tabIndex={-1}>
        <Hero />
        <Manifesto />
        <HowItWorks />
        <FollowUp />
        <Trust />
        <Modalities />
        <Nutrition />
        <Pricing />
        <Faq />
        <FinalCta />
      </main>
      <Footer />
      <MobileStickyCta />
      <LandingRuntime />
      <StructuredData />
    </div>
  );
}
