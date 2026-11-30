'use client';

/**
 * Diálogos menores do Calendário editorial: marcar como publicado, perfil da rede, números do
 * mês, envio de mídia e ideias de pauta sugeridas pela IA.
 */
import { FileUp, Loader2, Plus, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  CONTENT_PILLAR_LABELS,
  DEFAULT_CAPTION_LIMIT,
  NETWORK_ICONS,
  SOCIAL_NETWORK_PRESETS,
  MAX_SOCIAL_MEDIA_BYTES,
  POST_FORMAT_LABELS,
  type BrandProfile,
  type NetworkIcon,
  type SocialAiSuggestion,
  type SocialMetric,
  type SocialPost,
} from '@movivo/shared';

import { Button } from '@/components/ui/button';
import {
  archiveSocialNetwork,
  createSocialNetwork,
  createSocialPost,
  saveSocialMetric,
  setSocialPostStatus,
  suggestSocial,
  updateBrandProfile,
  uploadSocialMedia,
} from '@/lib/social-api';
import { cn } from '@/lib/utils';

import {
  CheckboxCards,
  FormDialog,
  FormField,
  FormGrid,
  INPUT_CLASS,
  SelectInput,
  useAction,
} from '../form-ui';
import { formatBytes, NetworkLogo, useNetworks } from './social-ui';

// --- Marcar como publicado ----------------------------------------------------------------

