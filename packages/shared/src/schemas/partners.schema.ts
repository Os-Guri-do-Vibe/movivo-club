/**
 * Cap table e distribuição por sócio (US-8.7).
 *
 * A distribuição é aritmética simples — lucro do período × participação vigente — e
 * exatamente por isso as três ressalvas de governança viajam **no payload**, não em
 * comentário de código nem em texto solto do frontend: qualquer consumidor da rota
 * recebe o número junto com o que ele não é.
 */
import { z } from 'zod';

import { controlCenterMetaSchema } from './control-center.schema';

const isoDate = z.iso.date({ error: 'Data deve ser válida e estar em `YYYY-MM-DD`.' });

/** Total de pontos-base de um cap table fechado. 2000 bps = 20%. */
export const TOTAL_SHARE_BASIS_POINTS = 10_000;

/**
 * Ressalvas obrigatórias na resposta (validadas com Alexandre e Eduardo).
 *
 * (a) e o gap de vesting vêm de `06-relatorio-alexandre.md`; (b) e (c) de
 * `07-relatorio-eduardo.md`. Exibir distribuição sem elas daria aparência de acordo
 * formalizado a algo que não está formalizado.
 */
export const PARTNER_DISTRIBUTION_CAVEATS: readonly string[] = [
  'Usa a participação registrada hoje. Se houver vesting cadastrado, a tela mostra quanto cada sócio já conquistou, mas a divisão segue a participação total até o Acordo de Sócios ser formalizado.',
  'Guarde parte do resultado no caixa antes de distribuir: distribuir 100% do lucro de um mês bom é como se quebra uma empresa financiada pelo próprio caixa.',
  'Não é pró-labore nem dividendo declarado: é número gerencial. A forma de retirada e a implicação tributária no Simples Nacional (Anexo III) são definição do contador.',
];

// --- Rótulos ------------------------------------------------------------------------------

export const COMPANY_DOCUMENT_CATEGORIES = [
  'CONTRATO_SOCIAL',
  'ACORDO_SOCIOS',
  'ATAS',
  'CERTIDOES',
  'FISCAL_CONTABIL',
  'CONTRATOS',
  'MARCA',
  'SOCIOS',
  'OUTROS',
] as const;
export type CompanyDocumentCategory = (typeof COMPANY_DOCUMENT_CATEGORIES)[number];

export const COMPANY_DOCUMENT_CATEGORY_LABELS: Record<CompanyDocumentCategory, string> = {
  CONTRATO_SOCIAL: 'Contrato social e alterações',
  ACORDO_SOCIOS: 'Acordo de sócios',
  ATAS: 'Atas e decisões',
  CERTIDOES: 'Certidões e licenças',
  FISCAL_CONTABIL: 'Fiscal e contábil',
  CONTRATOS: 'Contratos com terceiros',
  MARCA: 'Marca e propriedade intelectual',
  SOCIOS: 'Documentos dos sócios',
  OUTROS: 'Outros',
};

/** Teto do arquivo no cofre de documentos. */
export const MAX_COMPANY_DOCUMENT_BYTES = 20 * 1024 * 1024;

/** Extensões aceitas: documentos, planilhas, imagens e compactados. */
export const COMPANY_DOCUMENT_EXTENSIONS = [
  'pdf',
  'doc',
  'docx',
  'odt',
  'xls',
  'xlsx',
  'ods',
  'csv',
  'txt',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'zip',
] as const;

// --- Leitura ------------------------------------------------------------------------------

export const partnerShareSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  /** Pontos-base inteiros — nunca percentual em float. */
  shareBasisPoints: z.number().int(),
  validFrom: isoDate,
  validTo: isoDate.nullable(),
  notes: z.string().nullable(),
});
export type PartnerShare = z.infer<typeof partnerShareSchema>;

/** Situação do vesting calculada no servidor (data de hoje no fuso de São Paulo). */
export const partnerVestingSchema = z.object({
  start: isoDate,
  cliffMonths: z.number().int(),
  totalMonths: z.number().int(),
  cliffDate: isoDate,
  fullDate: isoDate,
  /** 0–100: quanto da participação já foi conquistado. */
  vestedPercent: z.number(),
  vestedBasisPoints: z.number().int(),
  status: z.enum(['NOT_STARTED', 'IN_CLIFF', 'VESTING', 'FULLY_VESTED']),
});
export type PartnerVesting = z.infer<typeof partnerVestingSchema>;

export const partnerPersonSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  role: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  /** Só os 4 últimos dígitos do CPF; o número inteiro nunca sai do servidor. */
  documentLast4: z.string().nullable(),
  joinedOn: isoDate.nullable(),
  vestingStart: isoDate.nullable(),
  vestingCliffMonths: z.number().int().nullable(),
  vestingTotalMonths: z.number().int().nullable(),
  notes: z.string().nullable(),
  /** Participação na composição vigente; 0 = ex-sócio. */
  shareBasisPoints: z.number().int(),
  vesting: partnerVestingSchema.nullable(),
});
export type PartnerPerson = z.infer<typeof partnerPersonSchema>;

export const partnerCompositionSchema = z.object({
  validFrom: isoDate,
  validTo: isoDate.nullable(),
  reason: z.string().nullable(),
  createdByName: z.string().nullable(),
  createdAt: z.string(),
  partners: z.array(
    z.object({
      personId: z.uuid().nullable(),
      name: z.string(),
      shareBasisPoints: z.number().int(),
    }),
  ),
});
export type PartnerComposition = z.infer<typeof partnerCompositionSchema>;

