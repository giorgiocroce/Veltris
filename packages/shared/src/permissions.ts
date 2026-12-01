/**
 * Catalogo unico dei permessi VELTRIS.
 * Codice permesso = `modulo.risorsa.azione` (es. `finance.cost.export`).
 * Il catalogo è definito nel codice e sincronizzato nella tabella `permissions` dal seed.
 */

export const MODULES = {
  core: 'Piattaforma',
  operations: 'Operations',
  finance: 'Finance',
  safety: 'Safety',
  people: 'People',
  intelligence: 'Intelligence',
} as const;
export type ModuleKey = keyof typeof MODULES;

export const ACTIONS = {
  view: 'Visualizzazione',
  create: 'Creazione',
  update: 'Modifica',
  delete: 'Eliminazione',
  approve: 'Approvazione',
  export: 'Esportazione',
} as const;
export type Action = keyof typeof ACTIONS;

interface PermResource {
  module: ModuleKey;
  resource: string;
  label: string;
  actions: Action[];
}

const CRUD: Action[] = ['view', 'create', 'update', 'delete', 'export'];

export const PERMISSION_RESOURCES: PermResource[] = [
  { module: 'core', resource: 'company', label: 'Aziende', actions: ['view', 'create', 'update', 'delete'] },
  { module: 'core', resource: 'user', label: 'Utenti', actions: ['view', 'create', 'update', 'delete'] },
  { module: 'core', resource: 'role', label: 'Ruoli e permessi', actions: ['view', 'create', 'update', 'delete'] },
  { module: 'core', resource: 'audit', label: 'Audit log', actions: ['view', 'export'] },
  { module: 'core', resource: 'department', label: 'Reparti', actions: CRUD },
  { module: 'core', resource: 'costCenter', label: 'Centri di costo', actions: CRUD },
  { module: 'core', resource: 'customer', label: 'Clienti', actions: CRUD },
  { module: 'core', resource: 'supplier', label: 'Fornitori', actions: CRUD },
  { module: 'core', resource: 'document', label: 'Documenti', actions: CRUD },
  // Uffici in cui l'utente può entrare all'accesso (scelta dell'area di lavoro)
  { module: 'core', resource: 'officeTecnico', label: 'Accesso Ufficio tecnico', actions: ['view'] },
  { module: 'core', resource: 'officeAmministrativo', label: 'Accesso Ufficio Amministrativo', actions: ['view'] },
  { module: 'core', resource: 'officeSicurezza', label: 'Accesso Ufficio Sicurezza', actions: ['view'] },
  { module: 'core', resource: 'officePersonale', label: 'Accesso Ufficio Personale', actions: ['view'] },

  { module: 'operations', resource: 'project', label: 'Commesse', actions: CRUD },
  { module: 'operations', resource: 'site', label: 'Cantieri', actions: CRUD },
  { module: 'operations', resource: 'task', label: 'Attività', actions: CRUD },
  { module: 'operations', resource: 'sal', label: 'Stato avanzamento lavori', actions: [...CRUD, 'approve'] },
  { module: 'operations', resource: 'issue', label: 'Problematiche', actions: CRUD },

  { module: 'finance', resource: 'cost', label: 'Costi', actions: CRUD },
  { module: 'finance', resource: 'revenue', label: 'Ricavi', actions: CRUD },
  { module: 'finance', resource: 'category', label: 'Categorie', actions: CRUD },
  { module: 'finance', resource: 'budget', label: 'Budget', actions: [...CRUD, 'approve'] },
  { module: 'finance', resource: 'analysis', label: 'Analisi e report economici', actions: ['view', 'export'] },
  { module: 'finance', resource: 'import', label: 'Importazioni Excel/CSV', actions: ['create'] },

  { module: 'people', resource: 'employee', label: 'Dipendenti', actions: CRUD },
  { module: 'people', resource: 'contract', label: 'Contratti', actions: CRUD },
  { module: 'people', resource: 'assignment', label: 'Assegnazioni a cantiere', actions: CRUD },
  { module: 'people', resource: 'attendance', label: 'Presenze e assenze', actions: CRUD },
  { module: 'people', resource: 'timesheet', label: 'Ore per commessa', actions: [...CRUD, 'approve'] },
  { module: 'people', resource: 'leave', label: 'Ferie e permessi', actions: [...CRUD, 'approve'] },
  { module: 'people', resource: 'sensitive', label: 'Dati riservati (costo orario, retribuzione)', actions: ['view'] },

  { module: 'safety', resource: 'document', label: 'Documenti di sicurezza (DVR, POS, PSC, DUVRI)', actions: CRUD },
  { module: 'safety', resource: 'ppe', label: 'DPI', actions: CRUD },
  { module: 'safety', resource: 'training', label: 'Formazione', actions: CRUD },
  { module: 'safety', resource: 'fitness', label: 'Idoneità sanitarie', actions: CRUD },
  { module: 'safety', resource: 'record', label: 'Non conformità e incidenti', actions: CRUD },

  { module: 'intelligence', resource: 'dashboard', label: 'Dashboard direzionale', actions: ['view'] },
  { module: 'intelligence', resource: 'report', label: 'Report personalizzabili', actions: ['view', 'export'] },
];

