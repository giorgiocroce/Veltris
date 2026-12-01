import { RESOURCES, ResourceKey } from '@veltris/shared';

export interface NavItem {
  href: string;
  label: string;
  /** permesso richiesto (basta uno dei codici) */
  perm?: string | string[];
}
export interface NavGroup {
  key: string;
  label: string;
  icon: string;
  items: NavItem[];
}

const view = (k: ResourceKey) => `${RESOURCES[k].module}.${RESOURCES[k].perm}.view`;

/** Pagine elenco "pure": una risorsa, nessuna logica aggiuntiva. Servite dalla route generica. */
export const SIMPLE_PAGES: Record<string, { resource: ResourceKey; title?: string; subtitle?: string }> = {
  'operations/cantieri': { resource: 'sites', subtitle: 'Cantieri delle commesse, con responsabile e stato' },
  'operations/attivita': { resource: 'tasks', subtitle: 'Attività operative con responsabile, scadenza e avanzamento' },
  'operations/sal': { resource: 'workProgress', subtitle: "Stati di avanzamento lavori: l'approvazione genera il ricavo maturato" },
  'operations/problematiche': { resource: 'issues', subtitle: 'Problematiche di commessa e cantiere da gestire' },
  'operations/fornitori-commessa': { resource: 'projectSuppliers', subtitle: 'Fornitori e subappaltatori abilitati su ciascuna commessa' },
  'finance/costi': { resource: 'costs', subtitle: 'Costi per commessa, categoria e fornitore' },
  'finance/ricavi': { resource: 'revenues', subtitle: 'Ricavi maturati e fatturati per commessa' },
  'finance/categorie-costo': { resource: 'costCategories' },
  'finance/categorie-ricavo': { resource: 'revenueCategories' },
  'people/contratti': { resource: 'contracts' },
  'people/assegnazioni': { resource: 'assignments', subtitle: 'Personale assegnato ai cantieri. Le assegnazioni con formazione o idoneità non in regola generano un avviso.' },
  'people/presenze': { resource: 'attendance' },
  'people/ore': { resource: 'timesheets', subtitle: "Ore lavorate per commessa. L'approvazione genera il costo del personale sulla commessa." },
  'people/ferie': { resource: 'leaves' },
  'people/ruoli': { resource: 'jobRoles' },
  'safety/documenti': { resource: 'safetyDocuments', subtitle: 'DVR, POS, PSC, verbali e piani con revisione e scadenza' },
  'safety/formazione': { resource: 'trainingRecords', subtitle: 'Attestati del personale: la scadenza è calcolata dalla validità del corso' },
  'safety/corsi': { resource: 'trainingCourses' },
  'safety/idoneita': { resource: 'medicalFitness', subtitle: 'Solo il giudizio di idoneità e la prossima visita: nessun dato clinico' },
  'safety/dpi': { resource: 'ppeDeliveries', subtitle: 'Consegne dei dispositivi di protezione individuale' },
  'safety/catalogo-dpi': { resource: 'ppeItems' },
  'safety/segnalazioni': { resource: 'safetyRecords', subtitle: 'Non conformità, incidenti, quasi incidenti e azioni correttive' },
  'anagrafiche/clienti': { resource: 'customers' },
  'anagrafiche/fornitori': { resource: 'suppliers', subtitle: 'Con scadenze DURC e patente a crediti monitorate' },
  'anagrafiche/reparti': { resource: 'departments' },
  'anagrafiche/centri-di-costo': { resource: 'costCenters' },
};

