/**
 * Lecture à voix haute.
 * Démo : synthèse vocale du navigateur en français.
 * Production : fichiers audio enregistrés par des locuteurs (Wolof, Pulaar, Seereer, Français),
 * la synthèse automatique ne couvrant pas ces langues de façon fiable (docs/05).
 */
export function speak(text: string) {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'fr-FR';
  u.rate = 0.92;
  window.speechSynthesis.speak(u);
}
