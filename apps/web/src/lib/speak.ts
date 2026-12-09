import { useSyncExternalStore } from 'react';

/**
 * Lecture à voix haute.
 * Cette version : synthèse vocale du téléphone, en français.
 * Plus tard : fichiers audio enregistrés par des locuteurs (Wolof, Pulaar, Seereer, Français),
 * la synthèse automatique ne couvrant pas ces langues de façon fiable (docs/05).
 *
 * Certains téléphones n'ont aucune voix française : le bouton « Écouter » ne ferait rien.
 * Dans ce cas il est masqué (useCanSpeak), plutôt que d'afficher un bouton muet.
 */

function frenchVoice(): SpeechSynthesisVoice | undefined {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return undefined;
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang.toLowerCase().startsWith('fr') && v.localService) ??
    voices.find((v) => v.lang.toLowerCase().startsWith('fr'))
  );
}

export function speak(text: string) {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'fr-FR';
  u.rate = 0.92;
  const voice = frenchVoice();
  if (voice) u.voice = voice;
  window.speechSynthesis.speak(u);
}

/** Les voix arrivent parfois après le chargement de la page (événement « voiceschanged »). */
function subscribe(onChange: () => void) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return () => {};
  window.speechSynthesis.addEventListener('voiceschanged', onChange);
  return () => window.speechSynthesis.removeEventListener('voiceschanged', onChange);
}

function canSpeakNow() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  const voices = window.speechSynthesis.getVoices();
  // Liste encore vide : on ne sait pas encore, on garde le bouton (il fonctionne souvent quand même).
  if (voices.length === 0) return true;
  return frenchVoice() !== undefined;
}

/** Vrai si le téléphone peut lire du français à voix haute. */
export function useCanSpeak() {
  return useSyncExternalStore(subscribe, canSpeakNow, () => false);
}
