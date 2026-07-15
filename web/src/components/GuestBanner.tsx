import { useI18n, type MessageKey } from '../i18n';

/** "Read-only preview" notice shown on every page while browsing as a guest. */
export function GuestBanner({ body = 'guestBannerBody' }: { body?: MessageKey }) {
  const { t } = useI18n();
  return (
    <div className="guest-banner">
      <span className="icon" aria-hidden="true">
        <svg
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      </span>
      <div className="text">
        <div className="title">{t('guestBannerTitle')}</div>
        <div className="body">{t(body)}</div>
      </div>
      <a href="#/login">
        <button type="button">{t('logIn')}</button>
      </a>
    </div>
  );
}
