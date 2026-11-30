/**
 * Sistema → CI/CD: execuções do GitHub Actions (CI e deploy), versão no ar e ações (rodar de
 * novo, cancelar, disparar deploy). O token do GitHub fica no servidor; acionar exige
 * `control_center.system.deploy` (só ADMIN) e reconfirmação de identidade.
 */
import { z } from 'zod';

import { controlCenterMetaSchema } from './control-center.schema';

/** Só estes workflows podem ser disparados pelo painel. */
export const DISPATCHABLE_WORKFLOWS = ['deploy.yml'] as const;

export const workflowRunSchema = z.object({
  id: z.number().int(),
  workflow: z.string(),
  workflowFile: z.string(),
  title: z.string(),
  branch: z.string().nullable(),
  sha: z.string(),
  event: z.string(),
  actor: z.string().nullable(),
  status: z.string(),
  conclusion: z.string().nullable(),
  createdAt: z.string(),
  startedAt: z.string().nullable(),
  updatedAt: z.string(),
  url: z.string(),
});
export type WorkflowRun = z.infer<typeof workflowRunSchema>;

export const cicdResponseSchema = z.object({
  data: z.object({
    configured: z.boolean(),
    repository: z.string().nullable(),
    /** Motivo quando não deu para ler (token ausente, sem permissão...). */
    problem: z.string().nullable(),
    runningRevision: z.string(),
    runs: z.array(workflowRunSchema),
    workflows: z.array(
      z.object({
        id: z.number().int(),
        name: z.string(),
        file: z.string(),
        dispatchable: z.boolean(),
      }),
    ),
    canDeploy: z.boolean(),
  }),
  meta: controlCenterMetaSchema,
});
export type CicdResponse = z.infer<typeof cicdResponseSchema>;

export const cicdDispatchInputSchema = z.object({
  workflow: z.enum(DISPATCHABLE_WORKFLOWS),
  ref: z
    .string()
    .regex(/^[\w./-]{1,100}$/)
    .default('main'),
});
export type CicdDispatchInput = z.input<typeof cicdDispatchInputSchema>;

export const cicdActionResponseSchema = z.object({
  data: z.object({ message: z.string() }),
  meta: controlCenterMetaSchema,
});
