import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useShallow } from 'zustand/shallow';
import {
  Check,
  Cloud,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  RotateCcw,
} from '../../../lib/icons';
import { ensureSyncRuntimeStarted, triggerManualSync } from '../../../lib/sync/bindings';
import { isSyncConfigured, type SyncConnectionStatus } from '../../../lib/sync/types';
import { useSyncStore } from '../../../stores/sync';
import { Card, Row, Toggle } from '../primitives';

const STATUS_LABEL_KEYS: Record<SyncConnectionStatus, string> = {
  disabled: 'sync.cloud.stateDisabled',
  idle: 'sync.cloud.stateIdle',
  connecting: 'sync.cloud.stateConnecting',
  synced: 'sync.cloud.stateSynced',
  syncing: 'sync.cloud.stateSyncing',
  offline: 'sync.cloud.stateOffline',
  error: 'sync.cloud.stateError',
};

const INPUT_CLASS =
  'h-9 w-full min-w-0 rounded-[8px] bg-[var(--set-well)] px-3 text-[12.5px] text-ink placeholder:text-ink-30 outline-none transition-colors focus:bg-[var(--set-well-hi)]';

export function SyncCard() {
  const { t, i18n } = useTranslation();
  const {
    config,
    outboxCount,
    status,
    lastSyncedAt,
    lastError,
    setConfig,
    generateNewSyncKey,
    resetWatermarks,
  } = useSyncStore(
    useShallow((s) => ({
      config: s.config,
      outboxCount: s.activeUserUrn
        ? s.outbox.filter((m) => m.row.user_urn === s.activeUserUrn).length
        : s.outbox.length,
      status: s.status,
      lastSyncedAt: s.lastSyncedAt,
      lastError: s.lastError,
      setConfig: s.setConfig,
      generateNewSyncKey: s.generateNewSyncKey,
      resetWatermarks: s.resetWatermarks,
    })),
  );

  const [draftUrl, setDraftUrl] = useState(config.supabaseUrl);
  const [draftAnonKey, setDraftAnonKey] = useState(config.supabaseAnonKey);
  const [draftSyncKey, setDraftSyncKey] = useState(config.syncKey);
  const [draftDeviceName, setDraftDeviceName] = useState(config.deviceName);
  const [showAnonKey, setShowAnonKey] = useState(false);
  const [showSyncKey, setShowSyncKey] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [syncingNow, setSyncingNow] = useState(false);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    ensureSyncRuntimeStarted();
    return () => {
      if (copiedTimerRef.current !== null) {
        clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    setDraftUrl(config.supabaseUrl);
  }, [config.supabaseUrl]);

  useEffect(() => {
    setDraftAnonKey(config.supabaseAnonKey);
  }, [config.supabaseAnonKey]);

  useEffect(() => {
    setDraftSyncKey(config.syncKey);
  }, [config.syncKey]);

  useEffect(() => {
    setDraftDeviceName(config.deviceName);
  }, [config.deviceName]);

  const normalizedDraft = {
    supabaseUrl: draftUrl.trim(),
    supabaseAnonKey: draftAnonKey.trim(),
    syncKey: draftSyncKey.trim(),
    deviceName: draftDeviceName.trim() || config.deviceName,
  };

  const hasPendingEdits =
    normalizedDraft.supabaseUrl !== config.supabaseUrl ||
    normalizedDraft.supabaseAnonKey !== config.supabaseAnonKey ||
    normalizedDraft.syncKey !== config.syncKey ||
    normalizedDraft.deviceName !== config.deviceName;

  const commitDrafts = () => {
    if (!hasPendingEdits) return config;
    setConfig(normalizedDraft);
    setDraftUrl(normalizedDraft.supabaseUrl);
    setDraftAnonKey(normalizedDraft.supabaseAnonKey);
    setDraftSyncKey(normalizedDraft.syncKey);
    setDraftDeviceName(normalizedDraft.deviceName);
    return { ...config, ...normalizedDraft };
  };

  const handleFieldKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.currentTarget.blur();
      commitDrafts();
    }
  };

  const configured = isSyncConfigured({
    supabaseUrl: normalizedDraft.supabaseUrl,
    supabaseAnonKey: normalizedDraft.supabaseAnonKey,
    syncKey: normalizedDraft.syncKey,
  });

  const handleCopySyncKey = async () => {
    const keyToCopy = normalizedDraft.syncKey || config.syncKey;
    if (!keyToCopy) return;
    try {
      await navigator.clipboard.writeText(keyToCopy);
      setCopiedKey(true);
      toast.success(t('sync.cloud.copied'));
      if (copiedTimerRef.current !== null) {
        clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = setTimeout(() => {
        copiedTimerRef.current = null;
        setCopiedKey(false);
      }, 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const handleGenerateKey = () => {
    commitDrafts();
    const nextKey = generateNewSyncKey();
    setDraftSyncKey(nextKey);
  };

  const handleToggleEnabled = () => {
    const latest = commitDrafts();
    setConfig({ enabled: !latest.enabled });
  };

  const handleSyncNow = async () => {
    const latest = commitDrafts();
    if (!isSyncConfigured(latest) || !latest.enabled || syncingNow) return;
    setSyncingNow(true);
    try {
      await triggerManualSync();
    } finally {
      setSyncingNow(false);
    }
  };

  const handleFullResync = async () => {
    resetWatermarks();
    await handleSyncNow();
  };

  const statusToneClass =
    status === 'synced'
      ? 'text-ok'
      : status === 'error'
        ? 'text-bad'
        : status === 'syncing' || status === 'connecting'
          ? 'text-[var(--color-accent)]'
          : 'text-ink-60';

  const lastSyncedLabel = lastSyncedAt
    ? t('sync.cloud.lastSynced', {
        time: new Intl.DateTimeFormat(i18n.language, {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }).format(new Date(lastSyncedAt)),
      })
    : t('sync.cloud.neverSynced');

  const statusDesc = !isSyncConfigured(config)
    ? t('sync.cloud.notConfigured')
    : lastError && status === 'error'
      ? lastError
      : lastSyncedLabel;

  return (
    <Card
      title={t('sync.cloud.title')}
      desc={t('sync.cloud.desc')}
      icon={<Cloud size={17} />}
      action={<span className={`set-chip ${statusToneClass}`}>{t(STATUS_LABEL_KEYS[status])}</span>}
    >
      <Row title={t('sync.cloud.enabled')} desc={t('sync.cloud.enabledDesc')}>
        <Toggle
          checked={config.enabled}
          label={t('sync.cloud.enabled')}
          onChange={handleToggleEnabled}
        />
      </Row>

      <Row title={t('sync.cloud.url')} desc={t('sync.cloud.urlDesc')} stacked>
        <input
          type="url"
          value={draftUrl}
          onChange={(e) => setDraftUrl(e.target.value)}
          onBlur={commitDrafts}
          onKeyDown={handleFieldKeyDown}
          placeholder={t('sync.cloud.urlPlaceholder')}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          className={`${INPUT_CLASS} font-mono`}
        />
      </Row>

      <Row title={t('sync.cloud.anonKey')} desc={t('sync.cloud.anonKeyDesc')} stacked>
        <div className="flex w-full min-w-0 items-center gap-2">
          <input
            type={showAnonKey ? 'text' : 'password'}
            value={draftAnonKey}
            onChange={(e) => setDraftAnonKey(e.target.value)}
            onBlur={commitDrafts}
            onKeyDown={handleFieldKeyDown}
            placeholder={t('sync.cloud.anonKeyPlaceholder')}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            className={`${INPUT_CLASS} flex-1 font-mono`}
          />
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setShowAnonKey((v) => !v)}
            aria-label={showAnonKey ? t('sync.cloud.hide') : t('sync.cloud.show')}
            className="set-btn"
          >
            {showAnonKey ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
        </div>
      </Row>

      <Row title={t('sync.cloud.syncKey')} desc={t('sync.cloud.syncKeyDesc')} stacked>
        <div className="flex w-full min-w-0 flex-wrap items-center gap-2">
          <input
            type={showSyncKey ? 'text' : 'password'}
            value={draftSyncKey}
            onChange={(e) => setDraftSyncKey(e.target.value)}
            onBlur={commitDrafts}
            onKeyDown={handleFieldKeyDown}
            placeholder={t('sync.cloud.syncKeyPlaceholder')}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            className={`${INPUT_CLASS} min-w-[180px] flex-1 font-mono`}
          />
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setShowSyncKey((v) => !v)}
            aria-label={showSyncKey ? t('sync.cloud.hide') : t('sync.cloud.show')}
            className="set-btn"
          >
            {showSyncKey ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => void handleCopySyncKey()}
            disabled={!normalizedDraft.syncKey}
            className="set-btn"
          >
            {copiedKey ? <Check size={13} /> : <Copy size={13} />}
            {t('sync.cloud.copy')}
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleGenerateKey}
            className="set-btn"
          >
            <KeyRound size={13} />
            {t('sync.cloud.generate')}
          </button>
        </div>
      </Row>

      <Row title={t('sync.cloud.deviceName')} desc={t('sync.cloud.deviceNameDesc')}>
        <input
          type="text"
          value={draftDeviceName}
          onChange={(e) => setDraftDeviceName(e.target.value)}
          onBlur={commitDrafts}
          onKeyDown={handleFieldKeyDown}
          placeholder={t('sync.cloud.deviceNamePlaceholder')}
          className={`${INPUT_CLASS} w-44`}
        />
      </Row>

      <Row
        title={t('sync.cloud.status')}
        desc={statusDesc}
        value={
          outboxCount > 0 ? (
            <span className="set-chip tabular-nums">
              {t('sync.cloud.outboxCount', { count: outboxCount })}
            </span>
          ) : undefined
        }
      >
        {hasPendingEdits && (
          <button type="button" onClick={() => commitDrafts()} className="set-btn">
            {t('local.save')}
          </button>
        )}
        <button
          type="button"
          onClick={() => void handleFullResync()}
          disabled={!configured || !config.enabled || syncingNow}
          className="set-btn"
        >
          <RotateCcw size={13} />
          {t('sync.cloud.resetWatermarks')}
        </button>
        <button
          type="button"
          onClick={() => void handleSyncNow()}
          disabled={!configured || !config.enabled || syncingNow}
          data-tone="accent"
          className="set-btn"
        >
          <RefreshCw size={13} className={syncingNow ? 'animate-spin' : undefined} />
          {t('sync.cloud.syncNow')}
        </button>
      </Row>
    </Card>
  );
}
