import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type Locale = 'en' | 'ja';

const STORAGE_KEY = 'stock-checker-lang';

// All UI copy lives here, in both languages. Product names and other
// user-entered data are never translated — they render as stored.
const en = {
  addProduct: 'Add product',
  logOut: 'Log out',
  signInTitle: 'Sign in to Stock Checker',
  signInLead: 'Manage your tracked products, or browse in read-only guest mode.',
  username: 'Username',
  password: 'Password',
  logIn: 'Log in',
  signIn: 'Sign in',
  loginError: 'Wrong username or password — try again.',
  or: 'or',
  continueAsGuest: 'Continue as guest',
  guestHint: "Guests can view products, charts and schedules — but can't run checks or make changes.",
  guestBannerTitle: 'Read-only preview',
  guestBannerBody: "You're browsing publicly. Log in to add products, run checks, and edit the schedule.",
  loginToSetAlert: 'Log in to set an alert',
  scheduleReadOnly: 'Read-only. Log in to change the schedule.',
  checking: 'Checking…',
  loading: 'Loading…',
  failedLoad: 'Failed to load products',
  noProducts: 'No products yet — add one!',
  listTitle: 'Tracked products',
  listSubtitle: '{count} products monitored · {inStock} in stock right now',
  checkedWhen: 'Checked {when}',
  guestBannerBodyAlerts:
    "You're browsing publicly. Log in to add products, run checks, and edit alerts.",
  colPrice: 'Price',
  colStock: 'Stock',
  paused: 'Paused',
  addTitle: 'Add a product to watch',
  namePlaceholder: 'Product name',
  testCheck: 'Test check',
  save: 'Save',
  cancel: 'Cancel',
  nameRequired: 'Enter a product name.',
  urlRequired: 'Enter the product page URL.',
  testCheckRequired: 'Run a test check first — Save needs a preview of what this page returns.',
  fetchFailed: "Couldn't fetch the page",
  previewNone: '(none)',
  unknown: 'unknown',
  inStock: 'in stock',
  outOfStock: 'out of stock',
  previewNoMethods: '(none — this site is not readable yet)',
  noSignals: 'No price or stock signals found — checks on this URL will record "no data".',
  notFound: 'Loading… (or product not found)',
  backToList: '← Back to list',
  lastChecked: 'last checked',
  staleWarning: "⚠️ Last check couldn't read this page ({reason}) — data may be stale.",
  checkNow: 'Check now',
  pause: 'Pause checks',
  resume: 'Resume checks',
  delete: 'Delete',
  deleteTitle: 'Delete this product?',
  deleteBody:
    "You're about to stop tracking {name}. Its price history, recent checks, and any price alert will be permanently removed. This can't be undone.",
  deleteConfirm: 'Delete product',
  deleting: 'Deleting…',
  recentChecks: 'Recent checks',
  colWhen: 'When',
  colStatus: 'Status',
  colMethod: 'Method',
  stockIn: 'in',
  stockOut: 'out',
  badgeNeverChecked: 'Never checked',
  badgeUnknown: 'Unknown',
  badgeIn: 'In stock',
  badgeOut: 'Out of stock',
  never: 'never',
  themeToggle: 'Theme',
  themeLight: 'Light theme',
  themeDark: 'Dark theme',
  langToggle: 'Language',
  account: 'Account',
  adminAccount: 'Administrator',
  checkSchedule: 'Check schedule',
  interval: 'Check every',
  intervalMin: '{n} min',
  intervalHr: '{n} hr',
  timeRange: 'Active hours (JST)',
  timeRangeHint: '00:00–00:00 means all day; an end before the start wraps past midnight.',
  daysOfWeek: 'Days',
  dayMon: 'Mon',
  dayTue: 'Tue',
  dayWed: 'Wed',
  dayThu: 'Thu',
  dayFri: 'Fri',
  daySat: 'Sat',
  daySun: 'Sun',
  daysRequired: 'Pick at least one day.',
  savedOk: '✓ Saved',
  settingsLead: 'How often we check your products, and the hours and days checks run.',
  scheduleSummary: 'Schedule summary',
  summaryText: 'Checks every {interval} · {hours} · {days}.',
  allDay: 'All day',
  everyDay: 'Every day',
  weekdays: 'Weekdays',
  weekends: 'Weekends',
  saveChanges: 'Save changes',
  targetLabel: 'Price alert at or below',
  targetHint: 'Optional — get a Discord ping when the price is at or below this.',
  targetNeedsPrice: 'Price alerts need a known price — run a check that finds one first.',
  targetInvalid: 'Enter a valid target price.',
  clear: 'Clear',
  currentPrice: 'Current price',
  vsPrev: '{amount} vs previous check',
  belowPeak: '{pct}% below the highest seen',
  statLow: 'Lowest seen',
  statHigh: 'Highest seen',
  statAvg: 'Average',
  statUptime: 'In-stock rate',
  priceHistory: 'Price history',
  lastNDays: 'Last {n} days',
  chartEmpty: 'Not enough price data yet',
  legendPrice: 'Price',
  legendAlert: 'Alert threshold',
  legendOos: 'Out of stock',
  priceAlert: 'Price alert',
  priceAlertDesc: 'Get a Discord ping the moment the price drops to or below your target.',
  alertActive: "Alert active — we'll notify you at or below {price}.",
  remove: 'Remove',
  statusOk: 'OK',
} as const;

