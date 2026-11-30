/**
 * Registro central de mídia da landing — a ÚNICA fonte de caminhos de asset.
 *
 * `null` = asset ainda não produzido. Para ativar um asset: coloque o arquivo em `public/` no
 * caminho listado em `ASSET_MANIFEST.md` e troque o `null` pelo caminho público. Nenhum
 * componente precisa mudar.
 */
export type AssetPath = string | null;

/**
 * Fotografia. Editorial (P&B, 2:3, 933×1400) nas modalidades e no CTA final; o almoço é foto
 * colorida "de celular", porque aparece dentro do WhatsApp. Ver `ASSET_MANIFEST.md`.
 */
export interface PhotoAssets {
  strength: string;
  running: string;
  hyrox: string;
  hybrid: string;
  /** Sombras de corredores vistas de cima (736×1104): fundo do CTA final. */
  finale: string;
  /** Prato do almoço (arroz integral, frango, legumes e salada) mandado por foto (720×720). */
  lunch: string;
}

export interface MovivoAssets {
  photos: PhotoAssets;
  people: { leonardo: AssetPath };
  og: { image: AssetPath };
}

export const movivoAssets: MovivoAssets = {
  photos: {
    strength: '/assets/movivo/photos/musculacao.webp',
    running: '/assets/movivo/photos/corrida.webp',
    hyrox: '/assets/movivo/photos/hyrox.webp',
    hybrid: '/assets/movivo/photos/hibrido.webp',
    finale: '/assets/movivo/photos/sombras.webp',
    lunch: '/assets/movivo/photos/pf-almoco.webp',
  },
  people: {
    // Mesma foto usada no dashboard (next/image entrega em WebP/AVIF no tamanho certo).
    leonardo: '/professional/leonardo-rodrigues.png',
  },
  og: {
    image: null, // /assets/movivo/og/movivo-og.jpg (1200×630)
  },
};
