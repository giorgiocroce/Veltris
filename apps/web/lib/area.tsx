'use client';
import { createContext, useContext } from 'react';
import { NAV, NavGroup, allowed } from './nav';

/**
 * Aree di lavoro (uffici): dopo l'accesso l'utente sceglie in quale ufficio operare e l'interfaccia mostra solo quella.
 * Le aree proposte sono solo quelle in cui il ruolo ha almeno un permesso. Anagrafiche e documenti sono
 * condivisi e restano disponibili in ogni area, sempre nei limiti dei permessi.
 */
export type AreaKey = 'tecnico' | 'amministrativo' | 'sicurezza' | 'personale';

export interface Area {
  key: AreaKey;
  label: string;
  description: string;
  icon: string;
  groups: string[]; // gruppi del menu propri dell'area
  widgets: string[] | 'all'; // riquadri della dashboard pertinenti
  deadlineModules: string[];
  perm: string; // permesso di accesso all'ufficio
  /** menu dedicato dell'ufficio: sezioni con le pagine (href del menu generale) */
  sections: { key: string; label: string; icon: string; hrefs: string[] }[];
}

/** I quattro uffici tra cui si sceglie all'accesso. */
export const AREAS: Area[] = [
  { key: 'tecnico', perm: 'core.officeTecnico.view', label: 'Ufficio tecnico', icon: 'HardHat', description: 'Commesse, cantieri, attività, pianificazione, SAL e problematiche', groups: ['operations'], widgets: ['kpi_projects', 'kpi_sites', 'tasks', 'issues', 'deadlines', 'approvals'], deadlineModules: ['operations', 'core'], sections: [
    { key: 'commesse', label: 'Commesse e cantieri', icon: 'HardHat', hrefs: ['/operations/commesse', '/operations/cantieri', '/operations/fornitori-commessa'] },
    { key: 'produzione', label: 'Produzione', icon: 'CalendarRange', hrefs: ['/operations/attivita', '/operations/pianificazione', '/operations/sal', '/operations/problematiche'] },
    { key: 'anagrafiche', label: 'Anagrafiche e documenti', icon: 'FolderOpen', hrefs: ['/anagrafiche/clienti', '/anagrafiche/fornitori', '/documenti'] },
  ] },
  { key: 'amministrativo', perm: 'core.officeAmministrativo.view', label: 'Ufficio Amministrativo', icon: 'Landmark', description: 'Costi, ricavi, budget, marginalità, import da Excel, cruscotto direzionale e report', groups: ['finance', 'intelligence'], widgets: 'all', deadlineModules: ['core'], sections: [
    { key: 'contabilita', label: 'Contabilità di commessa', icon: 'Landmark', hrefs: ['/finance', '/finance/costi', '/finance/ricavi', '/finance/budget', '/finance/import'] },
    { key: 'tesoreria', label: 'Tesoreria', icon: 'Wallet', hrefs: ['/finance/flussi'] },
    { key: 'direzione', label: 'Controllo e direzione', icon: 'LineChart', hrefs: ['/intelligence', '/intelligence/report'] },
    { key: 'anagrafiche', label: 'Anagrafiche e documenti', icon: 'FolderOpen', hrefs: ['/anagrafiche/clienti', '/anagrafiche/fornitori', '/anagrafiche/centri-di-costo', '/finance/categorie-costo', '/finance/categorie-ricavo', '/documenti'] },
  ] },
  { key: 'sicurezza', perm: 'core.officeSicurezza.view', label: 'Ufficio Sicurezza', icon: 'ShieldCheck', description: 'Documenti di sicurezza, formazione, idoneità, DPI, non conformità e incidenti', groups: ['safety'], widgets: ['safety', 'deadlines', 'kpi_sites'], deadlineModules: ['safety'], sections: [
    { key: 'sicurezza', label: 'Sicurezza in cantiere', icon: 'ShieldCheck', hrefs: ['/safety', '/safety/documenti', '/safety/segnalazioni'] },
    { key: 'formazione', label: 'Formazione e idoneità', icon: 'GraduationCap', hrefs: ['/safety/formazione', '/safety/corsi', '/safety/idoneita'] },
    { key: 'dpi', label: 'DPI', icon: 'HardHat', hrefs: ['/safety/dpi', '/safety/catalogo-dpi'] },
    { key: 'anagrafiche', label: 'Imprese e documenti', icon: 'FolderOpen', hrefs: ['/anagrafiche/fornitori', '/documenti'] },
  ] },
  { key: 'personale', perm: 'core.officePersonale.view', label: 'Ufficio Personale', icon: 'Users', description: 'Dipendenti, contratti, assegnazioni, presenze, ore su commessa, ferie e permessi', groups: ['people'], widgets: ['people', 'deadlines', 'approvals'], deadlineModules: ['people'], sections: [
    { key: 'personale', label: 'Personale', icon: 'Users', hrefs: ['/people', '/people/dipendenti', '/people/contratti', '/people/ruoli'] },
    { key: 'presenze', label: 'Presenze e cantieri', icon: 'CalendarRange', hrefs: ['/people/assegnazioni', '/people/presenze', '/people/ore', '/people/ferie'] },
    { key: 'anagrafiche', label: 'Organizzazione e documenti', icon: 'FolderOpen', hrefs: ['/anagrafiche/reparti', '/documenti'] },
  ] },
];

