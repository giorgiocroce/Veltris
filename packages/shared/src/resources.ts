/**
 * Definizione dichiarativa delle risorse gestite da VELTRIS.
 * Una sola definizione alimenta: validazione API, query, permessi, form e tabelle dell'interfaccia,
 * esportazione Excel/PDF. Aggiungere una risorsa significa aggiungere una voce qui e un modello Prisma.
 */
import type { ModuleKey } from './permissions';

export type FieldType =
  | 'text'
  | 'textarea'
  | 'email'
  | 'number'
  | 'integer'
  | 'money'
  | 'percent'
  | 'date'
  | 'boolean'
  | 'select'
  | 'ref';

export interface SelectOption {
  value: string;
  label: string;
}

export interface FieldDef {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  options?: SelectOption[];
  /** chiave della risorsa referenziata, per i campi `ref` (nome campo = `<relazione>Id`) */
  ref?: ResourceKey;
  /** filtra le opzioni del ref in base al valore di un altro campo del form (es. sottocommessa per commessa) */
  dependsOn?: { field: string; param: string };
  /** mostrato nella tabella elenco */
  list?: boolean;
  /** utilizzabile come filtro nella tabella */
  filter?: boolean;
  /** dato riservato: visibile solo con `people.sensitive.view` */
  sensitive?: boolean;
  /** non modificabile dal form (calcolato o gestito da un flusso dedicato) */
  readOnly?: boolean;
  default?: unknown;
  min?: number;
  max?: number;
  maxLength?: number;
  help?: string;
}

export interface ResourceDef {
  key: ResourceKey;
  module: ModuleKey;
  /** risorsa del catalogo permessi: `${module}.${perm}.${azione}` */
  perm: string;
  model: string;
  label: string;
  labelPlural: string;
  titleFields: string[];
  fields: FieldDef[];
  searchFields: string[];
  defaultSort: { field: string; dir: 'asc' | 'desc' };
  /** campo che lega la risorsa a una commessa (per l'ambito "solo commesse assegnate") */
  projectField?: string;
  /** campo cantiere: con ambito "assegnate" si vedono solo i record dei cantieri delle proprie commesse (o senza cantiere) */
  siteField?: string;
  /** campo che lega la risorsa a un dipendente (un utente senza `people.employee.view` vede solo i propri record) */
  employeeField?: string;
  /** record non più modificabili quando il campo assume uno di questi valori */
  lockedWhen?: { field: string; values: string[] };
  /** il record ha un'azione di approvazione */
  approvable?: { field: string; from: string[]; to: string; rejectTo?: string; atField?: string; byField?: string };
  /** documenti allegabili */
  attachable?: boolean;
  /** pagina di dettaglio dedicata nell'interfaccia */
  detailPath?: string;
  /** codice progressivo generato automaticamente se vuoto */
  autoCode?: { field: string; prefix: string };
  note?: string;
}

const o = (...pairs: [string, string][]): SelectOption[] => pairs.map(([value, label]) => ({ value, label }));

export const OPTIONS = {
  projectStatus: o(['offerta', 'In offerta'], ['aperta', 'Aperta'], ['sospesa', 'Sospesa'], ['chiusa', 'Chiusa']),
  siteStatus: o(['da_aprire', 'Da aprire'], ['attivo', 'Attivo'], ['sospeso', 'Sospeso'], ['chiuso', 'Chiuso']),
  taskStatus: o(['da_fare', 'Da fare'], ['in_corso', 'In corso'], ['completata', 'Completata'], ['bloccata', 'Bloccata']),
  severity: o(['bassa', 'Bassa'], ['media', 'Media'], ['alta', 'Alta'], ['critica', 'Critica']),
  issueStatus: o(['aperta', 'Aperta'], ['in_lavorazione', 'In lavorazione'], ['risolta', 'Risolta'], ['chiusa', 'Chiusa']),
  approval: o(['bozza', 'Bozza'], ['approvato', 'Approvato']),
  budgetStatus: o(['bozza', 'Bozza'], ['approvato', 'Approvato'], ['superato', 'Superato']),
  supplierRole: o(['subappalto', 'Subappalto'], ['fornitura', 'Fornitura'], ['nolo', 'Nolo'], ['prestazione', 'Prestazione professionale']),
  supplierCategory: o(['fornitore', 'Fornitore'], ['subappaltatore', 'Subappaltatore'], ['noleggiatore', 'Noleggiatore'], ['professionista', 'Professionista']),
  customerKind: o(['privato', 'Privato'], ['pubblico', 'Ente pubblico']),
  costKind: o(['materiali', 'Materiali'], ['manodopera', 'Manodopera'], ['noli', 'Noli'], ['subappalti', 'Subappalti'], ['servizi', 'Servizi'], ['generali', 'Spese generali']),
  revenueKind: o(['fattura', 'Fattura'], ['sal', 'SAL'], ['variante', 'Variante'], ['altro', 'Altro']),
  origin: o(['manuale', 'Manuale'], ['import', 'Importazione'], ['timesheet', 'Ore commessa']),
  budgetLineType: o(['costo', 'Costo'], ['ricavo', 'Ricavo']),
  employeeStatus: o(['attivo', 'Attivo'], ['cessato', 'Cessato']),
  contractType: o(['indeterminato', 'Tempo indeterminato'], ['determinato', 'Tempo determinato'], ['apprendistato', 'Apprendistato'], ['somministrazione', 'Somministrazione'], ['collaborazione', 'Collaborazione']),
  attendanceType: o(['presenza', 'Presenza'], ['ferie', 'Ferie'], ['permesso', 'Permesso'], ['malattia', 'Malattia'], ['infortunio', 'Infortunio'], ['altro', 'Altro']),
  leaveType: o(['ferie', 'Ferie'], ['permesso', 'Permesso'], ['rol', 'ROL'], ['altro', 'Altro']),
  leaveStatus: o(['richiesta', 'Richiesta'], ['approvata', 'Approvata'], ['rifiutata', 'Rifiutata']),
  safetyDocType: o(['DVR', 'DVR'], ['POS', 'POS'], ['PSC', 'PSC'], ['DUVRI', 'DUVRI'], ['PIMUS', 'PiMUS'], ['altro', 'Altro']),
  safetyDocStatus: o(['bozza', 'Bozza'], ['valido', 'Valido'], ['da_aggiornare', 'Da aggiornare'], ['superato', 'Superato']),
  ppeCategory: o(['I', 'Categoria I'], ['II', 'Categoria II'], ['III', 'Categoria III']),
  trainingOutcome: o(['superato', 'Superato'], ['frequentato', 'Frequentato'], ['non_superato', 'Non superato']),
  fitnessJudgement: o(
    ['idoneo', 'Idoneo'],
    ['idoneo_con_prescrizioni', 'Idoneo con prescrizioni'],
    ['idoneo_con_limitazioni', 'Idoneo con limitazioni'],
    ['non_idoneo_temporaneo', 'Non idoneo temporaneamente'],
    ['non_idoneo', 'Non idoneo'],
  ),
  safetyRecordType: o(['non_conformita', 'Non conformità'], ['incidente', 'Incidente'], ['quasi_incidente', 'Quasi incidente'], ['segnalazione', 'Segnalazione']),
  safetyRecordStatus: o(['aperta', 'Aperta'], ['in_lavorazione', 'In lavorazione'], ['chiusa', 'Chiusa']),
};

