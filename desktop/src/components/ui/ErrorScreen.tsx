import {useTranslation} from 'react-i18next';
import {AlertCircle, Home, RefreshCw} from '../../lib/icons';
import {reloadApp} from '../../lib/reload';
import {ReportButton} from './ReportButton';

/** Premium crash screen shown by the ErrorBoundary. Dark, accent-lit glass,
 *  with retry / reload / home actions and a foldaway technical detail. */
export function ErrorScreen({
                                error,
                                onRetry,
                                fullscreen = false,
                            }: {
    error?: Error | null;
    onRetry?: () => void;
    fullscreen?: boolean;
}) {
    const {t} = useTranslation();
    const message = error?.message || String(error ?? '');

    return (
        <div
            data-ui="error-state"
            className={`relative flex items-center justify-center overflow-hidden p-6 ${
                fullscreen ? 'h-screen' : 'min-h-full'
            }`}
            style={{background: fullscreen ? 'var(--bg-primary, rgb(var(--paper)))' : undefined}}
        >
            {/* atmosphere — two soft accent orbs */}
            <div aria-hidden className="absolute inset-0 pointer-events-none overflow-hidden">
                <div
                    className="absolute -top-[20%] left-[12%] w-[55vw] h-[55vw] rounded-full"
                    style={{
                        background: 'radial-gradient(circle, var(--color-accent), transparent 62%)',
                        opacity: 0.14,
                    }}
                />
                <div
                    className="absolute -bottom-[24%] right-[8%] w-[48vw] h-[48vw] rounded-full"
                    style={{
                        background: 'radial-gradient(circle, var(--color-accent), transparent 62%)',
                        opacity: 0.08,
                    }}
                />
            </div>

            <div className="relative z-10 w-full max-w-[460px]">
                <div className="relative overflow-hidden rounded-[2rem] bg-[var(--surface-panel)] p-8 text-center">

                    {/* emblem */}
                    <div className="relative mx-auto mb-6 flex h-20 w-20 items-center justify-center">
            <span
                aria-hidden
                className="absolute inset-0 rounded-full animate-ping"
                style={{background: 'var(--color-accent-glow)', animationDuration: '2.4s'}}
            />
                        <span
                            className="relative flex h-20 w-20 items-center justify-center rounded-[26px]"
                            style={{
                                color: 'var(--color-accent)',
                                background: 'var(--color-accent-glow)',
                            }}
                        >
              <AlertCircle size={34} strokeWidth={1.8}/>
            </span>
                    </div>

                    <h1
                        className="text-[26px] font-black tracking-tight leading-tight"
                        style={{
                            backgroundImage:
                                'linear-gradient(100deg, rgb(var(--ink)) 0%, rgb(var(--ink)) 40%, var(--color-accent) 100%)',
                            WebkitBackgroundClip: 'text',
                            backgroundClip: 'text',
                            color: 'transparent',
                        }}
                    >
                        {t('errors.title', 'Что-то пошло не так')}
                    </h1>
                    <p className="mt-2.5 text-[13.5px] leading-relaxed text-ink-45">
                        {t(
                            'errors.subtitle',
                            'Произошёл сбой при отрисовке. Можно попробовать снова или перезагрузить.',
                        )}
                    </p>

                    {message && (
                        <details className="group mt-5 text-left">
                            <summary
                                className="cursor-pointer list-none text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-30 transition-colors hover:text-ink-55">
                                <span className="text-[var(--color-accent)]">▸</span>{' '}
                                {t('errors.details', 'Подробности')}
                            </summary>
                            <pre
                                className="mt-2 max-h-40 overflow-auto rounded-xl bg-[var(--surface-ctrl)] p-3 text-[11px] leading-relaxed text-red-300/80 whitespace-pre-wrap break-words">
                {message}
              </pre>
                        </details>
                    )}

                    <div className="mt-7 flex flex-col gap-2.5">
                        {onRetry && (
                            <button
                                type="button"
                                onClick={onRetry}
                                className="group relative flex h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-2xl bg-accent hover:bg-accent-hover text-sm font-bold text-accent-contrast transition-[background-color,transform] duration-200 active:scale-[0.98] cursor-pointer"
                            >
                                <RefreshCw size={16} strokeWidth={2.2}/>
                                {t('errors.retry', 'Попробовать снова')}
                            </button>
                        )}
                        <div className="flex gap-2.5">
                            <button
                                type="button"
                                onClick={() => void reloadApp()}
                                className="flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-[var(--surface-ctrl)] text-[13px] font-semibold text-ink-70 transition-colors hover:bg-[var(--surface-ctrl-hi)] hover:text-ink-90 active:scale-[0.97] cursor-pointer"
                            >
                                <RefreshCw size={14}/>
                                {t('errors.reload', 'Перезагрузить')}
                            </button>
                            <button
                                type="button"
                                onClick={() => void reloadApp('/')}
                                className="flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-[var(--surface-ctrl)] text-[13px] font-semibold text-ink-70 transition-colors hover:bg-[var(--surface-ctrl-hi)] hover:text-ink-90 active:scale-[0.97] cursor-pointer"
                            >
                                <Home size={14}/>
                                {t('errors.home', 'На главную')}
                            </button>
                        </div>
                        <ReportButton trigger="render"/>
                    </div>
                </div>
            </div>
        </div>
    );
}
