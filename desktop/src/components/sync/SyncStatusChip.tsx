import React from 'react';
import { AlertCircle, Check, Clock, Lock, RefreshCw } from '../../lib/icons';
import { usePerfMode } from '../../lib/perf';
import { type SyncState, type SyncStatus, syncStateOf, useSyncStatus } from '../../lib/sync-status';
import { useSyncCopy } from './useSyncCopy';

const TONE: Record<SyncState, string> = {
  synced: 'bg-emerald-400/[0.12] text-emerald-200/85',
  syncing: 'bg-accent/[0.14] text-ink-80',
  delayed: 'bg-amber-400/[0.14] text-amber-100/90',
  failed: 'bg-rose-400/[0.14] text-rose-200/90',
  dead: 'bg-rose-400/[0.18] text-rose-100/95',
  relogin: 'bg-amber-400/[0.18] text-amber-100/95',
};

const BADGE =
  'inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-[10.5px] font-medium tabular-nums transition-colors duration-300';

function StateIcon({ state }: { state: SyncState }) {
  const perf = usePerfMode();
  if (state === 'synced') return <Check size={11} className="shrink-0" />;
  if (state === 'delayed') return <Clock size={11} className="shrink-0" />;
  if (state === 'relogin') return <Lock size={11} className="shrink-0" />;
  if (state === 'failed' || state === 'dead') return <AlertCircle size={11} className="shrink-0" />;
  return (
    <RefreshCw
      size={11}
      className={`shrink-0 ${perf.idleAnim ? 'animate-spin [animation-duration:2.4s]' : ''}`}
    />
  );
}

export const SyncStatusBadge = React.memo(function SyncStatusBadge({
  status,
  withAction = true,
  className = '',
}: {
  status: SyncStatus;
  withAction?: boolean;
  className?: string;
}) {
  const { state, label, hint, action } = useSyncCopy(status);

  if (withAction && action) {
    return (
      <button
        type="button"
        title={hint}
        onClick={action.run}
        disabled={action.disabled}
        className={`${BADGE} ${TONE[state]} cursor-pointer enabled:hover:brightness-110 disabled:cursor-default disabled:opacity-60 ${className}`}
      >
        <StateIcon state={state} />
        <span className="truncate">{label}</span>
        <span className="shrink-0 border-l border-ink/15 pl-1.5 font-semibold">{action.label}</span>
      </button>
    );
  }

  return (
    <span title={hint} className={`${BADGE} ${TONE[state]} ${className}`}>
      <StateIcon state={state} />
      <span className="truncate">{label}</span>
    </span>
  );
});

export const SyncStatusChip = React.memo(function SyncStatusChip({
  enabled = true,
  quietWhenSynced = false,
  className,
}: {
  enabled?: boolean;
  quietWhenSynced?: boolean;
  className?: string;
}) {
  const { data } = useSyncStatus({ enabled });
  const quiet = !data || (quietWhenSynced && syncStateOf(data) === 'synced');
  return quiet ? null : (
    <SyncStatusBadge status={data} withAction={enabled} className={className} />
  );
});