export function PublishDialog({
  post,
  onClose,
  onSaved,
}: {
  post: SocialPost | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [links, setLinks] = useState<Record<string, string>>({});
  const action = useAction();
  const networks = useNetworks();
  useEffect(() => {
    setLinks(post?.publishedLinks ?? {});
    action.setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [post]);

  const submit = async () => {
    if (!post) return;
    const filled = Object.fromEntries(
      Object.entries(links).filter(([, url]) => url && url.trim()),
    ) as Record<string, string>;
    const ok = await action.run(() =>
      setSocialPostStatus(post.id, { status: 'PUBLISHED', publishedLinks: filled }),
    );
    if (ok) {
      onClose();
      onSaved();
    }
  };

  return (
    <FormDialog
      open={post !== null}
      onOpenChange={(open) => (open ? null : onClose())}
      title="Marcar como publicado"
      description={`Cole o link de “${post?.title ?? ''}” em cada rede. Os links são opcionais, mas ajudam a achar o post depois.`}
      submitLabel="Marcar como publicado"
      onSubmit={() => void submit()}
      pending={action.pending}
      error={action.error}
    >
      <div className="grid gap-3">
        {(post?.networks ?? []).map((network) => (
          <FormField key={network} label={`Link no ${networks.get(network).name}`}>
            {(id) => (
              <input
                id={id}
                type="url"
                className={INPUT_CLASS}
                placeholder="https://"
                value={links[network] ?? ''}
                onChange={(event) => setLinks({ ...links, [network]: event.target.value.trim() })}
              />
            )}
          </FormField>
        ))}
      </div>
    </FormDialog>
  );
}

// --- Rede: cadastrar, editar e remover --------------------------------------------------

export type NetworkDialogState =
  { mode: 'create' } | { mode: 'edit'; profile: BrandProfile } | null;

const ICON_LABELS: Record<NetworkIcon, string> = {
  ...Object.fromEntries(SOCIAL_NETWORK_PRESETS.map((preset) => [preset.icon, preset.name])),
  GENERIC: 'Outra (ícone genérico)',
} as Record<NetworkIcon, string>;

export function NetworkDialog({
  state,
  onClose,
  onSaved,
}: {
  state: NetworkDialogState;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    name: '',
    icon: 'GENERIC' as NetworkIcon,
    captionLimit: String(DEFAULT_CAPTION_LIMIT),
    handle: '',
    url: '',
    notes: '',
  });
  const [confirmRemove, setConfirmRemove] = useState(false);
  const action = useAction();
  const networks = useNetworks();
  const editing = state?.mode === 'edit' ? state.profile : null;

  useEffect(() => {
    if (!state) return;
    setConfirmRemove(false);
    action.setError('');
    setForm(
      editing
        ? {
            name: editing.name,
            icon: editing.icon,
            captionLimit: String(editing.captionLimit),
            handle: editing.handle ?? '',
            url: editing.url ?? '',
            notes: editing.notes ?? '',
          }
        : {
            name: '',
            icon: 'GENERIC',
            captionLimit: String(DEFAULT_CAPTION_LIMIT),
            handle: '',
            url: '',
            notes: '',
          },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const used = new Set(networks.active.map((profile) => profile.icon));
  const iconOptions = NETWORK_ICONS.filter(
    (icon) => icon === 'GENERIC' || icon === editing?.icon || !used.has(icon),
  );

  const pickIcon = (icon: NetworkIcon) => {
    const preset = SOCIAL_NETWORK_PRESETS.find((item) => item.icon === icon);
    setForm((current) => ({
      ...current,
      icon,
      // Ao cadastrar, a rede conhecida já traz nome e limite; dá para mudar depois.
      ...(!editing && preset
        ? { name: preset.name, captionLimit: String(preset.captionLimit) }
        : {}),
    }));
  };

  const submit = async () => {
    if (!state) return;
    const captionLimit = Number(form.captionLimit.replace(/\D/g, ''));
    if (!form.name.trim()) return action.setError('Dê um nome à rede.');
    if (!captionLimit) return action.setError('Informe o limite de caracteres.');
    const input = {
      name: form.name.trim(),
      icon: form.icon,
      captionLimit,
      handle: form.handle.trim(),
      url: form.url.trim(),
      notes: form.notes.trim(),
    };
    const ok = await action.run(() =>
      editing ? updateBrandProfile(editing.network, input) : createSocialNetwork(input),
    );
    if (ok) {
      onClose();
      onSaved();
    }
  };

  const remove = async () => {
    if (!editing) return;
    const ok = await action.run(() => archiveSocialNetwork(editing.network));
    if (ok) {
      onClose();
      onSaved();
    }
  };

  return (
    <FormDialog
      open={state !== null}
      onOpenChange={(open) => (open ? null : onClose())}
      title={editing ? `Editar ${editing.name}` : 'Nova rede'}
      description={
        editing
          ? 'Nome, logo, limite de caracteres e onde a MOVIVO está nesta rede.'
          : 'Escolha uma rede conhecida (já vem com logo e limite) ou "Outra" para cadastrar qualquer rede.'
      }
      submitLabel={editing ? 'Salvar' : 'Cadastrar rede'}
      onSubmit={() => void submit()}
      pending={action.pending}
      error={action.error}
    >
      <FormGrid>
        <FormField label="Rede">
          {(id) => (
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2">
                <NetworkLogo icon={form.icon} />
              </span>
              <SelectInput<NetworkIcon>
                id={id}
                className="[&_select]:pl-9"
                value={form.icon}
                onChange={pickIcon}
                options={iconOptions.map((icon) => ({ value: icon, label: ICON_LABELS[icon] }))}
              />
            </div>
          )}
        </FormField>
        <FormField label="Nome">
          {(id) => (
            <input
              id={id}
              className={INPUT_CLASS}
              maxLength={60}
              placeholder="Ex.: Threads"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
          )}
        </FormField>
        <FormField label="@ do perfil">
          {(id) => (
            <input
              id={id}
              className={INPUT_CLASS}
              placeholder="movivo"
              maxLength={100}
              value={form.handle}
              onChange={(event) => setForm({ ...form, handle: event.target.value })}
            />
          )}
        </FormField>
        <FormField label="Link (opcional)" hint="Montado a partir do @ nas redes conhecidas.">
          {(id) => (
            <input
              id={id}
              type="url"
              className={INPUT_CLASS}
              placeholder="https://"
              value={form.url}
              onChange={(event) => setForm({ ...form, url: event.target.value })}
            />
          )}
        </FormField>
        <FormField label="Limite de caracteres" hint="Tamanho máximo do texto de um post.">
          {(id) => (
            <input
              id={id}
              inputMode="numeric"
              className={INPUT_CLASS}
              value={form.captionLimit}
              onChange={(event) =>
                setForm({ ...form, captionLimit: event.target.value.replace(/\D/g, '') })
              }
            />
          )}
        </FormField>
      </FormGrid>
      <FormField label="Notas" hint="Ex.: quem tem a senha, frequência combinada, público.">
        {(id) => (
          <textarea
            id={id}
            className={`${INPUT_CLASS} min-h-20 py-2`}
            maxLength={1000}
            value={form.notes}
            onChange={(event) => setForm({ ...form, notes: event.target.value })}
          />
        )}
      </FormField>
      {editing ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
          {confirmRemove ? (
            <>
              <span className="text-xs">
                Remover {editing.name}? Ela some da tela; os posts antigos continuam.
              </span>
              <Button
                type="button"
                variant="destructive"
                className="h-8 text-xs"
                onClick={() => void remove()}
              >
                Sim, remover
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="h-8 text-xs"
                onClick={() => setConfirmRemove(false)}
              >
                Não
              </Button>
            </>
          ) : (
            <Button
              type="button"
              variant="ghost"
              className="h-8 text-xs text-[#b4441f] dark:text-coral"
              onClick={() => setConfirmRemove(true)}
            >
              Remover rede
            </Button>
          )}
        </div>
      ) : null}
    </FormDialog>
  );
}

// --- Números do mês -----------------------------------------------------------------------

function currentMonth(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
  }).format(new Date());
}

const toNumber = (value: string) => {
  const digits = value.replace(/\D/g, '');
  return digits ? Number(digits) : null;
};

export function MetricDialog({
  network,
  metrics,
  onClose,
  onSaved,
}: {
  network: string | null;
  metrics: readonly SocialMetric[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [month, setMonth] = useState(currentMonth());
  const [form, setForm] = useState({ followers: '', reach: '', engagement: '' });
  const [target, setTarget] = useState('');
  const action = useAction();
  const networks = useNetworks();

  useEffect(() => {
    if (!network) return;
    setTarget(network);
    setMonth(currentMonth());
    action.setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [network]);

  useEffect(() => {
    const saved = metrics.find((item) => item.network === target && item.month === month);
    setForm({
      followers: saved?.followers != null ? String(saved.followers) : '',
      reach: saved?.reach != null ? String(saved.reach) : '',
      engagement: saved?.engagement != null ? String(saved.engagement) : '',
    });
  }, [metrics, target, month]);

  const submit = async () => {
    if (!month) return action.setError('Escolha o mês.');
    const ok = await action.run(() =>
      saveSocialMetric({
        network: target,
        month,
        followers: toNumber(form.followers),
        reach: toNumber(form.reach),
        engagement: toNumber(form.engagement),
      }),
    );
    if (ok) {
      onClose();
      onSaved();
    }
  };

  return (
    <FormDialog
      open={network !== null}
      onOpenChange={(open) => (open ? null : onClose())}
      title="Registrar números do mês"
      description="Copie das estatísticas da rede (no app: Painel profissional, Insights ou Analytics). Pode corrigir depois: o mesmo mês é substituído."
      submitLabel="Salvar números"
      onSubmit={() => void submit()}
      pending={action.pending}
      error={action.error}
    >
      <FormGrid>
        <FormField label="Rede">
          {(id) => (
            <SelectInput<string>
              id={id}
              value={target}
              onChange={setTarget}
              options={networks.active.map((profile) => ({
                value: profile.network,
                label: profile.name,
              }))}
            />
          )}
        </FormField>
        <FormField label="Mês">
          {(id) => (
            <input
              id={id}
              type="month"
              className={INPUT_CLASS}
              value={month}
              onChange={(event) => setMonth(event.target.value)}
            />
          )}
        </FormField>
        <FormField label="Seguidores no fim do mês">
          {(id) => (
            <input
              id={id}
              inputMode="numeric"
              className={INPUT_CLASS}
              value={form.followers}
              onChange={(event) => setForm({ ...form, followers: event.target.value })}
            />
          )}
        </FormField>
        <FormField label="Alcance no mês" hint="Pessoas diferentes que viram os posts.">
          {(id) => (
            <input
              id={id}
              inputMode="numeric"
              className={INPUT_CLASS}
              value={form.reach}
              onChange={(event) => setForm({ ...form, reach: event.target.value })}
            />
          )}
        </FormField>
        <FormField
          label="Interações no mês"
          hint="Curtidas, comentários, compartilhamentos e salvamentos somados."
        >
          {(id) => (
            <input
              id={id}
              inputMode="numeric"
              className={INPUT_CLASS}
              value={form.engagement}
              onChange={(event) => setForm({ ...form, engagement: event.target.value })}
            />
          )}
        </FormField>
      </FormGrid>
    </FormDialog>
  );
}

// --- Envio de mídia -----------------------------------------------------------------------

export function MediaUploadDialog({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const action = useAction();
  useEffect(() => {
    if (!open) return;
    setFile(null);
    setTitle('');
    action.setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const submit = async () => {
    if (!file) return action.setError('Escolha o arquivo.');
    if (file.size > MAX_SOCIAL_MEDIA_BYTES) return action.setError('O arquivo passa de 25 MB.');
    const body = new FormData();
    body.set('file', file);
    if (title.trim()) body.set('title', title.trim());
    const ok = await action.run(() => uploadSocialMedia(body));
    if (ok) {
      onClose();
      onSaved();
    }
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => (next ? null : onClose())}
      title="Enviar mídia"
      description="Imagens, vídeos curtos e PDFs (carrossel do LinkedIn) para usar nos posts."
      submitLabel="Guardar na biblioteca"
      onSubmit={() => void submit()}
      pending={action.pending}
      error={action.error}
    >
      <label
        className={cn(
          'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border px-4 py-6 text-center transition-colors hover:bg-muted/40',
          file && 'border-[#0a7d52] dark:border-verde-pulso',
        )}
      >
        <FileUp aria-hidden="true" className="size-5 text-muted-foreground" />
        <span className="text-label font-semibold">{file ? file.name : 'Escolher arquivo'}</span>
        <span className="text-xs text-muted-foreground">
          {file
            ? `${formatBytes(file.size)} · clique para trocar`
            : 'JPG, PNG, WEBP, GIF, MP4, MOV, WEBM ou PDF, até 25 MB'}
        </span>
        <input
          type="file"
          className="sr-only"
          aria-label="Arquivo da mídia"
          accept=".jpg,.jpeg,.png,.webp,.gif,.mp4,.mov,.webm,.pdf"
          onChange={(event) => {
            const picked = event.target.files?.[0] ?? null;
            setFile(picked);
            if (picked && !title) setTitle(picked.name.replace(/\.[^.]+$/, ''));
          }}
        />
      </label>
      <FormField label="Nome na biblioteca">
        {(id) => (
          <input
            id={id}
            className={INPUT_CLASS}
            maxLength={200}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        )}
      </FormField>
    </FormDialog>
  );
}

// --- Ideias com IA ------------------------------------------------------------------------

export function AiIdeasDialog({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const registry = useNetworks();
  const [networks, setNetworks] = useState<string[]>([]);
  const [topic, setTopic] = useState('');
  const [ideas, setIdeas] = useState<SocialAiSuggestion['ideas']>([]);
  const [saved, setSaved] = useState<Set<number>>(new Set());
  const [pending, setPending] = useState(false);
  const action = useAction();

  useEffect(() => {
    if (!open) return;
    setNetworks(registry.active.slice(0, 1).map((profile) => profile.network));
    setIdeas([]);
    setSaved(new Set());
    action.setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const generate = async () => {
    setPending(true);
    action.setError('');
    try {
      const response = await suggestSocial({ kind: 'IDEAS', networks, topic });
      setIdeas(response.data.ideas);
      setSaved(new Set());
    } catch (error) {
      action.setError(error instanceof Error ? error.message : 'A IA não respondeu agora.');
    } finally {
      setPending(false);
    }
  };

  const keep = async (index: number) => {
    const idea = ideas[index];
    if (!idea) return;
    const ok = await action.run(() =>
      createSocialPost({
        title: idea.title,
        networks,
        format: idea.format,
        pillar: idea.pillar,
        status: 'IDEA',
        notes: idea.angle,
      }),
    );
    if (ok) {
      setSaved((current) => new Set(current).add(index));
      onSaved();
    }
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => (next ? null : onClose())}
      title="Ideias de pauta com IA"
      description="A IA sugere pautas no tom da MOVIVO. Guarde as que fizerem sentido no banco de ideias."
      submitLabel="Fechar"
      onSubmit={onClose}
      pending={false}
      error={action.error}
      wide
    >
      <CheckboxCards<string>
        legend="Para quais redes"
        options={registry.active.map((profile) => ({
          value: profile.network,
          label: profile.name,
        }))}
        selected={networks}
        onChange={setNetworks}
      />
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          aria-label="Tema ou foco das ideias (opcional)"
          className={INPUT_CLASS}
          placeholder="Tema ou foco (opcional). Ex.: lançamento, corrida, Black Friday"
          maxLength={500}
          value={topic}
          onChange={(event) => setTopic(event.target.value)}
        />
        <Button
          type="button"
          className="h-11 shrink-0"
          disabled={pending || networks.length === 0}
          onClick={() => void generate()}
        >
          {pending ? (
            <Loader2 aria-hidden="true" className="animate-spin" />
          ) : (
            <Sparkles aria-hidden="true" />
          )}
          {ideas.length ? 'Gerar outras' : 'Gerar ideias'}
        </Button>
      </div>
      {ideas.length ? (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {ideas.map((idea, index) => (
            <li
              key={`${idea.title}-${index}`}
              className="flex items-start justify-between gap-3 p-3"
            >
              <div className="min-w-0">
                <p className="text-label font-semibold">{idea.title}</p>
                {idea.angle ? <p className="text-xs text-muted-foreground">{idea.angle}</p> : null}
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {POST_FORMAT_LABELS[idea.format]} · {CONTENT_PILLAR_LABELS[idea.pillar]}
                </p>
              </div>
              <Button
                type="button"
                variant={saved.has(index) ? 'ghost' : 'outline'}
                className="h-8 shrink-0 text-xs"
                disabled={saved.has(index) || action.pending}
                onClick={() => void keep(index)}
              >
                {saved.has(index) ? (
                  'Guardada'
                ) : (
                  <>
                    <Plus aria-hidden="true" /> Guardar
                  </>
                )}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </FormDialog>
  );
}
