import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { AuthBackdrop } from '../components/auth/AuthBackdrop';
import { BrandMark } from '../components/auth/BrandMark';
import { OfflineEntryCard } from '../components/auth/OfflineEntryCard';
import { oauthErrorText } from '../components/auth/oauth-error';
import { QrLinkSheet } from '../components/auth/QrLinkSheet';
import { KeychainCard } from '../components/chat/relogin/KeychainCard';
import {
  AlertCircle,
  Check,
  ChevronRight,
  ClipboardCopy,
  ExternalLink,
  RefreshCw,
  Smartphone,
} from '../lib/icons';
import { useIsMobileLayout } from '../lib/mobile-layout';
import { usePerfMode } from '../lib/perf';
import { queryClient } from '../lib/query-client';
import { useOAuthFlow } from '../lib/use-oauth-flow';
import '../mobile.css';
import { useAppStatusStore } from '../stores/app-status';
import { useAuthStore } from '../stores/auth';

export function Login() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const perf = usePerfMode();
  const isMobile = useIsMobileLayout();
  const setSession = useAuthStore((s) => s.setSession);
  const fetchUser = useAuthStore((s) => s.fetchUser);
  const setOfflineBypass = useAppStatusStore((s) => s.setOfflineBypass);
  const [copied, setCopied] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    },
    [],
  );

  const handleEnterOffline = () => {
    setOfflineBypass(true);
    navigate('/offline', { replace: true });
  };

  const onLoginSuccess = async (sessionId: string) => {
    await setSession(sessionId);
    await fetchUser();
    queryClient.invalidateQueries();
  };

  const {
    startLogin,
    retry,
    reopen,
    authUrl,
    isPolling,
    step,
    error,
    browserFailed,
    callbackSlow,
    keychain,
    checking,
    cancel,
  } = useOAuthFlow(onLoginSuccess);

  const handleLogin = async () => {
    try {
      await startLogin();
    } catch (e) {
      console.error('Login failed:', e);
    }
  };

  const errorText = error ? oauthErrorText(error, t) : null;

  const stepLabel = checking
    ? t('auth.checking')
    : step === 'token'
      ? t('auth.stepToken')
      : step === 'extract'
        ? t('auth.stepProfile')
        : step === 'finalizing'
          ? t('auth.stepSession')
          : t('auth.stepWaiting');

  return (
    <div
      data-ui="page"
      data-page="login"
      data-mobile={isMobile ? '1' : undefined}
      className="min-h-[100dvh] md:h-screen flex items-center justify-center relative overflow-x-hidden overflow-y-auto px-3 py-4"
    >
      <AuthBackdrop />

      <div
        className="relative z-10 w-full max-w-[400px] min-w-0 sm:mx-4"
        style={{ isolation: 'isolate' }}
      >
        <div className="relative overflow-hidden rounded-[16px] bg-[var(--surface-panel)] px-5 sm:px-8 pt-7 sm:pt-9 pb-6 sm:pb-7">
          <BrandMark subtitle={isPolling ? t('auth.signingIn') : t('auth.tagline')} />

          <div className="mt-7 sm:mt-8">
            {keychain ? (
              <KeychainCard
                reason={keychain}
                onResolved={() => void handleLogin()}
                onSkip={() => void startLogin(true)}
              />
            ) : errorText ? (
              <div className="flex flex-col items-stretch gap-4">
                <div className="flex flex-col items-center gap-3 rounded-[12px] bg-red-500/[0.08] px-5 py-5 text-center">
                  <div className="flex size-11 items-center justify-center rounded-full bg-red-500/15">
                    <AlertCircle size={20} className="text-red-400" strokeWidth={1.8} />
                  </div>
                  <div>
                    <p className="text-[14px] font-semibold text-ink-90">{errorText.title}</p>
                    <p className="mt-1 text-[12px] leading-snug text-ink-45 break-words">
                      {errorText.desc}
                    </p>
                  </div>
                </div>
                <PrimaryButton onClick={retry} idle={perf.idleAnim}>
                  <RefreshCw size={15} strokeWidth={2} />
                  {t('auth.retry')}
                </PrimaryButton>
                <OfflineEntryCard onClick={handleEnterOffline} />
              </div>
            ) : isPolling ? (
              <div className="flex flex-col items-center gap-4 py-2">
                <div className="w-10 h-10 rounded-full border-2 border-ink/[0.08] border-t-accent animate-spin" />
                <p className="text-[12px] text-ink-45">{stepLabel}</p>
                {browserFailed && (
                  <p className="max-w-[280px] text-center text-[11.5px] leading-snug text-amber-200/70">
                    {t('auth.browserFailed')}
                  </p>
                )}
                {callbackSlow && !browserFailed && (
                  <>
                    <p className="max-w-[280px] text-center text-[11.5px] leading-snug text-amber-200/70">
                      {t('auth.callbackSlow')}
                    </p>
                    <button
                      type="button"
                      onClick={reopen}
                      className="flex min-h-[44px] items-center gap-1.5 px-3 py-1.5 rounded-[8px] bg-[var(--surface-ctrl)] hover:bg-[var(--surface-ctrl-hi)] text-[11px] text-ink-55 hover:text-ink-75 transition-colors cursor-pointer"
                    >
                      <ExternalLink size={12} />
                      {t('auth.reopenLink')}
                    </button>
                  </>
                )}
                {authUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(authUrl);
                      setCopied(true);
                      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
                      copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
                    }}
                    className="flex min-h-[44px] items-center gap-1.5 px-3 py-1.5 rounded-[8px] bg-[var(--surface-ctrl)] hover:bg-[var(--surface-ctrl-hi)] text-[11px] text-ink-40 hover:text-ink-60 transition-colors cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check size={12} />
                        {t('auth.copied')}
                      </>
                    ) : (
                      <>
                        <ClipboardCopy size={12} />
                        {t('auth.copyLink')}
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={cancel}
                  className="min-h-[44px] px-3 text-[11.5px] text-ink-35 hover:text-ink-65 transition-colors cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
              </div>
            ) : (
              <div className="flex flex-col items-stretch gap-3">
                <PrimaryButton onClick={handleLogin} idle={perf.idleAnim}>
                  {t('auth.signIn')}
                  <ChevronRight size={16} strokeWidth={2.4} />
                </PrimaryButton>
                <button
                  type="button"
                  onClick={() => setQrOpen(true)}
                  className="w-full min-h-[44px] flex items-center justify-center gap-2 py-2.5 rounded-[8px] text-[12.5px] font-medium text-ink-45 hover:text-ink-80 hover:bg-[var(--surface-ctrl)] transition-colors cursor-pointer"
                >
                  <Smartphone size={14} />
                  {t('qrLink.scanQr')}
                </button>

                <div className="my-1 flex items-center gap-3 text-[10px] uppercase tracking-[0.22em] text-ink-25">
                  <div className="h-px flex-1 bg-gradient-to-r from-transparent to-ink/10" />
                  {t('auth.orSeparator')}
                  <div className="h-px flex-1 bg-gradient-to-l from-transparent to-ink/10" />
                </div>

                <OfflineEntryCard onClick={handleEnterOffline} />
              </div>
            )}
          </div>
        </div>
      </div>

      <QrLinkSheet open={qrOpen} onOpenChange={setQrOpen} mode="pull" onSuccess={onLoginSuccess} />
    </div>
  );
}

/** Primary accent CTA with a sweeping shine. */
function PrimaryButton({
  onClick,
  idle,
  children,
}: {
  onClick: () => void;
  idle: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group relative w-full h-12 overflow-hidden rounded-2xl bg-accent hover:bg-accent-hover text-sm font-bold text-accent-contrast cursor-pointer transition-[background-color,transform] duration-200 ease-[var(--ease-apple)] active:scale-[0.98]"
    >
      {idle && (
        <span
          aria-hidden
          className="auth-anim absolute inset-y-0 left-0 w-1/3"
          style={{
            background: 'linear-gradient(90deg, transparent, rgb(var(--ink) / 0.35), transparent)',
            animation: 'auth-shine 4.5s ease-in-out infinite',
          }}
        />
      )}
      <span className="relative flex items-center justify-center gap-2">{children}</span>
    </button>
  );
}