export interface PermissionEntry {
  code: string;
  module: ModuleKey;
  resource: string;
  action: Action;
  description: string;
}

export const PERMISSIONS: PermissionEntry[] = PERMISSION_RESOURCES.flatMap((r) =>
  r.actions.map((a) => ({
    code: `${r.module}.${r.resource}.${a}`,
    module: r.module,
    resource: r.resource,
    action: a,
    description: `${r.label}: ${ACTIONS[a].toLowerCase()}`,
  })),
);

export const ALL_PERMISSION_CODES = PERMISSIONS.map((p) => p.code);

function pick(filter: (p: PermissionEntry) => boolean): string[] {
  return PERMISSIONS.filter(filter).map((p) => p.code);
}
const has = (codes: string[]) => (p: PermissionEntry) => codes.includes(p.code);
const mod = (m: ModuleKey, actions?: Action[]) => (p: PermissionEntry) =>
  p.module === m && (!actions || actions.includes(p.action));
const res = (m: ModuleKey, r: string, actions?: Action[]) => (p: PermissionEntry) =>
  p.module === m && p.resource === r && (!actions || actions.includes(p.action));
const any = (...fs: ((p: PermissionEntry) => boolean)[]) => (p: PermissionEntry) => fs.some((f) => f(p));

export interface DefaultRole {
  key: string;
  name: string;
  description: string;
  dataScope: 'all' | 'assigned';
  permissions: string[];
}

