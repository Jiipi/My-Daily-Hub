import { cn } from '@/lib/cn';
import { SOCIAL_PLATFORMS } from '../../../shared/social-platforms';
import type { SocialPlatformId } from '../../../shared/types';

export function PlatformIcon({
  platform,
  className = 'size-4'
}: {
  platform: SocialPlatformId;
  className?: string;
}) {
  switch (platform) {
    case 'youtube':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
          <path d="M21.6 7.2a2.7 2.7 0 0 0-1.9-1.9C18 4.8 12 4.8 12 4.8s-6 0-7.7.5a2.7 2.7 0 0 0-1.9 1.9C2 8.9 2 12 2 12s0 3.1.4 4.8a2.7 2.7 0 0 0 1.9 1.9c1.7.5 7.7.5 7.7.5s6 0 7.7-.5a2.7 2.7 0 0 0 1.9-1.9c.4-1.7.4-4.8.4-4.8s0-3.1-.4-4.8ZM10 15.2V8.8l5.2 3.2-5.2 3.2Z" />
        </svg>
      );
    case 'tiktok':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
          <path d="M16.7 5.4A4.6 4.6 0 0 1 15.4 2h-3.1v13.2a2.5 2.5 0 1 1-1.8-2.4V9.6a5.6 5.6 0 1 0 4.9 5.6V8.8a7.6 7.6 0 0 0 4.6 1.5V7.3a4.6 4.6 0 0 1-3.3-1.9Z" />
        </svg>
      );
    case 'facebook':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
          <path d="M13.5 21v-7.7h2.6l.4-3h-3V8.4c0-.9.3-1.5 1.5-1.5h1.6V4.2c-.3 0-1.2-.1-2.4-.1-2.3 0-3.9 1.4-3.9 4v2.2H7.7v3h2.6V21h3.2Z" />
        </svg>
      );
    case 'instagram':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className={className}>
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'discord':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
          <path d="M19.3 5.4a16.4 16.4 0 0 0-4.1-1.3l-.5 1a15 15 0 0 0-5.4 0l-.5-1a16.4 16.4 0 0 0-4.1 1.3C2.1 9.3 1.4 13.1 1.7 16.8a16.6 16.6 0 0 0 5 2.5l1.1-1.7a10.6 10.6 0 0 1-1.7-.8l.4-.3a11.7 11.7 0 0 0 11 0l.4.3c-.5.3-1.1.6-1.7.8l1.1 1.7a16.6 16.6 0 0 0 5-2.5c.4-4.3-.7-8.1-3-11.4ZM8.7 14.5c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Zm6.6 0c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Z" />
        </svg>
      );
    case 'threads':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className={className}>
          <path d="M19 12a7 7 0 1 0-2.5 5.4c1.3-1 2.2-2.6 2.2-4.7 0-2.6-1.8-4.2-4.6-4.2-2.2 0-3.7 1.1-3.7 2.8 0 1.4 1 2.4 2.6 2.4 1.8 0 3.1-1.1 3.1-3.1 0-2.2-1.3-3.6-3.7-3.6-2.4 0-4.4 1.7-4.4 5 0 3.2 2 5 4.9 5 1.8 0 3.2-.5 4.2-1.3" />
        </svg>
      );
    case 'linkedin':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
          <path d="M5.5 8.5A1.9 1.9 0 1 1 5.5 4.7a1.9 1.9 0 0 1 0 3.8ZM3.8 10h3.4v10H3.8V10Zm5.6 0h3.2v1.4h.1c.5-.9 1.6-1.8 3.3-1.8 3.5 0 4.2 2.3 4.2 5.3V20h-3.4v-4.5c0-1.1 0-2.5-1.5-2.5s-1.8 1.2-1.8 2.4V20H9.4V10Z" />
        </svg>
      );
    case 'reddit':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
          <path d="M20.5 12.2a2.2 2.2 0 0 0-3.7-1.5 10.6 10.6 0 0 0-4.3-1.1l.8-3.6 2.6.6a1.6 1.6 0 1 0 .2-1l-3.2-.7a.5.5 0 0 0-.6.4l-.9 4.2a10.6 10.6 0 0 0-4.4 1.1 2.2 2.2 0 1 0-2.4 3.5c0 .3-.1.6-.1.9 0 3.1 3.4 5.6 7.5 5.6s7.5-2.5 7.5-5.6c0-.3 0-.6-.1-.9.7-.4 1.1-1.1 1.1-1.9ZM8.8 13.7a1.3 1.3 0 1 1 2.6 0 1.3 1.3 0 0 1-2.6 0Zm6.4 3.3c-.9.8-2.1 1.1-3.2 1.1s-2.3-.3-3.2-1.1a.5.5 0 0 1 .7-.7c.6.5 1.5.8 2.5.8s1.9-.3 2.5-.8a.5.5 0 0 1 .7.7Zm-.1-2a1.3 1.3 0 1 1 0-2.6 1.3 1.3 0 0 1 0 2.6Z" />
        </svg>
      );
    case 'github':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
          <path d="M12 2.3a9.8 9.8 0 0 0-3.1 19.1c.5.1.7-.2.7-.5v-1.8c-2.8.6-3.4-1.2-3.4-1.2-.5-1.1-1.1-1.4-1.1-1.4-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.5 2.3 1.1 2.9.8.1-.6.3-1.1.6-1.3-2.2-.3-4.6-1.1-4.6-5 0-1.1.4-2 1-2.7-.1-.2-.4-1.3.1-2.7 0 0 .8-.3 2.7 1a9.4 9.4 0 0 1 5 0c1.9-1.3 2.7-1 2.7-1 .5 1.4.2 2.5.1 2.7.6.7 1 1.6 1 2.7 0 3.9-2.4 4.7-4.6 5 .4.3.7 1 .7 1.9v2.8c0 .3.2.6.7.5A9.8 9.8 0 0 0 12 2.3Z" />
        </svg>
      );
    case 'pinterest':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
          <path d="M12.2 2.5C6.8 2.5 4 6.2 4 9.5c0 2 .8 3.8 2.5 4.5.3.1.5 0 .6-.3l.3-1.1c.1-.3 0-.5-.2-.8-.5-.6-.8-1.4-.8-2.4 0-3.1 2.3-5.8 6-5.8 3.3 0 5.1 2 5.1 4.7 0 3.5-1.6 6.5-3.9 6.5-1.3 0-2.2-1.1-1.9-2.4.4-1.5 1.1-3.1 1.1-4.2 0-1-.5-1.8-1.6-1.8-1.3 0-2.3 1.3-2.3 3 0 1.1.4 1.8.4 1.8l-1.5 6.4c-.4 1.8-.1 4.1 0 4.3.1.1.2.1.3 0 .1-.2 1.6-2 2.1-3.8l.8-3.1c.4.8 1.6 1.5 2.8 1.5 3.7 0 6.2-3.4 6.2-7.9 0-3.4-2.9-6.6-7.3-6.6Z" />
        </svg>
      );
  }
}

export function PlatformPill({
  platform,
  size = 'sm',
  className
}: {
  platform: SocialPlatformId;
  size?: 'xs' | 'sm';
  className?: string;
}) {
  const meta = SOCIAL_PLATFORMS[platform];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border font-medium whitespace-nowrap',
        size === 'xs' ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-[11px]',
        meta.badgeClass,
        className
      )}
    >
      <PlatformIcon platform={platform} className={size === 'xs' ? 'size-3' : 'size-3.5'} />
      <span>{meta.label}</span>
    </span>
  );
}
