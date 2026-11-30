import type { Metadata } from 'next';
import { headers } from 'next/headers';

import { DashboardShell } from '@/components/dashboard/dashboard-shell';

import { safeNextPath } from '@/lib/safe-next-path';

import { requireDashboardRole } from './_lib/session';

export const metadata: Metadata = {
  // `absolute` ignora o `title.template` (" · MOVIVO") do layout raiz — a aba deve
  // mostrar exatamente "Movivo - Plataforma Interna", sem sufixo.
  title: { absolute: 'Movivo - Plataforma Interna' },
  robots: { index: false, follow: false, nocache: true },
};

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  // Sem sessão, o login volta para a página pedida (ex.: autorizar o conector).
  const session = await requireDashboardRole(safeNextPath((await headers()).get('x-movivo-path')));
  return <DashboardShell {...session}>{children}</DashboardShell>;
}
