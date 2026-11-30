/**
 * Cores das séries: vão no atributo `style` do contêiner. A CSP de produção bloqueia `<style>`
 * sem nonce (as séries ficavam pretas), mas libera o atributo (`style-src-attr`).
 */
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ChartContainer } from './chart';

describe('ChartContainer', () => {
  it('define as cores das séries no style do contêiner, sem <style> injetado', () => {
    const { container } = render(
      <ChartContainer
        config={{ realizedLoad: { label: 'Realizada', color: 'var(--verde-pulso)' } }}
        style={{ height: 120 }}
      >
        <div />
      </ChartContainer>,
    );
    const chart = container.querySelector('[data-chart]') as HTMLElement;
    expect(chart.style.getPropertyValue('--color-realizedLoad')).toBe('var(--verde-pulso)');
    expect(chart.style.height).toBe('120px');
    expect(container.querySelector('style')).toBeNull();
  });
});