const NAV_ITEMS = NAV.flatMap((g) => g.items);
const navItem = (href: string) => NAV_ITEMS.find((i) => i.href === href);
const matches = (path: string, href: string) => path === href || path.startsWith(href + '/');

/**
 * Uffici consentiti: quelli abilitati nel ruolo (permessi `core.office*.view`, configurabili in Ruoli e permessi)
 * e con almeno una pagina accessibile. Un ruolo personalizzato creato prima di questi permessi, che non ne
 * ha nessuno, vede gli uffici in cui ha almeno una pagina.
 */
export function availableAreas(perms: Set<string>): Area[] {
  const withMenu = AREAS.filter((a) => areaGroups(a, perms).length > 0);
  const configured = AREAS.some((a) => perms.has(a.perm));
  return configured ? withMenu.filter((a) => perms.has(a.perm)) : withMenu;
}

/** Menu dedicato dell'ufficio, filtrato sui permessi del ruolo. */
export function areaGroups(area: Area | null, perms: Set<string>): NavGroup[] {
  if (!area) return [];
  return area.sections
    .map((s) => ({ key: s.key, label: s.label, icon: s.icon, items: s.hrefs.map(navItem).filter((i): i is NonNullable<typeof i> => !!i && allowed(perms, i.perm)) }))
    .filter((g) => g.items.length);
}

/** La pagina fa parte dell'ufficio? (home, scadenze, profilo e impostazioni valgono per tutti) */
export function areaIncludes(area: Area, path: string): boolean {
  if (['/dashboard', '/scadenze', '/profilo'].includes(path) || path.startsWith('/impostazioni')) return true;
  return area.sections.some((s) => s.hrefs.some((h) => matches(path, h)));
}

/** Primo ufficio (tra quelli dati) che contiene la pagina: serve per seguire un link verso un altro ufficio. */
export function areaOfPath(path: string, among: Area[] = AREAS): AreaKey | null {
  return among.find((a) => a.sections.some((s) => s.hrefs.some((h) => matches(path, h))))?.key ?? null;
}

export const areaHome = (_a: Area, _perms: Set<string>) => '/dashboard';

const KEY = 'veltris.area';
export function loadArea(userId: string, companyId: string | undefined): AreaKey | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    return v && v.u === userId && v.c === companyId ? v.a : null;
  } catch {
    return null;
  }
}
export function saveArea(userId: string, companyId: string | undefined, a: AreaKey | null) {
  try {
    if (a) sessionStorage.setItem(KEY, JSON.stringify({ u: userId, c: companyId, a }));
    else sessionStorage.removeItem(KEY);
  } catch {
    /* archiviazione non disponibile: l'area resta in memoria per la sessione della pagina */
  }
}

export interface AreaState {
  area: Area | null;
  areas: Area[];
  setArea: (a: AreaKey | null) => void;
}
export const AreaContext = createContext<AreaState>({ area: null, areas: [], setArea: () => undefined });
export const useArea = () => useContext(AreaContext);