export const NAV: NavGroup[] = [
  {
    key: 'operations',
    label: 'Operations',
    icon: 'HardHat',
    items: [
      { href: '/operations/commesse', label: 'Commesse', perm: view('projects') },
      { href: '/operations/cantieri', label: 'Cantieri', perm: view('sites') },
      { href: '/operations/attivita', label: 'Attività', perm: view('tasks') },
      { href: '/operations/pianificazione', label: 'Pianificazione', perm: view('tasks') },
      { href: '/operations/sal', label: 'SAL', perm: view('workProgress') },
      { href: '/operations/problematiche', label: 'Problematiche', perm: view('issues') },
      { href: '/operations/fornitori-commessa', label: 'Fornitori di commessa', perm: view('projectSuppliers') },
    ],
  },
  {
    key: 'finance',
    label: 'Finance',
    icon: 'Landmark',
    items: [
      { href: '/finance', label: 'Analisi economica', perm: 'finance.analysis.view' },
      { href: '/finance/costi', label: 'Costi', perm: view('costs') },
      { href: '/finance/ricavi', label: 'Ricavi', perm: view('revenues') },
      { href: '/finance/flussi', label: 'Flussi di cassa', perm: 'finance.analysis.view' },
      { href: '/finance/budget', label: 'Budget', perm: view('budgets') },
      { href: '/finance/import', label: 'Importa da Excel', perm: 'finance.import.create' },
      { href: '/finance/categorie-costo', label: 'Categorie di costo', perm: view('costCategories') },
      { href: '/finance/categorie-ricavo', label: 'Categorie di ricavo', perm: view('revenueCategories') },
    ],
  },
  {
    key: 'safety',
    label: 'Safety',
    icon: 'ShieldCheck',
    items: [
      { href: '/safety', label: 'Cruscotto sicurezza', perm: ['safety.training.view', 'safety.record.view', 'safety.document.view', 'safety.fitness.view'] },
      { href: '/safety/documenti', label: 'Documenti di sicurezza', perm: view('safetyDocuments') },
      { href: '/safety/formazione', label: 'Formazione', perm: view('trainingRecords') },
      { href: '/safety/corsi', label: 'Catalogo corsi', perm: view('trainingCourses') },
      { href: '/safety/idoneita', label: 'Idoneità sanitarie', perm: view('medicalFitness') },
      { href: '/safety/dpi', label: 'Consegne DPI', perm: view('ppeDeliveries') },
      { href: '/safety/catalogo-dpi', label: 'Catalogo DPI', perm: view('ppeItems') },
      { href: '/safety/segnalazioni', label: 'NC e incidenti', perm: view('safetyRecords') },
    ],
  },
  {
    key: 'people',
    label: 'People',
    icon: 'Users',
    items: [
      { href: '/people', label: 'Situazione personale', perm: 'people.employee.view' },
      { href: '/people/dipendenti', label: 'Dipendenti', perm: view('employees') },
      { href: '/people/contratti', label: 'Contratti', perm: view('contracts') },
      { href: '/people/assegnazioni', label: 'Assegnazioni cantiere', perm: view('assignments') },
      { href: '/people/presenze', label: 'Presenze e assenze', perm: view('attendance') },
      { href: '/people/ore', label: 'Ore per commessa', perm: view('timesheets') },
      { href: '/people/ferie', label: 'Ferie e permessi', perm: view('leaves') },
      { href: '/people/ruoli', label: 'Ruoli aziendali', perm: view('jobRoles') },
    ],
  },
  {
    key: 'intelligence',
    label: 'Intelligence',
    icon: 'LineChart',
    items: [
      { href: '/intelligence', label: 'Cruscotto direzionale', perm: 'intelligence.dashboard.view' },
      { href: '/intelligence/report', label: 'Generatore di report', perm: 'intelligence.report.view' },
    ],
  },
  {
    key: 'core',
    label: 'Anagrafiche e documenti',
    icon: 'FolderOpen',
    items: [
      { href: '/anagrafiche/clienti', label: 'Clienti', perm: view('customers') },
      { href: '/anagrafiche/fornitori', label: 'Fornitori', perm: view('suppliers') },
      { href: '/anagrafiche/reparti', label: 'Reparti', perm: view('departments') },
      { href: '/anagrafiche/centri-di-costo', label: 'Centri di costo', perm: view('costCenters') },
      { href: '/documenti', label: 'Archivio documenti', perm: 'core.document.view' },
      { href: '/scadenze', label: 'Scadenzario' },
    ],
  },
  {
    key: 'settings',
    label: 'Impostazioni',
    icon: 'Settings',
    items: [
      { href: '/impostazioni/azienda', label: 'Aziende', perm: 'core.company.view' },
      { href: '/impostazioni/utenti', label: 'Utenti', perm: 'core.user.view' },
      { href: '/impostazioni/ruoli', label: 'Ruoli e permessi', perm: 'core.role.view' },
      { href: '/impostazioni/audit', label: 'Audit log', perm: 'core.audit.view' },
    ],
  },
];

export function allowed(perms: Set<string>, perm?: string | string[]) {
  if (!perm) return true;
  return (Array.isArray(perm) ? perm : [perm]).some((p) => perms.has(p));
}
