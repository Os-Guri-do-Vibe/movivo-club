/**
 * Smoke E2E da landing pública.
 *
 * Num browser real, prova que a landing sobe e que o funil existente continua intacto:
 *  - hero com o H1 que explica a oferta e o CTA direto para a anamnese;
 *  - planos com valores do catálogo e o plano preservado até `/anamnese?plano=ID`;
 *  - respaldo CREF sempre visível (guardrail inegociável de linguagem);
 *  - navegação, menu mobile, CTA fixo mobile, movimento reduzido e reveals das fotos;
 *  - nenhuma largura com overflow horizontal.
 */
import { expect, test } from '@playwright/test';

test('a landing carrega com hero, CTA e respaldo CREF', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: /Largou o treino e a dieta de novo\? O problema não era você\./,
    }),
  ).toBeVisible();

  // CTA principal sem plano escolhido vai direto à anamnese com o plano mensal.
  const cta = page.locator('[data-analytics-event="hero_start_trial"]');
  await expect(cta).toBeVisible();
  await expect(cta).toHaveAttribute('href', '/anamnese?plano=MONTHLY');
  await expect(
    page.locator('#topo').getByText(/sem cartão e sem cobrança automática/),
  ).toBeVisible();
  await expect(page.locator('#topo')).toContainText('67,90/mês');

  // Guardrail de linguagem: o respaldo do profissional CREF é visível.
  await expect(page.getByText(/profissionais registrados/i).first()).toBeAttached();
  await expect(page.getByText(/Regulamentado CREF sob o nº 206778-G\/SP/).first()).toBeAttached();
});

test('a landing expõe navegação e seções principais', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/', { waitUntil: 'networkidle' });

  const nav = page.getByRole('navigation', { name: 'Navegação principal' });
  for (const name of ['Como funciona', 'Modalidades', 'Nutrição', 'Planos']) {
    await expect(nav.getByRole('link', { name })).toBeVisible();
  }
  for (const id of ['#como-funciona', '#modalidades', '#nutricao', '#planos']) {
    await expect(page.locator(id)).toBeAttached();
  }

  // A seção chega sem `#hash` na URL: F5 e "voltar" nunca caem no meio da página.
  await nav.getByRole('link', { name: 'Planos' }).click();
  await expect(page.locator('#planos')).toBeInViewport();
  expect(new URL(page.url()).hash).toBe('');

  await page.reload();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.locator('#topo')).toBeInViewport();
});

test('"Ver como funciona" leva a Como funciona', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/', { waitUntil: 'networkidle' });

  await page.getByRole('link', { name: 'Ver como funciona' }).click();
  await expect(page.locator('#como-funciona')).toBeInViewport();
  expect(new URL(page.url()).hash).toBe('');
});

test('link externo com âncora leva à seção e limpa a URL', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/#planos', { waitUntil: 'networkidle' });

  await expect(page.locator('#planos')).toBeInViewport();
  await expect.poll(() => new URL(page.url()).hash).toBe('');
});

test('oferta no desktop: plano único, valores do catálogo e período preservado', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto('/', { waitUntil: 'networkidle' });

  const offer = page.locator('#planos article');
  await expect(offer).toHaveCount(1);
  // O que está incluso fica logo abaixo do cartão, na mesma seção.
  await expect(page.locator('#planos')).toContainText('Plano alimentar integrado');
  await expect(page.getByText(/mais vendido|mais popular/i)).toHaveCount(0);

  // Começa no período recomendado pelo catálogo, com selo factual.
  await expect(offer.getByRole('radio', { name: /Semestral/ })).toBeChecked();
  await expect(offer).toContainText('Recomendado');

  await offer.getByRole('radio', { name: /Anual/ }).check();
  await expect(offer).toContainText('67,90');
  await expect(offer).toContainText('814,80 por ano');
  await expect(offer).toContainText('15% OFF');

  const cta = offer.getByRole('link', { name: /Começar meus 7 dias grátis/ });
  await expect(cta).toHaveAttribute('href', '/anamnese?plano=ANNUAL');
  await cta.click();
  await expect(page).toHaveURL(/\/anamnese/);
});

