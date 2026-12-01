import it from '../messages/it.json';

/** Localizzazione: oggi solo italiano; per aggiungere l'inglese basta un messages/en.json con le stesse chiavi. */
const dictionaries = { it } as const;
type Dict = typeof it;
let locale: keyof typeof dictionaries = 'it';

export function t(path: string): string {
  const parts = path.split('.');
  let cur: any = dictionaries[locale] as Dict;
  for (const p of parts) cur = cur?.[p];
  return typeof cur === 'string' ? cur : path;
}
export const setLocale = (l: keyof typeof dictionaries) => (locale = l);
