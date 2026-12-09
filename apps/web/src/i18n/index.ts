import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { LANGUAGES, type LanguageCode } from '@xellou/shared';
import fr from './locales/fr.json';
import wo from './locales/wo.json';
import ff from './locales/ff.json';
import srr from './locales/srr.json';

/**
 * Wolof, Pulaar et Seereer : fichiers vides pour l'instant. Les traductions doivent être faites
 * et relues par des locuteurs natifs — aucune traduction automatique. En attendant, repli sur le français.
 */
export const STORAGE_KEY = 'xs.lang';
export const TRANSLATED: readonly LanguageCode[] = ['fr'];

/** Une langue pas encore traduite ne peut pas être choisie (écran Langue) ; un ancien choix repasse au français. */
export function isTranslated(code: string): code is LanguageCode {
  return LANGUAGES.some((l) => l.code === code) && TRANSLATED.includes(code as LanguageCode);
}

const saved = localStorage.getItem(STORAGE_KEY);
const initial: LanguageCode = saved && isTranslated(saved) ? saved : 'fr';

void i18n.use(initReactI18next).init({
  resources: {
    fr: { translation: fr },
    wo: { translation: wo },
    ff: { translation: ff },
    srr: { translation: srr },
  },
  lng: initial,
  fallbackLng: 'fr',
  interpolation: { escapeValue: false },
  returnEmptyString: false,
});

export function setLanguage(code: LanguageCode) {
  localStorage.setItem(STORAGE_KEY, code);
  document.documentElement.lang = code;
  void i18n.changeLanguage(code);
}

export function hasChosenLanguage() {
  return localStorage.getItem(STORAGE_KEY) !== null;
}

export default i18n;