export type MessageKey = keyof typeof en;

const ja: Record<MessageKey, string> = {
  addProduct: '商品を追加',
  logOut: 'ログアウト',
  signInTitle: 'Stock Checker にサインイン',
  signInLead: '商品の管理はログインで。閲覧だけなら読み取り専用のゲストモードでどうぞ。',
  username: 'ユーザー名',
  password: 'パスワード',
  logIn: 'ログイン',
  signIn: 'サインイン',
  loginError: 'ユーザー名またはパスワードが違います。',
  or: 'または',
  continueAsGuest: 'ゲストとして閲覧',
  guestHint: 'ゲストは商品・チャート・スケジュールを閲覧できますが、チェックの実行や変更はできません。',
  guestBannerTitle: '閲覧専用プレビュー',
  guestBannerBody: '公開モードで閲覧中です。商品の追加・チェックの実行・スケジュールの変更にはログインしてください。',
  loginToSetAlert: 'ログインしてアラートを設定',
  scheduleReadOnly: '閲覧専用です。スケジュールの変更にはログインしてください。',
  checking: '確認中…',
  loading: '読み込み中…',
  failedLoad: '商品の読み込みに失敗しました',
  noProducts: 'まだ商品がありません — 追加してみましょう！',
  listTitle: '監視中の商品',
  listSubtitle: '{count} 件を監視中・現在 {inStock} 件が在庫あり',
  checkedWhen: 'チェック: {when}',
  guestBannerBodyAlerts:
    '公開モードで閲覧中です。商品の追加・チェックの実行・アラートの変更にはログインしてください。',
  colPrice: '価格',
  colStock: '在庫',
  paused: '停止中',
  addTitle: '監視する商品を追加',
  namePlaceholder: '商品名',
  testCheck: 'テストチェック',
  save: '保存',
  cancel: 'キャンセル',
  nameRequired: '商品名を入力してください。',
  urlRequired: '商品ページの URL を入力してください。',
  testCheckRequired: '先にテストチェックを実行してください — 保存にはページの読み取り結果のプレビューが必要です。',
  fetchFailed: 'ページを取得できませんでした',
  previewNone: '（なし）',
  unknown: '不明',
  inStock: '在庫あり',
  outOfStock: '在庫なし',
  previewNoMethods: '（なし — このサイトはまだ読み取れません）',
  noSignals: '価格・在庫のシグナルが見つかりません — この URL のチェックは「no data」として記録されます。',
  notFound: '読み込み中…（または商品が見つかりません）',
  backToList: '← 一覧に戻る',
  lastChecked: '最終チェック',
  staleWarning: '⚠️ 前回のチェックでページを読み取れませんでした（{reason}）— データが古い可能性があります。',
  checkNow: '今すぐチェック',
  pause: 'チェックを一時停止',
  resume: 'チェックを再開',
  delete: '削除',
  deleteTitle: 'この商品を削除しますか？',
  deleteBody:
    '「{name}」の追跡を停止しようとしています。価格履歴・最近のチェック・価格アラートは完全に削除され、元に戻せません。',
  deleteConfirm: '商品を削除',
  deleting: '削除中…',
  recentChecks: '最近のチェック',
  colWhen: '日時',
  colStatus: 'ステータス',
  colMethod: '抽出方法',
  stockIn: 'あり',
  stockOut: 'なし',
  badgeNeverChecked: '未チェック',
  badgeUnknown: '不明',
  badgeIn: '在庫あり',
  badgeOut: '在庫なし',
  never: '未確認',
  themeToggle: 'テーマ',
  themeLight: 'ライトモード',
  themeDark: 'ダークモード',
  langToggle: '言語',
  account: 'アカウント',
  adminAccount: '管理者',
  checkSchedule: 'チェックスケジュール',
  interval: 'チェック間隔',
  intervalMin: '{n} 分',
  intervalHr: '{n} 時間',
  timeRange: '稼働時間（JST）',
  timeRangeHint: '00:00–00:00 は終日。終了が開始より前の場合は深夜をまたぎます。',
  daysOfWeek: '曜日',
  dayMon: '月',
  dayTue: '火',
  dayWed: '水',
  dayThu: '木',
  dayFri: '金',
  daySat: '土',
  daySun: '日',
  daysRequired: '曜日を1つ以上選んでください。',
  savedOk: '✓ 保存しました',
  settingsLead: '商品をチェックする頻度と、チェックを実行する時間帯・曜日の設定です。',
  scheduleSummary: 'スケジュール概要',
  summaryText: '{interval}ごとにチェック・{hours}・{days}',
  allDay: '終日',
  everyDay: '毎日',
  weekdays: '平日',
  weekends: '週末',
  saveChanges: '変更を保存',
  targetLabel: '価格アラート（この価格以下で通知）',
  targetHint: '任意 — 価格がこの値以下になったら Discord に通知します。',
  targetNeedsPrice: '価格アラートには価格の取得が必要です — まず価格が取れるかチェックしてください。',
  targetInvalid: '有効な目標価格を入力してください。',
  clear: 'クリア',
  currentPrice: '現在の価格',
  vsPrev: '前回チェック比 {amount}',
  belowPeak: '過去最高値より {pct}% 安',
  statLow: '最安値',
  statHigh: '最高値',
  statAvg: '平均',
  statUptime: '在庫率',
  priceHistory: '価格の推移',
  lastNDays: '過去 {n} 日',
  chartEmpty: '価格データがまだ足りません',
  legendPrice: '価格',
  legendAlert: '通知ライン',
  legendOos: '在庫切れ',
  priceAlert: '価格アラート',
  priceAlertDesc: '価格が目標以下になった瞬間に Discord へ通知します。',
  alertActive: 'アラート設定中 — {price} 以下になったら通知します。',
  remove: '解除',
  statusOk: 'OK',
};

const messages: Record<Locale, Record<MessageKey, string>> = { en, ja };

function detectLocale(): Locale {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored === 'en' || stored === 'ja') return stored;
  return navigator.language.toLowerCase().startsWith('ja') ? 'ja' : 'en';
}

interface I18n {
  locale: Locale;
  setLocale: (next: Locale) => void;
  t: (key: MessageKey, params?: Record<string, string>) => string;
}

const I18nContext = createContext<I18n | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(detectLocale);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  function setLocale(next: Locale) {
    setLocaleState(next);
    localStorage.setItem(STORAGE_KEY, next);
  }

  function t(key: MessageKey, params?: Record<string, string>): string {
    let msg = messages[locale][key];
    if (params) {
      for (const [k, v] of Object.entries(params)) msg = msg.replace(`{${k}}`, v);
    }
    return msg;
  }

  return <I18nContext.Provider value={{ locale, setLocale, t }}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside <I18nProvider>');
  return ctx;
}