/** Ruoli iniziali richiesti dal brief. Il Super Admin è un flag dell'utente, non un ruolo di azienda. */
export const DEFAULT_ROLES: DefaultRole[] = [
  {
    key: 'company_admin',
    name: 'Company Admin',
    description: "Amministratore dell'azienda: utenti, ruoli, configurazioni e tutti i moduli",
    dataScope: 'all',
    permissions: ALL_PERMISSION_CODES,
  },
  {
    key: 'direzione',
    name: 'Direzione',
    description: 'Accesso in lettura a tutti i dati direzionali, approvazioni ed esportazioni',
    dataScope: 'all',
    permissions: pick(
      any(
        (p) => p.action === 'view' || p.action === 'export' || p.action === 'approve',
      ),
    ).filter((c) => !c.startsWith('core.user') && !c.startsWith('core.role')),
  },
  {
    key: 'responsabile_tecnico',
    name: 'Responsabile tecnico',
    description: 'Gestione completa del modulo Operations',
    dataScope: 'all',
    permissions: pick(
      any(
        mod('operations'),
        res('core', 'officeTecnico'),
        res('core', 'customer', ['view', 'create', 'update']),
        res('core', 'supplier', ['view', 'create', 'update']),
        res('core', 'document', ['view', 'create', 'update', 'export']),
        res('core', 'costCenter', ['view']),
        res('finance', 'analysis', ['view']),
        res('finance', 'budget', ['view']),
        res('people', 'employee', ['view']),
        res('people', 'assignment'),
        res('people', 'timesheet', ['view', 'approve']),
        res('safety', 'document', ['view']),
        res('safety', 'record', ['view', 'create']),
        res('intelligence', 'dashboard'),
      ),
    ),
  },
  {
    key: 'controller',
    name: 'Controller',
    description: 'Gestione completa del modulo Finance e analisi economiche',
    dataScope: 'all',
    permissions: pick(
      any(
        mod('finance'),
        res('core', 'officeAmministrativo'),
        res('operations', 'project', ['view', 'export']),
        res('operations', 'site', ['view']),
        res('operations', 'sal', ['view', 'export']),
        res('core', 'customer'),
        res('core', 'supplier'),
        res('core', 'costCenter'),
        res('core', 'document', ['view', 'create', 'export']),
        res('people', 'timesheet', ['view', 'export']),
        mod('intelligence'),
      ),
    ),
  },
  {
    key: 'responsabile_sicurezza',
    name: 'Responsabile sicurezza',
    description: 'Gestione completa del modulo Safety',
    dataScope: 'all',
    permissions: pick(
      any(
        mod('safety'),
        res('core', 'officeSicurezza'),
        res('people', 'employee', ['view']),
        res('people', 'assignment', ['view']),
        res('operations', 'project', ['view']),
        res('operations', 'site', ['view']),
        res('core', 'supplier', ['view', 'update']),
        res('core', 'document'),
        res('intelligence', 'dashboard'),
      ),
    ),
  },
  {
    key: 'hr_manager',
    name: 'HR Manager',
    description: 'Gestione completa del modulo People, inclusi i dati riservati',
    dataScope: 'all',
    permissions: pick(
      any(
        mod('people'),
        res('core', 'officePersonale'),
        res('core', 'department'),
        res('core', 'document'),
        res('safety', 'training', ['view']),
        res('safety', 'fitness', ['view']),
        res('safety', 'ppe', ['view']),
        res('operations', 'project', ['view']),
        res('operations', 'site', ['view']),
        res('intelligence', 'dashboard'),
      ),
    ),
  },
  {
    key: 'responsabile_cantiere',
    name: 'Responsabile di cantiere',
    description: 'Accesso alle sole commesse e ai cantieri assegnati',
    dataScope: 'assigned',
    permissions: pick(
      any(
        res('core', 'officeTecnico'),
        res('core', 'officeSicurezza'),
        res('operations', 'project', ['view']),
        res('operations', 'site', ['view', 'update']),
        res('operations', 'task'),
        res('operations', 'issue'),
        res('operations', 'sal', ['view', 'create', 'update']),
        res('people', 'employee', ['view']),
        res('people', 'assignment', ['view']),
        res('people', 'attendance', ['view', 'create', 'update']),
        res('people', 'timesheet', ['view', 'create', 'update']),
        res('safety', 'document', ['view']),
        res('safety', 'record', ['view', 'create', 'update']),
        res('safety', 'ppe', ['view']),
        res('core', 'document', ['view', 'create']),
        res('intelligence', 'dashboard'),
      ),
    ),
  },
  {
    key: 'dipendente',
    name: 'Dipendente',
    description: 'Accesso alle proprie informazioni: ferie, permessi, ore e attività assegnate',
    dataScope: 'assigned',
    permissions: pick(
      has([
        'core.officeTecnico.view',
        'core.officePersonale.view',
        'operations.task.view',
        'people.leave.view',
        'people.leave.create',
        'people.timesheet.view',
        'people.timesheet.create',
        'people.attendance.view',
        'safety.training.view',
        'safety.ppe.view',
      ]),
    ),
  },
];

export function can(perms: Iterable<string> | Set<string>, code: string): boolean {
  const set = perms instanceof Set ? perms : new Set(perms);
  return set.has(code);
}
