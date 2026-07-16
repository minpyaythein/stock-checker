import { useI18n } from '../i18n';

export function StockBadge({ inStock, status }: { inStock: number | null; status: string | null }) {
  const { t } = useI18n();
  if (status === null) return <span className="badge unknown">{t('badgeNeverChecked')}</span>;
  if (status !== 'ok') return <span className="badge unknown">{t('badgeUnknown')}</span>;
  if (inStock === 1) return <span className="badge in">{t('badgeIn')}</span>;
  if (inStock === 0) return <span className="badge out">{t('badgeOut')}</span>;
  return <span className="badge unknown">{t('badgeUnknown')}</span>;
}
