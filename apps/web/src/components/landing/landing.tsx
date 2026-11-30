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
 * Página de vendas da MOVIVO, em dez atos. Sequência de decisão: entender a oferta (Hero)
 * → o problema e a resposta (uma estratégia só) → como funciona, no WhatsApp →
 * modalidades e para quem é → nutrição → o diferencial do acompanhamento → quem está por
 * trás → a oferta → objeções (FAQ) → CTA final. Um só caminho de conversão: o trial pela
 * anamnese.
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
        <Modalities />
        <Nutrition />
        <FollowUp />
        <Trust />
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
