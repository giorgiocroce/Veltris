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
}

/** I quattro uffici tra cui si sceglie all'accesso. */
export const AREAS: Area[] = [
  { key: 'tecnico', perm: 'core.officeTecnico.view', label: 'Ufficio tecnico', icon: 'HardHat', description: 'Commesse, cantieri, attività, pianificazione, SAL e problematiche', groups: ['operations'], widgets: ['kpi_projects', 'kpi_sites', 'tasks', 'issues', 'deadlines', 'approvals'], deadlineModules: ['operations', 'core'] },
  { key: 'amministrativo', perm: 'core.officeAmministrativo.view', label: 'Ufficio Amministrativo', icon: 'Landmark', description: 'Costi, ricavi, budget, marginalità, import da Excel, cruscotto direzionale e report', groups: ['finance', 'intelligence'], widgets: 'all', deadlineModules: ['core'] },
  { key: 'sicurezza', perm: 'core.officeSicurezza.view', label: 'Ufficio Sicurezza', icon: 'ShieldCheck', description: 'Documenti di sicurezza, formazione, idoneità, DPI, non conformità e incidenti', groups: ['safety'], widgets: ['kpi_sites', 'safety', 'deadlines', 'issues'], deadlineModules: ['safety'] },
  { key: 'personale', perm: 'core.officePersonale.view', label: 'Ufficio Personale', icon: 'Users', description: 'Dipendenti, contratti, assegnazioni, presenze, ore su commessa, ferie e permessi', groups: ['people'], widgets: ['people', 'deadlines', 'approvals'], deadlineModules: ['people'] },
];

/** Gruppi comuni a tutti gli uffici (sempre nei limiti dei permessi): anagrafiche, documenti, impostazioni. */
export const SHARED_GROUPS = ['core', 'settings'];
export const SHARED_GROUP = 'core';

/**
 * Uffici consentiti: quelli abilitati nel ruolo (permessi `core.office*.view`, configurabili in Ruoli e permessi)
 * e con almeno una voce di menu accessibile. Un ruolo personalizzato creato prima di questi permessi, che non ne
 * ha nessuno, vede gli uffici in cui ha almeno una voce di menu.
 */
export function availableAreas(perms: Set<string>): Area[] {
  const withMenu = AREAS.filter((a) => a.groups.some((g) => NAV.find((n) => n.key === g)?.items.some((i) => allowed(perms, i.perm))));
  const configured = AREAS.some((a) => perms.has(a.perm));
  return configured ? withMenu.filter((a) => perms.has(a.perm)) : withMenu;
}

export function areaGroups(area: Area | null, perms: Set<string>): NavGroup[] {
  const keys = area ? [...area.groups, ...SHARED_GROUPS] : SHARED_GROUPS;
  return NAV.filter((g) => keys.includes(g.key)).map((g) => ({ ...g, items: g.items.filter((i) => allowed(perms, i.perm)) })).filter((g) => g.items.length);
}

/** Area a cui appartiene una pagina (per seguire link e ricerca verso un'altra area). */
export function areaOfPath(path: string): AreaKey | null {
  for (const a of AREAS) for (const g of a.groups) if (NAV.find((n) => n.key === g)?.items.some((i) => path === i.href || path.startsWith(i.href + '/'))) return a.key;
  return null;
}

export const areaHome = (a: Area, perms: Set<string>) => areaGroups(a, perms)[0]?.items[0]?.href ?? '/dashboard';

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