export const companyDocumentSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  category: z.enum(COMPANY_DOCUMENT_CATEGORIES),
  description: z.string().nullable(),
  fileName: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number().int(),
  documentDate: isoDate.nullable(),
  expiresOn: isoDate.nullable(),
  personId: z.uuid().nullable(),
  personName: z.string().nullable(),
  uploadedByName: z.string().nullable(),
  createdAt: z.string(),
});
export type CompanyDocument = z.infer<typeof companyDocumentSchema>;

const resultPoint = z.object({ label: z.string(), resultCents: z.number().int() });

export const partnersDashboardSchema = z.object({
  /** `YYYY-MM` do período corrente (fuso America/Sao_Paulo). */
  period: z.string(),
  today: isoDate,
  /** Linhas da composição vigente (uma por sócio). */
  partners: z.array(partnerShareSchema.extend({ personId: z.uuid().nullable() })),
  totalBasisPoints: z.number().int(),
  currentValidFrom: isoDate.nullable(),
  people: z.array(partnerPersonSchema),
  history: z.array(partnerCompositionSchema),
  documents: z.array(companyDocumentSchema),
  /** Resultados de referência para o simulador (Resultado & Projeção). */
  results: z.object({
    lastMonth: resultPoint,
    currentMonth: resultPoint,
    yearToDate: resultPoint,
    last12Months: resultPoint,
  }),
  caveats: z.array(z.string()),
});
export type PartnersDashboard = z.infer<typeof partnersDashboardSchema>;

export const partnerDistributionResponseSchema = z.object({
  data: partnersDashboardSchema,
  // Mesmo envelope dos demais setores do Control Center — o fuso é literal para que a
  // resposta case com `ControlCenterMeta` sem cast na UI.
  meta: controlCenterMetaSchema,
});
export type PartnerDistributionResponse = z.infer<typeof partnerDistributionResponseSchema>;

// --- Escrita ------------------------------------------------------------------------------

/**
 * Nova composição societária, sempre **completa**: a lista enviada substitui a vigente
 * inteira, e é ela que precisa somar 10.000 bps. Alterar um sócio isolado deixaria o cap
 * table aberto por construção — por isso "editar" e "remover" sócio passam por aqui.
 *
 * `mode`:
 * - `CHANGE`: mudança na sociedade; abre nova vigência em `validFrom` (posterior à última).
 * - `CORRECTION`: a composição vigente estava errada; corrige no lugar, mesma vigência.
 */
export const replacePartnersSchema = z.object({
  validFrom: isoDate,
  mode: z.enum(['CHANGE', 'CORRECTION']).default('CHANGE'),
  partners: z
    .array(
      z.object({
        /** Pessoa já cadastrada; sem `personId`, uma pessoa nova é criada com `name`. */
        personId: z.uuid().nullish(),
        name: z.string().trim().min(1).max(160),
        shareBasisPoints: z.number().int().positive().max(TOTAL_SHARE_BASIS_POINTS),
        notes: z.string().trim().max(500).nullish(),
      }),
    )
    .min(1)
    .max(50),
  reason: z.string().trim().min(3).max(500),
});
export type ReplacePartnersInput = z.input<typeof replacePartnersSchema>;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => (value ? value : null));

/** Dados da pessoa. CPF: `undefined` mantém, `null`/"" apaga, 11 dígitos substitui. */
export const partnerPersonInputSchema = z
  .object({
    name: z.string().trim().min(1).max(160),
    role: optionalText(160),
    email: z
      .union([z.literal(''), z.email({ error: 'E-mail inválido.' })])
      .nullish()
      .transform((value) => (value ? value : null)),
    phone: optionalText(40),
    document: z
      .string()
      .transform((value) => value.replace(/\D/g, ''))
      .refine((value) => value === '' || value.length === 11, { error: 'CPF deve ter 11 dígitos.' })
      .nullish(),
    joinedOn: isoDate.nullish(),
    vestingStart: isoDate.nullish(),
    vestingCliffMonths: z.number().int().min(0).max(120).nullish(),
    vestingTotalMonths: z.number().int().min(1).max(120).nullish(),
    notes: optionalText(1000),
  })
  .refine(
    (input) =>
      !input.vestingStart || (input.vestingTotalMonths != null && input.vestingCliffMonths != null),
    { error: 'Para usar vesting, informe carência e prazo total.', path: ['vestingTotalMonths'] },
  )
  .refine(
    (input) =>
      input.vestingCliffMonths == null ||
      input.vestingTotalMonths == null ||
      input.vestingCliffMonths <= input.vestingTotalMonths,
    { error: 'A carência não pode ser maior que o prazo total.', path: ['vestingCliffMonths'] },
  );
export type PartnerPersonInput = z.input<typeof partnerPersonInputSchema>;

/** Campos de texto do upload (multipart). */
export const companyDocumentInputSchema = z.object({
  title: z.string().trim().min(1).max(200),
  category: z.enum(COMPANY_DOCUMENT_CATEGORIES),
  description: optionalText(1000),
  documentDate: z
    .union([z.literal(''), isoDate])
    .nullish()
    .transform((value) => (value ? value : null)),
  expiresOn: z
    .union([z.literal(''), isoDate])
    .nullish()
    .transform((value) => (value ? value : null)),
  personId: z
    .union([z.literal(''), z.uuid()])
    .nullish()
    .transform((value) => (value ? value : null)),
});
export type CompanyDocumentInput = z.input<typeof companyDocumentInputSchema>;

export const partnersWriteResponseSchema = z.object({
  data: z.object({}).loose(),
  meta: controlCenterMetaSchema,
});
