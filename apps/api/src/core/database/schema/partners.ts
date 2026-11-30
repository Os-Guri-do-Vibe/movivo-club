/**
 * `partners` — cap table versionado por vigência (US-8.7 / TASK-8.7.1).
 *
 * ## Pontos-base inteiros, nunca percentual em float
 * `share_basis_points`: 2000 = 20%. Participação em ponto flutuante que precisa somar
 * exatamente 100% é armadilha conhecida — `0.2 * 5` não é 1 em binário. Em inteiro,
 * `2000 * 5 = 10000` é exato e a conferência é trivial.
 *
 * ## Versionada por vigência, como `model_pricing`
 * Mudar participação é **fechar** a linha vigente (`valid_to`) e abrir a nova. A
 * distribuição de um mês passado continua saindo com a participação daquele mês.
 * Por isso a tabela **não** é append-only: fechar vigência é um `UPDATE valid_to`.
 * A garantia vem da vigência + auditoria (`AuditService.append`), não da imutabilidade
 * da linha — mesmo desenho de `model_pricing`.
 *
 * ## Fechamento em 10.000 bps imposto pelo banco
 * `trg_partners_share_total` (constraint trigger DEFERRABLE INITIALLY DEFERRED, em
 * `0025_partners.sql`) verifica **no commit** que a soma das linhas vigentes é
 * exatamente 10.000. Deferido porque uma troca de sócio abre e fecha linhas dentro da
 * mesma transação e passa por estados intermediários inválidos. O serviço valida antes
 * (erro 400 legível); o trigger é a rede que também pega SQL manual.
 *
 * ## Sem RLS por titular
 * Não é dado de aluno: é dado societário da empresa. O controle é capability na API
 * (`PARTNERS_READ`/`PARTNERS_WRITE`, só `ADMIN`) — igual a `expenses`/`model_pricing`.
 */
import { date, index, integer, pgTable, text, unique, uuid, varchar } from 'drizzle-orm/pg-core';

import { bytea, eventTimestamp, primaryKeyColumn } from './_shared';
import { staff } from './staff';

/**
 * Pessoa do quadro societário (0123). Estável entre composições: renomear ou atualizar o
 * contato não reescreve o histórico de `partners`. O CPF é cifrado pela cifra de aplicação
 * (`HealthCipherService.encryptText`); a tela só recebe os 4 últimos dígitos.
 */
export const partnerPeople = pgTable('partner_people', {
  id: primaryKeyColumn(),
  name: text('name').notNull(),
  role: text('role'),
  email: text('email'),
  phone: text('phone'),
  documentEncrypted: text('document_encrypted'),
  documentLast4: varchar('document_last4', { length: 4 }),
  joinedOn: date('joined_on'),
  vestingStart: date('vesting_start'),
  vestingCliffMonths: integer('vesting_cliff_months'),
  vestingTotalMonths: integer('vesting_total_months'),
  notes: text('notes'),
  createdBy: uuid('created_by').references(() => staff.id, { onDelete: 'restrict' }),
  createdAt: eventTimestamp('created_at').notNull().defaultNow(),
  updatedAt: eventTimestamp('updated_at').notNull().defaultNow(),
});

export type PartnerPersonRow = typeof partnerPeople.$inferSelect;

export const partners = pgTable(
  'partners',
  {
    id: primaryKeyColumn(),

    /** Nome do sócio. Não é dado de aluno; é a parte do quadro societário. */
    name: text('name').notNull(),

    /** Pontos-base inteiros: 2000 = 20%. A soma das linhas vigentes é sempre 10.000. */
    shareBasisPoints: integer('share_basis_points').notNull(),

    validFrom: date('valid_from').notNull(),

    /** `NULL` = vigente. Fechado no `valid_from` da nova composição. */
    validTo: date('valid_to'),

    notes: text('notes'),

    /** Pessoa desta linha (0123). */
    personId: uuid('person_id').references(() => partnerPeople.id, { onDelete: 'restrict' }),

    /** Motivo da composição, igual em todas as linhas da mesma vigência. */
    changeReason: text('change_reason'),

    /** `NULL` = linha semeada pela migração (não houve ator humano). */
    createdBy: uuid('created_by').references(() => staff.id, { onDelete: 'restrict' }),

    createdAt: eventTimestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    unique('uq_partners_name_valid_from').on(table.name, table.validFrom),
    index('idx_partners_person').on(table.personId),
  ],
);

export type PartnerRow = typeof partners.$inferSelect;

/**
 * Cofre de documentos da empresa (contrato social, acordo de sócios, certidões...). O arquivo
 * fica cifrado em `company_document_blobs`; excluir apaga o arquivo e mantém o registro.
 */
export const companyDocuments = pgTable('company_documents', {
  id: primaryKeyColumn(),
  title: text('title').notNull(),
  category: text('category').notNull(),
  description: text('description'),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  sha256: varchar('sha256', { length: 64 }).notNull(),
  documentDate: date('document_date'),
  expiresOn: date('expires_on'),
  personId: uuid('person_id').references(() => partnerPeople.id, { onDelete: 'restrict' }),
  uploadedBy: uuid('uploaded_by').references(() => staff.id, { onDelete: 'restrict' }),
  createdAt: eventTimestamp('created_at').notNull().defaultNow(),
  deletedAt: eventTimestamp('deleted_at'),
  deletedBy: uuid('deleted_by').references(() => staff.id, { onDelete: 'restrict' }),
});

export const companyDocumentBlobs = pgTable('company_document_blobs', {
  documentId: uuid('document_id')
    .primaryKey()
    .references(() => companyDocuments.id, { onDelete: 'cascade' }),
  payload: bytea('payload').notNull(),
});

export type CompanyDocumentRow = typeof companyDocuments.$inferSelect;