export type ResourceKey =
  | 'customers'
  | 'suppliers'
  | 'departments'
  | 'costCenters'
  | 'projects'
  | 'subprojects'
  | 'sites'
  | 'projectSuppliers'
  | 'tasks'
  | 'workProgress'
  | 'issues'
  | 'costCategories'
  | 'revenueCategories'
  | 'budgets'
  | 'budgetLines'
  | 'costs'
  | 'revenues'
  | 'employees'
  | 'jobRoles'
  | 'contracts'
  | 'assignments'
  | 'attendance'
  | 'timesheets'
  | 'leaves'
  | 'safetyDocuments'
  | 'ppeItems'
  | 'ppeDeliveries'
  | 'trainingCourses'
  | 'trainingRecords'
  | 'medicalFitness'
  | 'safetyRecords';

const code = (required = true): FieldDef => ({ name: 'code', label: 'Codice', type: 'text', required, list: true, maxLength: 40 });
const name: FieldDef = { name: 'name', label: 'Denominazione', type: 'text', required: true, list: true, maxLength: 200 };
const notes: FieldDef = { name: 'notes', label: 'Note', type: 'textarea' };
const projectRef = (required = true): FieldDef => ({ name: 'projectId', label: 'Commessa', type: 'ref', ref: 'projects', required, list: true, filter: true });
const subprojectRef: FieldDef = { name: 'subprojectId', label: 'Sottocommessa', type: 'ref', ref: 'subprojects', dependsOn: { field: 'projectId', param: 'projectId' }, filter: true };
const employeeRef = (label = 'Dipendente', required = true): FieldDef => ({ name: 'employeeId', label, type: 'ref', ref: 'employees', required, list: true, filter: true });
const siteRef = (required = false): FieldDef => ({ name: 'siteId', label: 'Cantiere', type: 'ref', ref: 'sites', required, list: true, filter: true });