test('mobile: seletor de plano leva o plano escolhido à anamnese', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/', { waitUntil: 'networkidle' });

  await page.locator('#planos').scrollIntoViewIfNeeded();
  await page.getByRole('radio', { name: /Trimestral/ }).check();
  const detailCta = page.locator('#planos a[href="/anamnese?plano=QUARTERLY"]:visible');
  await expect(detailCta).toHaveCount(1);
  await expect(page.locator('#planos')).toContainText('227,70 a cada 3 meses');

  // Depois da escolha, os CTAs genéricos já levam o plano escolhido.
  await expect(page.locator('[data-analytics-event="hero_start_trial"]')).toHaveAttribute(
    'href',
    '/anamnese?plano=QUARTERLY',
  );
});

test('menu mobile abre em tela cheia, fecha com ESC e navega', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/', { waitUntil: 'networkidle' });

  await page.getByRole('button', { name: 'Abrir menu' }).click();
  const mobileNavigation = page.getByRole('navigation', { name: 'Navegação mobile' });
  await expect(mobileNavigation).toBeVisible();
  await expect(
    page.getByRole('dialog').getByRole('link', { name: /Começar meus 7 dias grátis/ }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(mobileNavigation).toHaveCount(0);

  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page
    .getByRole('navigation', { name: 'Navegação mobile' })
    .getByRole('link', { name: /Como funciona/ })
    .click();
  await expect(page.locator('#como-funciona')).toBeInViewport();
  expect(new URL(page.url()).hash).toBe('');
});

test('mobile: CTA fixo aparece depois do hero e some nos planos', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/', { waitUntil: 'networkidle' });

  const sticky = page.locator('[data-analytics-event="sticky_mobile_start_trial"]');
  await expect(sticky).toBeHidden();
  await page.evaluate(() => window.scrollTo(0, window.innerHeight * 2));
  await expect(sticky).toBeVisible();
  await page.locator('#planos').scrollIntoViewIfNeeded();
  await expect(sticky).toBeHidden();
});

test('fotografias: cortina uma vez ao entrar na tela, nada escondido depois', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('canvas')).toHaveCount(0);
  const photos = page.locator('#modalidades [data-reveal-media]');
  await expect(photos).toHaveCount(4);
  await expect(photos.first()).toHaveAttribute('data-reveal-pending', '');

  await page.locator('#modalidades ul').first().scrollIntoViewIfNeeded();
  await expect(photos.first()).toHaveAttribute('data-revealed', '');
});

test('movimento reduzido: sem conteúdo escondido nem cortinas', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto('/');
  await page.locator('#comecar').scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  await expect(page.locator('canvas')).toHaveCount(0);
  // Hero: com movimento reduzido fica só o pôster, nenhum vídeo.
  // Conversa do Hero completa e parada, sem "digitando…".
  await expect(
    page.locator('#topo').getByRole('list', { name: /Conversa ilustrativa com a MOVIVO/ }),
  ).toContainText('Registrei seu almoço');
  await expect(page.locator('[data-reveal-pending]')).toHaveCount(0);
  const hidden = await page
    .locator('[data-reveal-lines], [data-reveal-media], [data-message], [data-hero-in]')
    .evaluateAll(
      (elements) =>
        elements.filter((element) => Number(getComputedStyle(element).opacity) < 1).length,
    );
  expect(hidden).toBe(0);
  await context.close();
});

test('hero: a conversa do WhatsApp acontece sozinha, com o aluno digitando no campo', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const hero = page.locator('#topo');
  await expect(hero.locator('video')).toHaveCount(0);
  const thread = hero.getByRole('list', { name: /Conversa ilustrativa com a MOVIVO/ });
  // Abre com os protocolos já recebidos (o aparelho nunca começa vazio).
  await expect(thread).toContainText('seu protocolo de treino e dieta estão prontos');
  // O pedido de troca é digitado no campo antes de virar mensagem; depois a MOVIVO "digita".
  await expect(thread).toContainText('Dá pra trocar?', { timeout: 15_000 });
  await expect(hero.getByText('digitando…')).toBeVisible({ timeout: 10_000 });
});

test('teclado: link de pular conteúdo é o primeiro foco', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Pular para o conteúdo' })).toBeFocused();
});

for (const width of [320, 360, 375, 390, 430, 768, 1024, 1280, 1440, 1920, 2560, 3440]) {
  test(`não cria overflow horizontal em ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 1000 });
    await page.goto('/');

    const dimensions = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      content: document.documentElement.scrollWidth,
    }));

    expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);
  });
}
