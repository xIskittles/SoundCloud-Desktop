import { memo, useState } from 'react';
import { proxiedAssetUrl } from '../../lib/asset-url';

function bannerSrc(url: string) {
  return proxiedAssetUrl(url.replace(/-original\.(\w+)$/, '-t2480x520.$1'));
}

function ProfileBannerImpl({ url }: { url: string }) {
  const [state, setState] = useState<'loading' | 'shown' | 'failed'>('loading');
  const src = bannerSrc(url);
  if (!src || state === 'failed') return null;
  const shown = state === 'shown';
  return (
    <div
      data-ui="user-banner"
      className="relative w-full aspect-[2480/520] max-h-[280px] -mb-12 @lg:-mb-16 overflow-hidden rounded-t-3xl pointer-events-none"
    >
      <img
        src={src}
        alt=""
        draggable={false}
        decoding="async"
        onLoad={() => setState('shown')}
        onError={() => setState('failed')}
        className="absolute inset-0 w-full h-full object-cover transition-opacity duration-500"
        style={{ opacity: shown ? 1 : 0 }}
      />
      <div
        aria-hidden
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(to bottom, transparent 25%, rgb(var(--surface) / 0.65) 72%, rgb(var(--surface)) 100%)',
        }}
      />
    </div>
  );
}

export const ProfileBanner = memo(ProfileBannerImpl);