const defs: ResourceDef[] = [
  // ─────────── Anagrafiche condivise ───────────
  {
    key: 'customers', module: 'core', perm: 'customer', model: 'customer', label: 'Cliente', labelPlural: 'Clienti',
    titleFields: ['name'], searchFields: ['name', 'code', 'vatNumber'], defaultSort: { field: 'name', dir: 'asc' }, attachable: true,
    autoCode: { field: 'code', prefix: 'CL' },
    fields: [
      code(false), name,
      { name: 'kind', label: 'Tipo', type: 'select', options: OPTIONS.customerKind, default: 'privato', list: true, filter: true },
      { name: 'vatNumber', label: 'Partita IVA', type: 'text', list: true, maxLength: 20 },
      { name: 'taxCode', label: 'Codice fiscale', type: 'text', maxLength: 20 },
      { name: 'email', label: 'Email', type: 'email', list: true },
      { name: 'pec', label: 'PEC', type: 'email' },
      { name: 'phone', label: 'Telefono', type: 'text' },
      { name: 'address', label: 'Indirizzo', type: 'text' },
      notes,
    ],
  },
  {
    key: 'suppliers', module: 'core', perm: 'supplier', model: 'supplier', label: 'Fornitore', labelPlural: 'Fornitori',
    titleFields: ['name'], searchFields: ['name', 'code', 'vatNumber'], defaultSort: { field: 'name', dir: 'asc' }, attachable: true,
    autoCode: { field: 'code', prefix: 'FO' },
    fields: [
      code(false), name,
      { name: 'category', label: 'Categoria', type: 'select', options: OPTIONS.supplierCategory, default: 'fornitore', list: true, filter: true },
      { name: 'vatNumber', label: 'Partita IVA', type: 'text', list: true, maxLength: 20 },
      { name: 'taxCode', label: 'Codice fiscale', type: 'text' },
      { name: 'email', label: 'Email', type: 'email' },
      { name: 'pec', label: 'PEC', type: 'email' },
      { name: 'phone', label: 'Telefono', type: 'text' },
      { name: 'address', label: 'Indirizzo', type: 'text' },
      { name: 'durcExpiry', label: 'Scadenza DURC', type: 'date', list: true },
      { name: 'creditLicense', label: 'Patente a crediti (n.)', type: 'text', help: 'Art. 27 D.Lgs. 81/08, per imprese e autonomi che operano nei cantieri' },
      { name: 'creditLicenseExpiry', label: 'Verifica patente a crediti entro', type: 'date' },
      notes,
    ],
  },
  {
    key: 'departments', module: 'core', perm: 'department', model: 'department', label: 'Reparto', labelPlural: 'Reparti',
    titleFields: ['name'], searchFields: ['name', 'code'], defaultSort: { field: 'code', dir: 'asc' },
    fields: [code(), name, { name: 'managerId', label: 'Responsabile', type: 'ref', ref: 'employees', list: true }],
  },
  {
    key: 'costCenters', module: 'core', perm: 'costCenter', model: 'costCenter', label: 'Centro di costo', labelPlural: 'Centri di costo',
    titleFields: ['code', 'name'], searchFields: ['name', 'code'], defaultSort: { field: 'code', dir: 'asc' },
    fields: [code(), name, { name: 'parentId', label: 'Centro padre', type: 'ref', ref: 'costCenters', list: true }],
  },

  // ─────────── Operations ───────────
  {
    key: 'projects', module: 'operations', perm: 'project', model: 'project', label: 'Commessa', labelPlural: 'Commesse',
    titleFields: ['code', 'name'], searchFields: ['name', 'code', 'cig', 'cup'], defaultSort: { field: 'code', dir: 'desc' },
    projectField: 'id', attachable: true, detailPath: '/operations/commesse', autoCode: { field: 'code', prefix: 'C' },
    fields: [
      { ...code(false), help: 'Lasciare vuoto per generarlo automaticamente' },
      name,
      { name: 'customerId', label: 'Cliente', type: 'ref', ref: 'customers', list: true, filter: true },
      { name: 'managerId', label: 'Responsabile di commessa', type: 'ref', ref: 'employees', list: true, filter: true },
      { name: 'status', label: 'Stato', type: 'select', options: OPTIONS.projectStatus, default: 'offerta', list: true, filter: true, required: true },
      { name: 'startDate', label: 'Data inizio', type: 'date', list: true },
      { name: 'endDate', label: 'Data fine prevista', type: 'date', list: true },
      { name: 'contractAmount', label: 'Importo contrattuale', type: 'money', list: true },
      { name: 'costCenterId', label: 'Centro di costo', type: 'ref', ref: 'costCenters', filter: true },
      { name: 'cig', label: 'CIG', type: 'text' },
      { name: 'cup', label: 'CUP', type: 'text' },
      { name: 'description', label: 'Descrizione', type: 'textarea' },
    ],
    note: 'Budget iniziale, ricavi, costi e margine previsti derivano dal budget in versione 0 (modulo Finance).',
  },
  {
    key: 'subprojects', module: 'operations', perm: 'project', model: 'subproject', label: 'Sottocommessa', labelPlural: 'Sottocommesse',
    titleFields: ['code', 'name'], searchFields: ['name', 'code'], defaultSort: { field: 'code', dir: 'asc' }, projectField: 'projectId',
    fields: [
      projectRef(), code(), name,
      { name: 'parentId', label: 'Sottocommessa padre', type: 'ref', ref: 'subprojects', dependsOn: { field: 'projectId', param: 'projectId' } },
      { name: 'sortOrder', label: 'Ordine', type: 'integer', default: 0 },
    ],
  },
  {
    key: 'sites', module: 'operations', perm: 'site', model: 'constructionSite', label: 'Cantiere', labelPlural: 'Cantieri',
    titleFields: ['code', 'name'], searchFields: ['name', 'code', 'city', 'address'], defaultSort: { field: 'code', dir: 'asc' },
    projectField: 'projectId', attachable: true, autoCode: { field: 'code', prefix: 'CA' },
    fields: [
      projectRef(), { ...code(false), help: 'Lasciare vuoto per generarlo automaticamente' }, name,
      { name: 'address', label: 'Indirizzo', type: 'text' },
      { name: 'city', label: 'Comune', type: 'text', list: true },
      { name: 'status', label: 'Stato', type: 'select', options: OPTIONS.siteStatus, default: 'da_aprire', list: true, filter: true, required: true },
      { name: 'managerId', label: 'Responsabile di cantiere', type: 'ref', ref: 'employees', list: true, filter: true },
      { name: 'openDate', label: 'Data apertura', type: 'date', list: true },
      { name: 'closeDate', label: 'Data chiusura', type: 'date' },
    ],
  },
  {
    key: 'projectSuppliers', module: 'operations', perm: 'project', model: 'projectSupplier', label: 'Fornitore di commessa', labelPlural: 'Fornitori di commessa',
    titleFields: ['role'], searchFields: ['notes'], defaultSort: { field: 'createdAt', dir: 'desc' }, projectField: 'projectId',
    fields: [
      projectRef(),
      { name: 'supplierId', label: 'Fornitore', type: 'ref', ref: 'suppliers', required: true, list: true, filter: true },
      { name: 'role', label: 'Ruolo', type: 'select', options: OPTIONS.supplierRole, default: 'fornitura', list: true, filter: true, required: true },
      { name: 'amount', label: 'Importo affidato', type: 'money', list: true },
      notes,
    ],
  },
  {
    key: 'tasks', module: 'operations', perm: 'task', model: 'task', label: 'Attività', labelPlural: 'Attività',
    titleFields: ['title'], searchFields: ['title', 'description'], defaultSort: { field: 'endDate', dir: 'asc' }, projectField: 'projectId',
    fields: [
      projectRef(), subprojectRef,
      { name: 'title', label: 'Titolo', type: 'text', required: true, list: true },
      { name: 'assigneeId', label: 'Assegnata a', type: 'ref', ref: 'employees', list: true, filter: true },
      { name: 'startDate', label: 'Inizio', type: 'date', list: true },
      { name: 'endDate', label: 'Fine', type: 'date', list: true },
      { name: 'progress', label: 'Completamento %', type: 'integer', min: 0, max: 100, default: 0, list: true },
      { name: 'status', label: 'Stato', type: 'select', options: OPTIONS.taskStatus, default: 'da_fare', list: true, filter: true, required: true },
      { name: 'description', label: 'Descrizione', type: 'textarea' },
    ],
  },
  {
    key: 'workProgress', module: 'operations', perm: 'sal', model: 'workProgress', label: 'SAL', labelPlural: 'Stati avanzamento lavori',
    titleFields: ['number'], searchFields: ['notes'], defaultSort: { field: 'date', dir: 'desc' }, projectField: 'projectId', attachable: true,
    lockedWhen: { field: 'status', values: ['approvato'] },
    approvable: { field: 'status', from: ['bozza'], to: 'approvato', atField: 'approvedAt', byField: 'approvedById' },
    fields: [
      projectRef(), subprojectRef,
      { name: 'number', label: 'Numero SAL', type: 'integer', required: true, list: true, min: 1 },
      { name: 'date', label: 'Data', type: 'date', required: true, list: true, filter: true },
      { name: 'periodFrom', label: 'Periodo dal', type: 'date' },
      { name: 'periodTo', label: 'Periodo al', type: 'date' },
      { name: 'percent', label: 'Avanzamento %', type: 'percent', required: true, min: 0, max: 100, list: true },
      { name: 'amount', label: 'Produzione maturata', type: 'money', required: true, list: true },
      { name: 'status', label: 'Stato', type: 'select', options: OPTIONS.approval, default: 'bozza', readOnly: true, list: true, filter: true },
      notes,
    ],
  },
  {
    key: 'issues', module: 'operations', perm: 'issue', model: 'issue', label: 'Problematica', labelPlural: 'Registro problematiche',
    titleFields: ['title'], searchFields: ['title', 'description'], defaultSort: { field: 'createdAt', dir: 'desc' }, projectField: 'projectId',
    attachable: true,
    fields: [
      projectRef(), { ...siteRef(), dependsOn: { field: 'projectId', param: 'projectId' } },
      { name: 'title', label: 'Titolo', type: 'text', required: true, list: true },
      { name: 'severity', label: 'Gravità', type: 'select', options: OPTIONS.severity, default: 'media', list: true, filter: true, required: true },
      { name: 'status', label: 'Stato', type: 'select', options: OPTIONS.issueStatus, default: 'aperta', list: true, filter: true, required: true },
      { name: 'ownerId', label: 'Responsabile', type: 'ref', ref: 'employees', list: true },
      { name: 'dueDate', label: 'Risolvere entro', type: 'date', list: true },
      { name: 'description', label: 'Descrizione', type: 'textarea' },
    ],
  },

  // ─────────── Finance ───────────
  {
    key: 'costCategories', module: 'finance', perm: 'category', model: 'costCategory', label: 'Categoria di costo', labelPlural: 'Categorie di costo',
    titleFields: ['code', 'name'], searchFields: ['name', 'code'], defaultSort: { field: 'code', dir: 'asc' },
    fields: [
      code(), name,
      { name: 'kind', label: 'Tipologia', type: 'select', options: OPTIONS.costKind, default: 'materiali', list: true, filter: true, required: true },
      { name: 'parentId', label: 'Categoria padre', type: 'ref', ref: 'costCategories', list: true },
    ],
  },
  {
    key: 'revenueCategories', module: 'finance', perm: 'category', model: 'revenueCategory', label: 'Categoria di ricavo', labelPlural: 'Categorie di ricavo',
    titleFields: ['code', 'name'], searchFields: ['name', 'code'], defaultSort: { field: 'code', dir: 'asc' },
    fields: [code(), name],
  },
  {
    key: 'budgets', module: 'finance', perm: 'budget', model: 'budget', label: 'Budget', labelPlural: 'Budget',
    titleFields: ['name'], searchFields: ['name'], defaultSort: { field: 'createdAt', dir: 'desc' }, projectField: 'projectId',
    lockedWhen: { field: 'status', values: ['approvato', 'superato'] },
    approvable: { field: 'status', from: ['bozza'], to: 'approvato', atField: 'approvedAt', byField: 'approvedById' },
    detailPath: '/finance/budget',
    fields: [
      projectRef(),
      { name: 'versionNo', label: 'Versione', type: 'integer', required: true, min: 0, list: true, help: '0 = budget iniziale, 1..n = revisioni' },
      name,
      { name: 'status', label: 'Stato', type: 'select', options: OPTIONS.budgetStatus, default: 'bozza', readOnly: true, list: true, filter: true },
      notes,
    ],
  },
  {
    key: 'budgetLines', module: 'finance', perm: 'budget', model: 'budgetLine', label: 'Voce di budget', labelPlural: 'Voci di budget',
    titleFields: ['description'], searchFields: ['description'], defaultSort: { field: 'createdAt', dir: 'asc' },
    fields: [
      { name: 'budgetId', label: 'Budget', type: 'ref', ref: 'budgets', required: true, filter: true },
      { name: 'type', label: 'Tipo', type: 'select', options: OPTIONS.budgetLineType, required: true, list: true, filter: true },
      { name: 'subprojectId', label: 'Sottocommessa', type: 'ref', ref: 'subprojects', list: true },
      { name: 'costCategoryId', label: 'Categoria di costo', type: 'ref', ref: 'costCategories', list: true },
      { name: 'revenueCategoryId', label: 'Categoria di ricavo', type: 'ref', ref: 'revenueCategories', list: true },
      { name: 'description', label: 'Descrizione', type: 'text', list: true },
      { name: 'quantity', label: 'Quantità', type: 'number' },
      { name: 'unitPrice', label: 'Prezzo unitario', type: 'number' },
      { name: 'amount', label: 'Importo', type: 'money', required: true, list: true },
    ],
  },
  {
    key: 'costs', module: 'finance', perm: 'cost', model: 'cost', label: 'Costo', labelPlural: 'Costi',
    titleFields: ['description'], searchFields: ['description', 'documentNumber'], defaultSort: { field: 'date', dir: 'desc' },
    projectField: 'projectId', attachable: true, lockedWhen: { field: 'origin', values: ['timesheet'] },
    fields: [
      { name: 'date', label: 'Data competenza', type: 'date', required: true, list: true, filter: true },
      { name: 'description', label: 'Descrizione', type: 'text', required: true, list: true },
      { name: 'amount', label: 'Importo', type: 'money', required: true, list: true },
      { ...projectRef(false) },
      subprojectRef,
      { name: 'categoryId', label: 'Categoria di costo', type: 'ref', ref: 'costCategories', list: true, filter: true },
      { name: 'supplierId', label: 'Fornitore', type: 'ref', ref: 'suppliers', list: true, filter: true },
      { name: 'costCenterId', label: 'Centro di costo', type: 'ref', ref: 'costCenters', filter: true },
      { name: 'documentNumber', label: 'N. documento', type: 'text' },
      { name: 'dueDate', label: 'Scadenza pagamento', type: 'date', list: true, filter: true, help: 'Alimenta i flussi di cassa' },
      { name: 'paidAt', label: 'Pagato il', type: 'date', filter: true, help: 'Vuoto finché non è pagato' },
      { name: 'origin', label: 'Origine', type: 'select', options: OPTIONS.origin, readOnly: true, list: true, filter: true, default: 'manuale' },
    ],
  },
  {
    key: 'revenues', module: 'finance', perm: 'revenue', model: 'revenue', label: 'Ricavo', labelPlural: 'Ricavi',
    titleFields: ['description'], searchFields: ['description', 'documentNumber'], defaultSort: { field: 'date', dir: 'desc' },
    projectField: 'projectId', attachable: true,
    fields: [
      { name: 'date', label: 'Data competenza', type: 'date', required: true, list: true, filter: true },
      { name: 'description', label: 'Descrizione', type: 'text', required: true, list: true },
      { name: 'amount', label: 'Importo', type: 'money', required: true, list: true },
      { name: 'kind', label: 'Tipo', type: 'select', options: OPTIONS.revenueKind, default: 'fattura', list: true, filter: true, required: true },
      { name: 'invoiced', label: 'Fatturato', type: 'boolean', default: true, list: true, filter: true },
      { ...projectRef(false) },
      subprojectRef,
      { name: 'categoryId', label: 'Categoria di ricavo', type: 'ref', ref: 'revenueCategories', filter: true },
      { name: 'customerId', label: 'Cliente', type: 'ref', ref: 'customers', list: true, filter: true },
      { name: 'workProgressId', label: 'SAL collegato', type: 'ref', ref: 'workProgress', dependsOn: { field: 'projectId', param: 'projectId' } },
      { name: 'documentNumber', label: 'N. documento', type: 'text' },
      { name: 'dueDate', label: 'Scadenza incasso', type: 'date', list: true, filter: true, help: 'Alimenta i flussi di cassa' },
      { name: 'collectedAt', label: 'Incassato il', type: 'date', filter: true, help: 'Vuoto finché non è incassato' },
      { name: 'origin', label: 'Origine', type: 'select', options: OPTIONS.origin, readOnly: true, filter: true, default: 'manuale' },
    ],
  },

  // ─────────── People ───────────
  {
    key: 'employees', module: 'people', perm: 'employee', model: 'employee', label: 'Dipendente', labelPlural: 'Dipendenti',
    titleFields: ['lastName', 'firstName'], searchFields: ['lastName', 'firstName', 'code', 'taxCode'], defaultSort: { field: 'lastName', dir: 'asc' },
    attachable: true, detailPath: '/people/dipendenti', employeeField: 'id', autoCode: { field: 'code', prefix: 'M' },
    fields: [
      { name: 'code', label: 'Matricola', type: 'text', list: true, help: 'Lasciare vuoto per generarla automaticamente' },
      { name: 'lastName', label: 'Cognome', type: 'text', required: true, list: true },
      { name: 'firstName', label: 'Nome', type: 'text', required: true, list: true },
      { name: 'taxCode', label: 'Codice fiscale', type: 'text', sensitive: true, maxLength: 16 },
      { name: 'birthDate', label: 'Data di nascita', type: 'date', sensitive: true },
      { name: 'email', label: 'Email', type: 'email' },
      { name: 'phone', label: 'Telefono', type: 'text' },
      { name: 'address', label: 'Indirizzo', type: 'text', sensitive: true },
      { name: 'qualification', label: 'Qualifica', type: 'text', list: true },
      { name: 'departmentId', label: 'Reparto', type: 'ref', ref: 'departments', list: true, filter: true },
      { name: 'jobRoleId', label: 'Ruolo aziendale', type: 'ref', ref: 'jobRoles', filter: true },
      { name: 'hireDate', label: 'Data assunzione', type: 'date', list: true },
      { name: 'status', label: 'Stato', type: 'select', options: OPTIONS.employeeStatus, default: 'attivo', list: true, filter: true, required: true },
    ],
  },
  {
    key: 'jobRoles', module: 'people', perm: 'employee', model: 'jobRole', label: 'Ruolo aziendale', labelPlural: 'Ruoli aziendali',
    titleFields: ['name'], searchFields: ['name'], defaultSort: { field: 'name', dir: 'asc' },
    fields: [name, { name: 'level', label: 'Livello', type: 'text', list: true }],
  },
  {
    key: 'contracts', module: 'people', perm: 'contract', model: 'contract', label: 'Contratto', labelPlural: 'Contratti',
    titleFields: ['type'], searchFields: ['ccnl'], defaultSort: { field: 'startDate', dir: 'desc' }, employeeField: 'employeeId', attachable: true,
    fields: [
      employeeRef(),
      { name: 'type', label: 'Tipo contratto', type: 'select', options: OPTIONS.contractType, default: 'indeterminato', required: true, list: true, filter: true },
      { name: 'jobRoleId', label: 'Ruolo', type: 'ref', ref: 'jobRoles' },
      { name: 'ccnl', label: 'CCNL', type: 'text', list: true },
      { name: 'level', label: 'Livello', type: 'text' },
      { name: 'startDate', label: 'Inizio', type: 'date', required: true, list: true },
      { name: 'endDate', label: 'Scadenza', type: 'date', list: true, filter: true },
      { name: 'weeklyHours', label: 'Ore settimanali', type: 'number', default: 40 },
      { name: 'hourlyCost', label: 'Costo orario aziendale', type: 'money', sensitive: true, help: 'Usato per valorizzare le ore imputate alle commesse' },
    ],
  },
  {
    key: 'assignments', module: 'people', perm: 'assignment', model: 'siteAssignment', label: 'Assegnazione a cantiere', labelPlural: 'Assegnazioni a cantiere',
    titleFields: ['startDate'], searchFields: ['notes'], defaultSort: { field: 'startDate', dir: 'desc' }, employeeField: 'employeeId', siteField: 'siteId',
    fields: [
      employeeRef(), siteRef(true),
      { name: 'startDate', label: 'Dal', type: 'date', required: true, list: true },
      { name: 'endDate', label: 'Al', type: 'date', list: true },
      notes,
    ],
  },
  {
    key: 'attendance', module: 'people', perm: 'attendance', model: 'attendance', label: 'Presenza', labelPlural: 'Presenze e assenze',
    titleFields: ['date'], searchFields: ['notes'], defaultSort: { field: 'date', dir: 'desc' }, employeeField: 'employeeId',
    note: 'La causale di malattia registra solo il tipo di assenza, mai la diagnosi.',
    fields: [
      employeeRef(),
      { name: 'date', label: 'Data', type: 'date', required: true, list: true, filter: true },
      { name: 'type', label: 'Tipo', type: 'select', options: OPTIONS.attendanceType, default: 'presenza', required: true, list: true, filter: true },
      { name: 'ordinaryHours', label: 'Ore ordinarie', type: 'number', min: 0, max: 24, default: 8, list: true },
      { name: 'overtimeHours', label: 'Ore straordinarie', type: 'number', min: 0, max: 24, default: 0, list: true },
      notes,
    ],
  },
  {
    key: 'timesheets', module: 'people', perm: 'timesheet', model: 'timesheetEntry', label: 'Ore su commessa', labelPlural: 'Ore per commessa',
    titleFields: ['date'], searchFields: ['description'], defaultSort: { field: 'date', dir: 'desc' }, employeeField: 'employeeId', projectField: 'projectId',
    lockedWhen: { field: 'status', values: ['approvato'] },
    approvable: { field: 'status', from: ['bozza'], to: 'approvato', atField: 'approvedAt', byField: 'approvedById' },
    note: "All'approvazione le ore diventano costo di manodopera della commessa, al costo orario del contratto in vigore.",
    fields: [
      employeeRef(), projectRef(), subprojectRef,
      { name: 'date', label: 'Data', type: 'date', required: true, list: true, filter: true },
      { name: 'hours', label: 'Ore', type: 'number', required: true, min: 0.25, max: 24, list: true },
      { name: 'description', label: 'Lavorazione', type: 'text', list: true },
      { name: 'status', label: 'Stato', type: 'select', options: OPTIONS.approval, default: 'bozza', readOnly: true, list: true, filter: true },
    ],
  },
  {
    key: 'leaves', module: 'people', perm: 'leave', model: 'leaveRequest', label: 'Richiesta ferie/permesso', labelPlural: 'Ferie e permessi',
    titleFields: ['type'], searchFields: ['notes'], defaultSort: { field: 'fromDate', dir: 'desc' }, employeeField: 'employeeId',
    lockedWhen: { field: 'status', values: ['approvata', 'rifiutata'] },
    approvable: { field: 'status', from: ['richiesta'], to: 'approvata', rejectTo: 'rifiutata', atField: 'approvedAt', byField: 'approvedById' },
    fields: [
      employeeRef(),
      { name: 'type', label: 'Tipo', type: 'select', options: OPTIONS.leaveType, default: 'ferie', required: true, list: true, filter: true },
      { name: 'fromDate', label: 'Dal', type: 'date', required: true, list: true },
      { name: 'toDate', label: 'Al', type: 'date', required: true, list: true },
      { name: 'hours', label: 'Ore (per permessi)', type: 'number', min: 0 },
      { name: 'status', label: 'Stato', type: 'select', options: OPTIONS.leaveStatus, default: 'richiesta', readOnly: true, list: true, filter: true },
      notes,
    ],
  },

  // ─────────── Safety ───────────
  {
    key: 'safetyDocuments', module: 'safety', perm: 'document', model: 'safetyDocument', label: 'Documento di sicurezza', labelPlural: 'Documenti di sicurezza',
    titleFields: ['type', 'title'], searchFields: ['title', 'revision'], defaultSort: { field: 'reviewDate', dir: 'asc' }, attachable: true, siteField: 'siteId',
    fields: [
      { name: 'type', label: 'Tipo', type: 'select', options: OPTIONS.safetyDocType, required: true, list: true, filter: true },
      { name: 'title', label: 'Titolo', type: 'text', required: true, list: true },
      { name: 'revision', label: 'Revisione', type: 'text', list: true },
      { name: 'issueDate', label: 'Data emissione', type: 'date' },
      { name: 'reviewDate', label: 'Revisione entro', type: 'date', list: true },
      { name: 'status', label: 'Stato', type: 'select', options: OPTIONS.safetyDocStatus, default: 'valido', required: true, list: true, filter: true },
      siteRef(),
      { name: 'supplierId', label: 'Impresa (POS subappaltatore)', type: 'ref', ref: 'suppliers', list: true, filter: true },
      notes,
    ],
  },
  {
    key: 'ppeItems', module: 'safety', perm: 'ppe', model: 'ppeItem', label: 'DPI', labelPlural: 'Catalogo DPI',
    titleFields: ['name'], searchFields: ['name', 'standard'], defaultSort: { field: 'name', dir: 'asc' },
    fields: [
      name,
      { name: 'category', label: 'Categoria', type: 'select', options: OPTIONS.ppeCategory, default: 'I', list: true, filter: true },
      { name: 'standard', label: 'Norma di riferimento', type: 'text', list: true },
      { name: 'replaceMonths', label: 'Sostituzione ogni (mesi)', type: 'integer', min: 1, list: true },
    ],
  },
  {
    key: 'ppeDeliveries', module: 'safety', perm: 'ppe', model: 'ppeDelivery', label: 'Consegna DPI', labelPlural: 'Consegne DPI',
    titleFields: ['deliveredAt'], searchFields: ['size'], defaultSort: { field: 'deliveredAt', dir: 'desc' }, employeeField: 'employeeId', attachable: true,
    fields: [
      employeeRef(),
      { name: 'ppeItemId', label: 'DPI', type: 'ref', ref: 'ppeItems', required: true, list: true, filter: true },
      { name: 'deliveredAt', label: 'Data consegna', type: 'date', required: true, list: true },
      { name: 'quantity', label: 'Quantità', type: 'integer', default: 1, min: 1, list: true },
      { name: 'size', label: 'Taglia', type: 'text' },
      { name: 'replaceBy', label: 'Sostituire entro', type: 'date', list: true, help: 'Se vuota, calcolata dalla periodicità del DPI' },
      { name: 'signed', label: 'Ricevuta firmata', type: 'boolean', default: false, list: true },
    ],
  },
  {
    key: 'trainingCourses', module: 'safety', perm: 'training', model: 'trainingCourse', label: 'Corso', labelPlural: 'Catalogo corsi',
    titleFields: ['name'], searchFields: ['name', 'reference'], defaultSort: { field: 'name', dir: 'asc' },
    note: 'Durate e validità sono configurabili perché cambiano con gli accordi Stato-Regioni.',
    fields: [
      name,
      { name: 'reference', label: 'Riferimento normativo', type: 'text', list: true },
      { name: 'hours', label: 'Durata (ore)', type: 'number', list: true },
      { name: 'validityYears', label: 'Validità (anni)', type: 'integer', min: 1, list: true },
    ],
  },
  {
    key: 'trainingRecords', module: 'safety', perm: 'training', model: 'trainingRecord', label: 'Attestato', labelPlural: 'Registro formazione',
    titleFields: ['date'], searchFields: ['provider'], defaultSort: { field: 'expiresAt', dir: 'asc' }, employeeField: 'employeeId', attachable: true,
    fields: [
      employeeRef(),
      { name: 'courseId', label: 'Corso', type: 'ref', ref: 'trainingCourses', required: true, list: true, filter: true },
      { name: 'date', label: 'Data', type: 'date', required: true, list: true },
      { name: 'expiresAt', label: 'Scadenza', type: 'date', list: true, help: 'Se vuota, calcolata dalla validità del corso' },
      { name: 'outcome', label: 'Esito', type: 'select', options: OPTIONS.trainingOutcome, default: 'superato', list: true },
      { name: 'provider', label: 'Ente formatore', type: 'text' },
    ],
  },
  {
    key: 'medicalFitness', module: 'safety', perm: 'fitness', model: 'medicalFitness', label: 'Giudizio di idoneità', labelPlural: 'Idoneità sanitarie',
    titleFields: ['visitDate'], searchFields: ['prescriptions'], defaultSort: { field: 'nextVisitDate', dir: 'asc' }, employeeField: 'employeeId', attachable: true,
    note: 'Si registra solo il giudizio di idoneità e la scadenza. Diagnosi e referti restano al medico competente (art. 9 GDPR, art. 25 D.Lgs. 81/08).',
    fields: [
      employeeRef(),
      { name: 'visitDate', label: 'Data visita', type: 'date', required: true, list: true },
      { name: 'judgement', label: 'Giudizio', type: 'select', options: OPTIONS.fitnessJudgement, required: true, list: true, filter: true },
      { name: 'prescriptions', label: 'Prescrizioni o limitazioni', type: 'textarea', help: 'Solo quanto riportato nel giudizio, senza dati clinici' },
      { name: 'nextVisitDate', label: 'Prossima visita', type: 'date', list: true },
    ],
  },
  {
    key: 'safetyRecords', module: 'safety', perm: 'record', model: 'safetyRecord', label: 'Segnalazione', labelPlural: 'Non conformità e incidenti',
    titleFields: ['title'], searchFields: ['title', 'description'], defaultSort: { field: 'date', dir: 'desc' }, projectField: 'projectId', attachable: true,
    note: 'Registro interno a fini di analisi: non sostituisce la denuncia di infortunio all’INAIL.',
    fields: [
      { name: 'type', label: 'Tipo', type: 'select', options: OPTIONS.safetyRecordType, required: true, list: true, filter: true },
      { name: 'date', label: 'Data', type: 'date', required: true, list: true, filter: true },
      { name: 'title', label: 'Titolo', type: 'text', required: true, list: true },
      { name: 'severity', label: 'Gravità', type: 'select', options: OPTIONS.severity, default: 'media', list: true, filter: true },
      { name: 'status', label: 'Stato', type: 'select', options: OPTIONS.safetyRecordStatus, default: 'aperta', list: true, filter: true },
      { ...projectRef(false) },
      { ...siteRef(), dependsOn: { field: 'projectId', param: 'projectId' } },
      { name: 'employeeId', label: 'Persona coinvolta', type: 'ref', ref: 'employees' },
      { name: 'daysLost', label: 'Giorni di assenza', type: 'integer', min: 0 },
      { name: 'dueDate', label: 'Azione correttiva entro', type: 'date' },
      { name: 'description', label: 'Descrizione', type: 'textarea' },
      { name: 'correctiveAction', label: 'Azione correttiva', type: 'textarea' },
    ],
  },
];

export const RESOURCES: Record<ResourceKey, ResourceDef> = Object.fromEntries(defs.map((d) => [d.key, d])) as Record<
  ResourceKey,
  ResourceDef
>;

export function getResource(key: string): ResourceDef | undefined {
  return (RESOURCES as Record<string, ResourceDef>)[key];
}

/** Nome della relazione Prisma per un campo `xxxId`. */
export function relationName(fieldName: string): string {
  return fieldName.replace(/Id$/, '');
}

export function titleOf(def: ResourceDef, row: Record<string, unknown> | null | undefined): string {
  if (!row) return '';
  return def.titleFields
    .map((f) => {
      const v = row[f];
      if (v == null) return '';
      if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10).split('-').reverse().join('/');
      const field = def.fields.find((x) => x.name === f);
      if (field?.options) return field.options.find((o) => o.value === v)?.label ?? String(v);
      return String(v);
    })
    .filter(Boolean)
    .join(' · ');
}
