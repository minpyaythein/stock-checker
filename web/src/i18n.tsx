import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type Locale = 'en' | 'ja';

const STORAGE_KEY = 'stock-checker-lang';

// All UI copy lives here, in both languages. Product names and other
// user-entered data are never translated — they render as stored.
const en = {
  addProduct: 'add product',
  logOut: 'log out',
  loginLead: 'Log in to continue.',
  username: 'Username',
  password: 'Password',
  logIn: 'Log in',
  loginError: 'Wrong username or password — try again.',
  checking: 'Checking…',
  loading: 'Loading…',
  failedLoad: 'Failed to load products',
  noProducts: 'No products yet — add one!',
  colProduct: 'Product',
  colPrice: 'Price',
  colStock: 'Stock',
  colTrend: 'Trend',
  colLastChecked: 'Last checked',
  paused: '(paused)',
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
  lastChecked: 'last checked',
  staleWarning: "⚠️ Last check couldn't read this page ({reason}) — data may be stale.",
  checkNow: 'Check now',
  pause: 'Pause',
  resume: 'Resume',
  delete: 'Delete',
  confirmDelete: 'Delete {name} and its history?',
  recentChecks: 'Recent checks',
  colWhen: 'When',
  colStatus: 'Status',
  colMethod: 'Method',
  stockIn: 'in',
  stockOut: 'out',
  badgeNeverChecked: 'never checked',
  badgeUnknown: '⚪ unknown',
  badgeIn: '🟢 in stock',
  badgeOut: '🔴 out of stock',
  never: 'never',
  themeToggle: 'Theme',
  themeLight: 'Light theme',
  themeDark: 'Dark theme',
  langToggle: 'Language',
} as const;

export type MessageKey = keyof typeof en;

const ja: Record<MessageKey, string> = {
  addProduct: '商品を追加',
  logOut: 'ログアウト',
  loginLead: 'ログインしてください。',
  username: 'ユーザー名',
  password: 'パスワード',
  logIn: 'ログイン',
  loginError: 'ユーザー名またはパスワードが違います。',
  checking: '確認中…',
  loading: '読み込み中…',
  failedLoad: '商品の読み込みに失敗しました',
  noProducts: 'まだ商品がありません — 追加してみましょう！',
  colProduct: '商品',
  colPrice: '価格',
  colStock: '在庫',
  colTrend: '推移',
  colLastChecked: '最終チェック',
  paused: '（停止中）',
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
  lastChecked: '最終チェック',
  staleWarning: '⚠️ 前回のチェックでページを読み取れませんでした（{reason}）— データが古い可能性があります。',
  checkNow: '今すぐチェック',
  pause: '一時停止',
  resume: '再開',
  delete: '削除',
  confirmDelete: '「{name}」とその履歴を削除しますか？',
  recentChecks: '最近のチェック',
  colWhen: '日時',
  colStatus: 'ステータス',
  colMethod: '抽出方法',
  stockIn: 'あり',
  stockOut: 'なし',
  badgeNeverChecked: '未チェック',
  badgeUnknown: '⚪ 不明',
  badgeIn: '🟢 在庫あり',
  badgeOut: '🔴 在庫なし',
  never: '未確認',
  themeToggle: 'テーマ',
  themeLight: 'ライトモード',
  themeDark: 'ダークモード',
  langToggle: '言語',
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
