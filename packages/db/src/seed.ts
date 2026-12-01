/**
 * Dati dimostrativi VELTRIS.
 * Crea un gruppo d'impresa edile con due società, un secondo cliente separato (per verificare l'isolamento),
 * un utente per ogni ruolo e circa due anni di dati economici, operativi, del personale e della sicurezza.
 * Tutti i dati sono inventati e generati in modo deterministico.
 *
 * Uso: DATABASE_URL=... node dist/seed.js            (solo su database vuoto)
 *      DATABASE_URL=... node dist/seed.js --reset    (CANCELLA tutti i dati e ricrea quelli dimostrativi)
 */
import { PrismaClient, Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { provisionTenant, syncPermissions } from './provision';
import { syncDeadlines } from './deadlines';

const prisma = new PrismaClient();
const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD || 'Veltris2026!';

// PRNG deterministico (mulberry32)
let seed = 20261201;
function rnd() {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (a: number, b: number) => a + (b - a) * rnd();
const int = (a: number, b: number) => Math.floor(between(a, b + 1));
const pickOne = <T>(arr: T[]): T => arr[Math.floor(rnd() * arr.length)];
const money = (n: number) => new Prisma.Decimal(Math.round(n * 100) / 100);

const today = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()));
const d = (s: string) => new Date(`${s}T00:00:00.000Z`);
const addDays = (date: Date, n: number) => new Date(date.getTime() + n * 86400000);
const addMonths = (date: Date, n: number) => {
  const x = new Date(date);
  x.setUTCMonth(x.getUTCMonth() + n);
  return x;
};
const minDate = (a: Date, b: Date) => (a < b ? a : b);
const monthsBetween = (a: Date, b: Date) => (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth());
const isWeekday = (date: Date) => date.getUTCDay() !== 0 && date.getUTCDay() !== 6;

async function wipe() {
  // Ordine inverso delle dipendenze. Il seed gira con l'utente proprietario: la RLS non si applica.
  const tables = [
    'notifications', 'deadlines', 'document_links', 'document_versions', 'documents', 'audit_logs', 'outbox_events',
    'dashboard_layouts', 'safety_records', 'medical_fitness', 'training_records', 'training_courses', 'ppe_deliveries',
    'ppe_items', 'safety_documents', 'leave_requests', 'costs', 'timesheet_entries', 'attendance', 'site_assignments',
    'contracts', 'revenues', 'budget_lines', 'budgets', 'import_jobs', 'issues', 'work_progress', 'tasks',
    'project_suppliers', 'construction_sites', 'subprojects', 'projects', 'revenue_categories', 'cost_categories',
    'memberships', 'sessions', 'departments', 'employees', 'job_roles', 'cost_centers', 'customers', 'suppliers',
    'role_permissions', 'roles', 'users', 'companies', 'tenants',
  ];
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t}"`).join(', ')} CASCADE`);
}

async function main() {
  console.log('VELTRIS seed: sincronizzo i permessi…');
  await syncPermissions(prisma);
  const existing = await prisma.tenant.count();
  if (existing > 0 && !process.argv.includes('--reset')) {
    console.error(`Il database contiene già ${existing} clienti: i dati dimostrativi non vengono caricati per non sovrascriverli.`);
    console.error('Per cancellare TUTTI i dati e ricaricare la demo, eseguire esplicitamente: node dist/seed.js --reset');
    process.exitCode = 2;
    return;
  }
  await wipe();

  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);

  // Super Admin di piattaforma
  await prisma.user.create({
    data: { email: 'superadmin@veltris.local', firstName: 'Super', lastName: 'Admin', passwordHash: hash, isSuperAdmin: true },
  });

  // ───────── Cliente 1: Gruppo Demo ─────────
  const { tenant, company: main, roles, admin } = await provisionTenant(prisma, {
    tenantName: 'Gruppo Demo Costruzioni',
    companyName: 'Demo Costruzioni S.r.l.',
    vatNumber: '01234567890',
    admin: { email: 'admin@demo.veltris.local', firstName: 'Laura', lastName: 'Ferrari', password: DEMO_PASSWORD },
  });
  await prisma.user.update({ where: { id: admin.id }, data: { mustChangePassword: false } });
  await prisma.company.update({ where: { id: main.id }, data: { address: 'Via delle Industrie 12', city: 'Bergamo', province: 'BG', zip: '24126', email: 'info@democostruzioni.example' } });
  const second = await prisma.company.create({ data: { tenantId: tenant.id, name: 'Demo Impianti S.r.l.', vatNumber: '09876543210', city: 'Brescia', province: 'BS' } });
  await prisma.membership.create({ data: { tenantId: tenant.id, userId: admin.id, companyId: second.id, roleId: roles.company_admin } });

  const T = tenant.id;
  const C = main.id;
  const base = { tenantId: T, companyId: C };

  // Centri di costo e reparti
  const cc = {
    prod: await prisma.costCenter.create({ data: { ...base, code: 'CC01', name: 'Produzione cantieri' } }),
    sede: await prisma.costCenter.create({ data: { ...base, code: 'CC02', name: 'Sede e struttura' } }),
    mezzi: await prisma.costCenter.create({ data: { ...base, code: 'CC03', name: 'Officina e mezzi' } }),
  };
  const dep = {
    tec: await prisma.department.create({ data: { ...base, code: 'TEC', name: 'Ufficio tecnico' } }),
    amm: await prisma.department.create({ data: { ...base, code: 'AMM', name: 'Amministrazione e controllo' } }),
    can: await prisma.department.create({ data: { ...base, code: 'CAN', name: 'Produzione' } }),
    sic: await prisma.department.create({ data: { ...base, code: 'SIC', name: 'Sicurezza e qualità' } }),
  };
  const jr: Record<string, string> = {};
  for (const [k, n, l] of [
    ['oc', 'Operaio comune', '1° livello'], ['oq', 'Operaio qualificato', '2° livello'], ['os', 'Operaio specializzato', '3° livello'],
    ['cs', 'Capo cantiere', '4° livello'], ['geo', 'Geometra di cantiere', '5° livello'], ['ing', 'Ingegnere', '6° livello'],
    ['imp', 'Impiegato amministrativo', '4° livello'], ['dir', 'Direttore tecnico', '7° livello'],
  ] as const) {
    jr[k] = (await prisma.jobRole.create({ data: { ...base, name: n, level: l } })).id;
  }

  // Dipendenti
  const people: [string, string, string, keyof typeof dep, number][] = [
    ['Marco', 'Colombo', 'dir', 'tec', 52], ['Giulia', 'Ricci', 'ing', 'tec', 41], ['Andrea', 'Bianchi', 'geo', 'tec', 34],
    ['Francesca', 'Galli', 'imp', 'amm', 30], ['Paolo', 'Conti', 'imp', 'amm', 31], ['Sara', 'Marino', 'geo', 'sic', 33],
    ['Davide', 'Greco', 'cs', 'can', 36], ['Luca', 'Bruno', 'cs', 'can', 35], ['Stefano', 'Gallo', 'os', 'can', 29],
    ['Matteo', 'Costa', 'os', 'can', 29], ['Alessandro', 'Fontana', 'os', 'can', 28.5], ['Simone', 'Rizzo', 'oq', 'can', 26],
    ['Roberto', 'Moretti', 'oq', 'can', 26], ['Fabio', 'Barbieri', 'oq', 'can', 25.5], ['Nicola', 'Lombardi', 'oq', 'can', 25.5],
    ['Ion', 'Popescu', 'oc', 'can', 23.5], ['Ahmed', 'Benali', 'oc', 'can', 23.5], ['Giorgio', 'Esposito', 'oc', 'can', 23.5],
    ['Antonio', 'Romano', 'oc', 'can', 23], ['Daniele', 'Ferrara', 'os', 'can', 29], ['Michele', 'Leone', 'oq', 'can', 26],
    ['Elena', 'Santoro', 'imp', 'amm', 30], ['Valerio', 'Mancini', 'oc', 'can', 23], ['Cristian', 'Pellegrini', 'oq', 'can', 25.5],
  ];
  const emps: { id: string; first: string; last: string; role: string; cost: number }[] = [];
  let m = 1;
  for (const [first, last, role, depKey, cost] of people) {
    const hire = d(`${int(2008, 2024)}-${String(int(1, 12)).padStart(2, '0')}-01`);
    const e = await prisma.employee.create({
      data: {
        ...base, code: `M${String(m++).padStart(4, '0')}`, firstName: first, lastName: last,
        email: `${first.toLowerCase()}.${last.toLowerCase()}@democostruzioni.example`,
        qualification: Object.entries(jr).find(([k]) => k === role) ? undefined : undefined,
        departmentId: dep[depKey].id, jobRoleId: jr[role], hireDate: hire, status: 'attivo',
        taxCode: `${last.slice(0, 3).toUpperCase()}${first.slice(0, 3).toUpperCase()}80A01A794X`.slice(0, 16),
      },
    });
    const fixedTerm = role === 'oc' && rnd() < 0.6;
    await prisma.contract.create({
      data: {
        ...base, employeeId: e.id, jobRoleId: jr[role], type: fixedTerm ? 'determinato' : 'indeterminato', ccnl: 'CCNL Edilizia Industria',
        level: undefined, startDate: hire, endDate: fixedTerm ? addDays(today, int(-10, 120)) : null, weeklyHours: new Prisma.Decimal(40), hourlyCost: money(cost),
      },
    });
    emps.push({ id: e.id, first, last, role, cost });
  }
  const emp = (last: string) => emps.find((e) => e.last === last)!;
  await prisma.department.update({ where: { id: dep.tec.id }, data: { managerId: emp('Colombo').id } });
  await prisma.department.update({ where: { id: dep.amm.id }, data: { managerId: emp('Galli').id } });
  await prisma.department.update({ where: { id: dep.can.id }, data: { managerId: emp('Greco').id } });
  await prisma.department.update({ where: { id: dep.sic.id }, data: { managerId: emp('Marino').id } });
  // Un dipendente cessato (per lo storico)
  await prisma.employee.update({ where: { id: emp('Pellegrini').id }, data: { status: 'cessato' } });

  // Utenti per ruolo
  const roleUsers: [string, string, string, string, string | null][] = [
    ['direzione@demo.veltris.local', 'Marco', 'Colombo', 'direzione', 'Colombo'],
    ['tecnico@demo.veltris.local', 'Giulia', 'Ricci', 'responsabile_tecnico', 'Ricci'],
    ['controller@demo.veltris.local', 'Francesca', 'Galli', 'controller', 'Galli'],
    ['sicurezza@demo.veltris.local', 'Sara', 'Marino', 'responsabile_sicurezza', 'Marino'],
    ['hr@demo.veltris.local', 'Elena', 'Santoro', 'hr_manager', 'Santoro'],
    ['cantiere@demo.veltris.local', 'Davide', 'Greco', 'responsabile_cantiere', 'Greco'],
    ['dipendente@demo.veltris.local', 'Stefano', 'Gallo', 'dipendente', 'Gallo'],
  ];
  for (const [email, first, last, roleKey, empLast] of roleUsers) {
    const u = await prisma.user.create({ data: { tenantId: T, email, firstName: first, lastName: last, passwordHash: hash } });
    const scope = roleKey === 'responsabile_cantiere' || roleKey === 'dipendente' ? 'assigned' : 'all';
    await prisma.membership.create({ data: { tenantId: T, userId: u.id, companyId: C, roleId: roles[roleKey], dataScope: scope } });
    if (empLast) await prisma.employee.update({ where: { id: emp(empLast).id }, data: { userId: u.id } });
  }
  // La direzione vede anche la seconda società
  const dirUser = await prisma.user.findUniqueOrThrow({ where: { email: 'direzione@demo.veltris.local' } });
  await prisma.membership.create({ data: { tenantId: T, userId: dirUser.id, companyId: second.id, roleId: roles.direzione } });

  // Clienti e fornitori
  const customers: Record<string, string> = {};
  for (const [k, n, kind, vat] of [
    ['bg', 'Comune di Bergamo', 'pubblico', '00218930165'], ['lago', 'Immobiliare Lago S.r.l.', 'privato', '03456780161'],
    ['querce', 'Condominio Le Querce', 'privato', ''], ['rossi', 'Rossi Sviluppo S.p.A.', 'privato', '02233440168'],
    ['bs', 'Provincia di Brescia', 'pubblico', '00399610178'], ['orio', 'Orio Logistic Park S.r.l.', 'privato', '04567890163'],
  ] as const) {
    customers[k] = (await prisma.customer.create({ data: { ...base, code: `CL${String(Object.keys(customers).length + 1).padStart(3, '0')}`, name: n, kind, vatNumber: vat || null } })).id;
  }
  const suppliersDef: [string, string, string][] = [
    ['cls', 'Calcestruzzi Nord S.p.A.', 'fornitore'], ['fer', 'Ferro Acciai Bergamo S.r.l.', 'fornitore'], ['lat', 'Laterizi Padani S.r.l.', 'fornitore'],
    ['nol', 'Noleggi Alpi S.r.l.', 'noleggiatore'], ['ele', 'Elettro Impianti Rossi S.n.c.', 'subappaltatore'], ['idr', 'Idraulica Verdi S.r.l.', 'subappaltatore'],
    ['pon', 'Ponteggi Sicuri S.r.l.', 'subappaltatore'], ['sca', 'Edil Scavi Orobica S.r.l.', 'subappaltatore'], ['stu', 'Studio Tecnico Bianchi', 'professionista'],
    ['car', 'Carburanti Lombardi S.r.l.', 'fornitore'], ['fin', 'Finiture e Pavimenti S.r.l.', 'subappaltatore'],
  ];
  const sup: Record<string, string> = {};
  let si = 1;
  for (const [k, n, cat] of suppliersDef) {
    const sub = cat === 'subappaltatore';
    sup[k] = (await prisma.supplier.create({
      data: {
        ...base, code: `FO${String(si++).padStart(3, '0')}`, name: n, category: cat, vatNumber: `0${int(1000000000, 9999999999)}`,
        durcExpiry: sub || cat === 'noleggiatore' ? addDays(today, int(-15, 110)) : null,
        creditLicense: sub ? `PC-${int(100000, 999999)}` : null,
        creditLicenseExpiry: sub ? addDays(today, int(20, 200)) : null,
      },
    })).id;
  }

  // Categorie
  const cat: Record<string, string> = {};
  const mat = await prisma.costCategory.create({ data: { ...base, code: 'MAT', name: 'Materiali', kind: 'materiali' } });
  cat.MAT = mat.id;
  for (const [c2, n] of [['MAT-CLS', 'Calcestruzzo'], ['MAT-FER', 'Acciaio e ferro'], ['MAT-LAT', 'Laterizi e murature'], ['MAT-FIN', 'Materiali di finitura']]) {
    cat[c2] = (await prisma.costCategory.create({ data: { ...base, code: c2, name: n, kind: 'materiali', parentId: mat.id } })).id;
  }
  for (const [c2, n, k] of [['MAN', 'Manodopera diretta', 'manodopera'], ['NOL', 'Noli e attrezzature', 'noli'], ['SUB', 'Subappalti', 'subappalti'], ['SER', 'Servizi tecnici e professionali', 'servizi'], ['GEN', 'Spese generali di cantiere', 'generali']]) {
    cat[c2] = (await prisma.costCategory.create({ data: { ...base, code: c2, name: n, kind: k } })).id;
  }
  const rcat = {
    LAV: (await prisma.revenueCategory.create({ data: { ...base, code: 'LAV', name: 'Lavori a contratto' } })).id,
    VAR: (await prisma.revenueCategory.create({ data: { ...base, code: 'VAR', name: 'Varianti e lavori extra' } })).id,
    ALT: (await prisma.revenueCategory.create({ data: { ...base, code: 'ALT', name: 'Altri ricavi' } })).id,
  };

  // Commesse
  interface P { code: string; name: string; cust: string; amount: number; status: string; start: string; end: string; mgr: string; siteMgr: string; city: string; costRatio: number; overrun?: number }
  const projectsDef: P[] = [
    { code: 'C2025-001', name: 'Nuova scuola primaria via Roma', cust: 'bg', amount: 2850000, status: 'aperta', start: '2025-03-01', end: '2026-12-31', mgr: 'Ricci', siteMgr: 'Greco', city: 'Bergamo', costRatio: 0.88 },
    { code: 'C2025-002', name: 'Residenza Le Betulle, 24 alloggi', cust: 'lago', amount: 4200000, status: 'aperta', start: '2025-01-15', end: '2027-03-31', mgr: 'Colombo', siteMgr: 'Bruno', city: 'Seriate', costRatio: 0.86 },
    { code: 'C2025-003', name: 'Ristrutturazione condominio Le Querce', cust: 'querce', amount: 680000, status: 'aperta', start: '2025-06-01', end: '2026-04-30', mgr: 'Bianchi', siteMgr: 'Greco', city: 'Dalmine', costRatio: 0.9, overrun: 1.12 },
    { code: 'C2024-004', name: 'Riqualificazione energetica palazzina uffici', cust: 'rossi', amount: 1150000, status: 'chiusa', start: '2024-03-01', end: '2025-06-30', mgr: 'Ricci', siteMgr: 'Bruno', city: 'Bergamo', costRatio: 0.87 },
    { code: 'C2026-005', name: 'Manutenzione strade provinciali, lotto 2', cust: 'bs', amount: 920000, status: 'aperta', start: '2026-02-01', end: '2027-01-31', mgr: 'Bianchi', siteMgr: 'Bruno', city: 'Brescia', costRatio: 0.89 },
    { code: 'C2026-006', name: 'Capannone logistico Orio', cust: 'orio', amount: 3400000, status: 'offerta', start: '2027-02-01', end: '2028-03-31', mgr: 'Colombo', siteMgr: 'Greco', city: 'Orio al Serio', costRatio: 0.88 },
  ];
  const catMix: [string, number, string | null][] = [
    ['MAT-CLS', 0.14, 'cls'], ['MAT-FER', 0.1, 'fer'], ['MAT-LAT', 0.07, 'lat'], ['MAT-FIN', 0.08, 'fin'],
    ['MAN', 0.24, null], ['NOL', 0.07, 'nol'], ['SUB', 0.22, null], ['SER', 0.04, 'stu'], ['GEN', 0.04, 'car'],
  ];
  const subNames = [['01', 'Scavi e fondazioni'], ['02', 'Strutture in c.a.'], ['03', 'Murature e tamponamenti'], ['04', 'Impianti'], ['05', 'Finiture']];

  let salTotal = 0;
  for (const p of projectsDef) {
    const project = await prisma.project.create({
      data: {
        ...base, code: p.code, name: p.name, customerId: customers[p.cust], managerId: emp(p.mgr).id, costCenterId: cc.prod.id,
        status: p.status, startDate: d(p.start), endDate: d(p.end), contractAmount: money(p.amount),
        cig: customers[p.cust] && (p.cust === 'bg' || p.cust === 'bs') ? `9${int(100000000, 999999999)}` : null,
        description: `Commessa dimostrativa: ${p.name.toLowerCase()}.`,
      },
    });
    const subs: string[] = [];
    for (const [sc, sn] of subNames) subs.push((await prisma.subproject.create({ data: { ...base, tenantId: T, projectId: project.id, code: sc, name: sn, sortOrder: Number(sc) } })).id);

    // Budget iniziale (v0) approvato
    const budgetCost = p.amount * p.costRatio;
    const budget = await prisma.budget.create({ data: { ...base, projectId: project.id, versionNo: 0, name: 'Budget iniziale', status: p.status === 'offerta' ? 'bozza' : 'approvato', approvedAt: p.status === 'offerta' ? null : d(p.start) } });
    await prisma.budgetLine.create({ data: { ...base, budgetId: budget.id, type: 'ricavo', revenueCategoryId: rcat.LAV, description: 'Importo contrattuale', amount: money(p.amount) } });
    for (const [ck, share] of catMix) {
      await prisma.budgetLine.create({ data: { ...base, budgetId: budget.id, type: 'costo', costCategoryId: cat[ck], description: `Previsione ${ck}`, amount: money(budgetCost * share) } });
    }

    if (p.status === 'offerta') continue;

    const site = await prisma.constructionSite.create({
      data: { ...base, projectId: project.id, code: `CA${p.code.slice(1)}`, name: `Cantiere ${p.name}`, address: `Via ${pickOne(['Roma', 'Garibaldi', 'Mazzini', 'dei Mille', 'Verdi'])} ${int(1, 120)}`, city: p.city, status: p.status === 'chiusa' ? 'chiuso' : 'attivo', openDate: d(p.start), closeDate: p.status === 'chiusa' ? d(p.end) : null, managerId: emp(p.siteMgr).id },
    });

    // Fornitori di commessa
    for (const sk of ['ele', 'idr', 'pon', 'sca']) {
      if (rnd() < 0.75) await prisma.projectSupplier.create({ data: { ...base, projectId: project.id, supplierId: sup[sk], role: 'subappalto', amount: money(p.amount * between(0.03, 0.08)) } });
    }
    await prisma.projectSupplier.create({ data: { ...base, projectId: project.id, supplierId: sup.cls, role: 'fornitura', amount: money(p.amount * 0.12) } });

    // Avanzamento temporale
    const start = d(p.start);
    const end = d(p.end);
    const totalMonths = Math.max(1, monthsBetween(start, end) + 1);
    const lastDate = minDate(end, today);
    const elapsedMonths = Math.max(1, monthsBetween(start, lastDate) + 1);
    const progressRatio = p.status === 'chiusa' ? 1 : Math.min(0.97, elapsedMonths / totalMonths);
    const overrun = p.overrun ?? between(0.9, 0.97);

    // Costi mensili per categoria (curva a campana leggera)
    for (let mi = 0; mi < elapsedMonths; mi++) {
      const monthStart = addMonths(start, mi);
      const x = (mi + 0.5) / totalMonths;
      const weight = (0.6 + Math.sin(Math.PI * x)) / totalMonths / 1.24;
      for (const [ck, share, supKey] of catMix) {
        if (ck === 'MAN') continue; // la manodopera arriva dalle ore
        const amount = budgetCost * share * weight * overrun * between(0.8, 1.2);
        if (amount < 50) continue;
        const nDocs = ck === 'GEN' ? 1 : int(1, 2);
        for (let k = 0; k < nDocs; k++) {
          const date = addDays(monthStart, int(0, 26));
          if (date > today) continue;
          const supplierId = supKey ? sup[supKey] : sup[pickOne(['ele', 'idr', 'pon', 'sca', 'fin'])];
          await prisma.cost.create({
            data: {
              ...base, date, amount: money(amount / nDocs), description: `${ck === 'SUB' ? 'SAL subappalto' : 'Fattura'} ${pickOne(['n.', 'rif.'])} ${int(100, 9999)}`,
              documentNumber: `${int(1, 999)}/${date.getUTCFullYear()}`, origin: 'import', projectId: project.id, subprojectId: pickOne(subs),
              categoryId: cat[ck], supplierId, costCenterId: cc.prod.id,
            },
          });
        }
      }
      // Manodopera mensile aggregata (ore registrate prima di VELTRIS, caricate da import)
      const labor = budgetCost * 0.24 * weight * overrun * between(0.85, 1.15);
      const date = addDays(monthStart, 27);
      if (date <= today && mi < elapsedMonths - 2) {
        await prisma.cost.create({ data: { ...base, date, amount: money(labor), description: 'Costo manodopera del mese (da paghe)', origin: 'import', projectId: project.id, categoryId: cat.MAN, costCenterId: cc.prod.id } });
      }
    }

    // SAL bimestrali approvati e ricavi
    let salN = 1;
    let cumulative = 0;
    for (let mi = 1; mi <= elapsedMonths; mi += 2) {
      const date = addDays(addMonths(start, mi), 5);
      if (date > today) break;
      const pct = p.status === 'chiusa' && mi + 2 > elapsedMonths ? 100 : Math.min(97, Math.round((mi / totalMonths) * 100 * between(0.92, 1.05)));
      const target = (p.amount * pct) / 100;
      const amount = Math.max(0, target - cumulative);
      if (amount <= 0) continue;
      cumulative += amount;
      const sal = await prisma.workProgress.create({
        data: { ...base, projectId: project.id, number: salN, date, periodFrom: addMonths(start, mi - 1), periodTo: addMonths(start, mi), percent: new Prisma.Decimal(pct), amount: money(amount), status: 'approvato', approvedAt: date, notes: `SAL n. ${salN}` },
      });
      salTotal += amount;
      // Fatturazione: l'ultimo SAL di una commessa aperta è ancora da fatturare
      const invoiced = !(p.status !== 'chiusa' && mi + 2 > elapsedMonths);
      await prisma.revenue.create({
        data: { ...base, date: addDays(date, 10 > 0 && addDays(date, 10) <= today ? 10 : 0), amount: money(amount), description: `Fattura su SAL n. ${salN}`, kind: 'sal', invoiced, origin: 'manuale', projectId: project.id, categoryId: rcat.LAV, customerId: customers[p.cust], workProgressId: sal.id, documentNumber: invoiced ? `FV ${int(1, 400)}/${date.getUTCFullYear()}` : null },
      });
      salN++;
    }
    if (p.code === 'C2025-002') {
      await prisma.revenue.create({ data: { ...base, date: addDays(today, -40), amount: money(68000), description: 'Variante: upgrade classe energetica A4', kind: 'variante', invoiced: true, projectId: project.id, categoryId: rcat.VAR, customerId: customers[p.cust] } });
    }
    if (p.code === 'C2025-003') {
      // revisione budget per l'extracosto
      const b1 = await prisma.budget.create({ data: { ...base, projectId: project.id, versionNo: 1, name: 'Revisione 1: extracosti strutturali', status: 'bozza', notes: 'Rinforzi non previsti sui solai esistenti' } });
      await prisma.budgetLine.create({ data: { ...base, budgetId: b1.id, type: 'ricavo', revenueCategoryId: rcat.LAV, description: 'Importo contrattuale', amount: money(p.amount) } });
      for (const [ck, share] of catMix) await prisma.budgetLine.create({ data: { ...base, budgetId: b1.id, type: 'costo', costCategoryId: cat[ck], description: `Previsione ${ck}`, amount: money(budgetCost * share * 1.1) } });
    }

    // Attività
    const taskTitles = ['Getto solaio piano primo', 'Posa serramenti', 'Collaudo impianto elettrico', 'Consegna ponteggi', 'Verifica strutturale DL', 'Impermeabilizzazione copertura', 'Massetti e sottofondi', 'Allacci utenze'];
    for (let k = 0; k < 6; k++) {
      const s = addDays(today, int(-60, 30));
      const e = addDays(s, int(7, 45));
      const done = p.status === 'chiusa' || e < addDays(today, -10);
      await prisma.task.create({
        data: { ...base, projectId: project.id, subprojectId: pickOne(subs), title: taskTitles[(k + p.code.length) % taskTitles.length], assigneeId: emp(p.siteMgr).id, startDate: s, endDate: e, progress: done ? 100 : int(0, 80), status: done ? 'completata' : pickOne(['da_fare', 'in_corso', 'in_corso', 'bloccata']) },
      });
    }
    // Problematiche
    if (p.status !== 'chiusa') {
      for (const [t, sev] of [['Ritardo consegna ferro di armatura', 'alta'], ['Interferenza con sottoservizi non mappati', 'media'], ['Richiesta chiarimenti DL su particolari costruttivi', 'bassa']] as const) {
        if (rnd() < 0.7) await prisma.issue.create({ data: { ...base, projectId: project.id, siteId: site.id, title: t, severity: sev, status: pickOne(['aperta', 'in_lavorazione']), ownerId: emp(p.mgr).id, dueDate: addDays(today, int(-5, 25)) } });
      }
    }

    // Assegnazione personale e ore su commessa (ultimi 45 giorni, approvate tranne l'ultima settimana)
    if (p.status === 'aperta') {
      const crew = emps.filter((e) => ['oc', 'oq', 'os'].includes(e.role)).filter(() => rnd() < 0.45).slice(0, 7);
      if (!crew.find((c) => c.last === 'Gallo') && p.code === 'C2025-001') crew.push(emp('Gallo'));
      await prisma.siteAssignment.create({ data: { ...base, employeeId: emp(p.siteMgr).id, siteId: site.id, startDate: d(p.start) } });
      for (const member of crew) {
        await prisma.siteAssignment.create({ data: { ...base, employeeId: member.id, siteId: site.id, startDate: addDays(today, -int(60, 200)) } });
        for (let k = 45; k >= 1; k--) {
          const day = addDays(today, -k);
          if (!isWeekday(day) || rnd() < 0.25) continue;
          const hours = pickOne([4, 6, 8, 8, 8]);
          const approved = k > 7;
          const entry = await prisma.timesheetEntry.create({
            data: { ...base, employeeId: member.id, projectId: project.id, subprojectId: pickOne(subs), date: day, hours: new Prisma.Decimal(hours), description: pickOne(['Carpenteria', 'Murature', 'Getti', 'Assistenza impianti', 'Movimentazione materiali']), status: approved ? 'approvato' : 'bozza', approvedAt: approved ? addDays(day, 2) : null },
          });
          if (approved) {
            await prisma.cost.create({
              data: { ...base, date: day, amount: money(hours * member.cost), description: `Ore ${member.last} ${member.first}: ${hours} h × ${member.cost.toFixed(2)} €/h`, origin: 'timesheet', projectId: project.id, subprojectId: entry.subprojectId, categoryId: cat.MAN, costCenterId: cc.prod.id, timesheetEntryId: entry.id },
            });
          }
        }
      }
    }

    // Documenti di sicurezza di cantiere
    if (p.status === 'aperta') {
      await prisma.safetyDocument.create({ data: { ...base, type: 'PSC', title: `PSC ${p.name}`, revision: 'Rev. 01', issueDate: d(p.start), reviewDate: addDays(today, int(20, 150)), status: 'valido', siteId: site.id, notes: 'Redatto dal Coordinatore per la Sicurezza in fase di Progettazione' } });
      await prisma.safetyDocument.create({ data: { ...base, type: 'POS', title: `POS Demo Costruzioni, ${p.name}`, revision: 'Rev. 02', issueDate: d(p.start), reviewDate: addDays(today, int(-5, 90)), status: 'valido', siteId: site.id } });
      for (const sk of ['ele', 'pon']) {
        await prisma.safetyDocument.create({ data: { ...base, type: 'POS', title: `POS subappaltatore, ${p.name}`, revision: 'Rev. 00', issueDate: addDays(d(p.start), 30), reviewDate: addDays(today, int(10, 120)), status: pickOne(['valido', 'valido', 'da_aggiornare']), siteId: site.id, supplierId: sup[sk] } });
      }
      if (rnd() < 0.8) await prisma.safetyDocument.create({ data: { ...base, type: 'PIMUS', title: `PiMUS ponteggio, ${p.name}`, revision: 'Rev. 00', issueDate: addDays(d(p.start), 20), status: 'valido', siteId: site.id, supplierId: sup.pon } });
    }
    for (let k = 0; k < int(1, 3); k++) {
      const type = pickOne(['quasi_incidente', 'non_conformita', 'segnalazione', 'non_conformita', 'incidente']);
      const titles: Record<string, string[]> = {
        quasi_incidente: ['Caduta materiale dal piano di lavoro', 'Mancata collisione con autogru in manovra'],
        non_conformita: ['Parapetto provvisorio incompleto', 'Estintore di cantiere scaduto', 'DPI non indossati in area getti'],
        segnalazione: ['Recinzione di cantiere danneggiata', 'Illuminazione notturna insufficiente'],
        incidente: ['Distorsione caviglia durante scarico materiale', 'Taglio superficiale alla mano'],
      };
      const date = addDays(minDate(today, d(p.end)), -int(5, 200));
      const closed = rnd() < 0.5 || p.status === 'chiusa';
      await prisma.safetyRecord.create({
        data: { ...base, type, date, title: pickOne(titles[type]), severity: type === 'incidente' ? 'alta' : pickOne(['bassa', 'media']), status: closed ? 'chiusa' : pickOne(['aperta', 'in_lavorazione']), projectId: project.id, siteId: site.id, employeeId: type === 'incidente' ? pickOne(emps).id : null, daysLost: type === 'incidente' ? int(1, 12) : null, dueDate: closed ? null : addDays(today, int(-3, 20)), closedAt: closed ? addDays(date, 7) : null, correctiveAction: closed ? 'Ripristino e formazione in campo della squadra' : null },
      });
    }
  }
  console.log(`  SAL totali generati: ${Math.round(salTotal).toLocaleString('it-IT')} €`);

  // Spese di struttura non imputate a commessa
  for (let mi = 23; mi >= 0; mi--) {
    const date = addDays(addMonths(today, -mi), -today.getUTCDate() + 10);
    await prisma.cost.create({ data: { ...base, date, amount: money(between(9000, 12500)), description: 'Costi di sede (affitto, utenze, amministrazione)', origin: 'import', categoryId: cat.GEN, costCenterId: cc.sede.id } });
    await prisma.cost.create({ data: { ...base, date, amount: money(between(2500, 4500)), description: 'Manutenzione mezzi e attrezzature', origin: 'import', categoryId: cat.NOL, costCenterId: cc.mezzi.id, supplierId: sup.nol } });
  }

  // DVR aziendale
  await prisma.safetyDocument.create({ data: { ...base, type: 'DVR', title: 'Documento di Valutazione dei Rischi aziendale', revision: 'Rev. 05', issueDate: addDays(today, -300), reviewDate: addDays(today, 65), status: 'valido', notes: 'Elaborato dal datore di lavoro con RSPP e medico competente, consultato l’RLS' } });

  // Presenze ultimi 30 giorni
  for (const e of emps.filter((x) => x.last !== 'Pellegrini')) {
    for (let k = 30; k >= 1; k--) {
      const day = addDays(today, -k);
      if (!isWeekday(day)) continue;
      const r = rnd();
      const type = r < 0.04 ? 'malattia' : r < 0.09 ? 'ferie' : r < 0.12 ? 'permesso' : 'presenza';
      await prisma.attendance.create({ data: { ...base, employeeId: e.id, date: day, type, ordinaryHours: new Prisma.Decimal(type === 'presenza' ? 8 : type === 'permesso' ? 4 : 0), overtimeHours: new Prisma.Decimal(type === 'presenza' && rnd() < 0.15 ? int(1, 2) : 0) } });
    }
  }
  // Ferie e permessi
  for (const e of emps.slice(0, 14)) {
    const from = addDays(today, int(-20, 60));
    const status = from < today ? pickOne(['approvata', 'approvata', 'rifiutata']) : pickOne(['richiesta', 'richiesta', 'approvata']);
    await prisma.leaveRequest.create({ data: { ...base, employeeId: e.id, type: pickOne(['ferie', 'ferie', 'permesso', 'rol']), fromDate: from, toDate: addDays(from, int(0, 9)), status, approvedAt: status === 'approvata' ? addDays(from, -5) : null } });
  }

  // Formazione (valori di validità indicativi: da verificare con l'RSPP rispetto all'accordo Stato-Regioni vigente)
  const courses: Record<string, { id: string; years: number | null }> = {};
  for (const [k, n, ref, h, y] of [
    ['gen', 'Formazione generale lavoratori', 'Art. 37 D.Lgs. 81/08', 4, null],
    ['spe', 'Formazione specifica rischio alto', 'Art. 37 D.Lgs. 81/08', 12, 5],
    ['pre', 'Formazione preposto', 'Art. 37 c. 7 D.Lgs. 81/08', 12, 2],
    ['ps', 'Addetto primo soccorso', 'D.M. 388/2003', 16, 3],
    ['ai', 'Addetto antincendio', 'D.M. 2/9/2021', 8, 5],
    ['pon', 'Montaggio e smontaggio ponteggi', 'Allegato XXI D.Lgs. 81/08', 28, 4],
    ['ple', 'Conduzione PLE', 'Accordo Stato-Regioni attrezzature', 10, 5],
  ] as const) {
    courses[k] = { id: (await prisma.trainingCourse.create({ data: { ...base, name: n, reference: ref, hours: new Prisma.Decimal(h), validityYears: y } })).id, years: y };
  }
  const field = emps.filter((e) => ['oc', 'oq', 'os', 'cs'].includes(e.role) && e.last !== 'Pellegrini');
  for (const e of emps.filter((x) => x.last !== 'Pellegrini')) {
    const set = ['gen', ...(field.includes(e) ? ['spe'] : []), ...(e.role === 'cs' ? ['pre', 'ps'] : []), ...(e.role === 'os' && rnd() < 0.5 ? ['pon'] : []), ...(rnd() < 0.2 ? ['ai'] : []), ...(e.role === 'oq' && rnd() < 0.4 ? ['ple'] : [])];
    for (const ck of set) {
      const c = courses[ck];
      const date = c.years ? addDays(today, -Math.round(c.years * 365 * between(0.55, 1.03))) : addDays(today, -int(300, 2500));
      await prisma.trainingRecord.create({ data: { ...base, employeeId: e.id, courseId: c.id, date, expiresAt: c.years ? addMonths(date, c.years * 12) : null, outcome: 'superato', provider: pickOne(['Scuola Edile Bergamo', 'Ente bilaterale CPT', 'Formazione Sicura S.r.l.']) } });
    }
    // Idoneità sanitaria
    const visit = addDays(today, -int(30, 390));
    const judgement = rnd() < 0.12 ? 'idoneo_con_prescrizioni' : 'idoneo';
    await prisma.medicalFitness.create({ data: { ...base, employeeId: e.id, visitDate: visit, judgement, prescriptions: judgement === 'idoneo_con_prescrizioni' ? 'Evitare movimentazione manuale di carichi superiori a 15 kg' : null, nextVisitDate: addMonths(visit, 12) } });
  }
  // DPI
  const ppe: Record<string, { id: string; months: number }> = {};
  for (const [k, n, catg, std, mo] of [['elm', 'Elmetto di protezione', 'II', 'EN 397', 48], ['scr', 'Scarpe antinfortunistiche S3', 'II', 'EN ISO 20345', 12], ['gua', 'Guanti antitaglio', 'II', 'EN 388', 6], ['imb', 'Imbracatura anticaduta', 'III', 'EN 361', 60], ['cuf', 'Cuffie antirumore', 'II', 'EN 352-1', 24], ['gil', 'Gilet alta visibilità', 'II', 'EN ISO 20471', 12]] as const) {
    ppe[k] = { id: (await prisma.ppeItem.create({ data: { ...base, name: n, category: catg, standard: std, replaceMonths: mo } })).id, months: mo };
  }
  for (const e of field) {
    for (const k of ['elm', 'scr', 'gua', 'gil', ...(e.role === 'os' ? ['imb'] : [])]) {
      const deliveredAt = addDays(today, -int(20, 400));
      await prisma.ppeDelivery.create({ data: { ...base, employeeId: e.id, ppeItemId: ppe[k].id, deliveredAt, quantity: k === 'gua' ? 3 : 1, size: pickOne(['M', 'L', 'XL', '42', '43', '44']), replaceBy: addMonths(deliveredAt, ppe[k].months), signed: rnd() < 0.9 } });
    }
  }

  // ───────── Seconda società del gruppo: dati minimi ─────────
  const b2 = { tenantId: T, companyId: second.id };
  const cust2 = await prisma.customer.create({ data: { ...b2, code: 'CL001', name: 'Ospedale Civile Brescia', kind: 'pubblico' } });
  const p2 = await prisma.project.create({ data: { ...b2, code: 'I2026-001', name: 'Impianti meccanici padiglione nord', customerId: cust2.id, status: 'aperta', startDate: d('2026-01-10'), endDate: d('2026-11-30'), contractAmount: money(540000) } });
  const cat2 = await prisma.costCategory.create({ data: { ...b2, code: 'MAT', name: 'Materiali', kind: 'materiali' } });
  for (let mi = 0; mi < 10; mi++) {
    const date = addDays(addMonths(d('2026-01-10'), mi), 12);
    if (date > today) break;
    await prisma.cost.create({ data: { ...b2, date, amount: money(between(28000, 42000)), description: 'Componenti impiantistici', projectId: p2.id, categoryId: cat2.id } });
    if (mi % 2 === 1) await prisma.revenue.create({ data: { ...b2, date, amount: money(between(80000, 105000)), description: 'Fattura SAL', kind: 'sal', projectId: p2.id, customerId: cust2.id } });
  }

  // ───────── Cliente 2 (separato): serve a dimostrare l'isolamento tra clienti ─────────
  const other = await provisionTenant(prisma, {
    tenantName: 'Altra Impresa S.p.A.',
    companyName: 'Altra Impresa S.p.A.',
    admin: { email: 'admin@altraimpresa.veltris.local', firstName: 'Mario', lastName: 'Verdi', password: DEMO_PASSWORD },
  });
  await prisma.user.update({ where: { id: other.admin.id }, data: { mustChangePassword: false } });
  await prisma.project.create({ data: { tenantId: other.tenant.id, companyId: other.company.id, code: 'X-001', name: 'Commessa riservata di un altro cliente', status: 'aperta', contractAmount: money(999999) } });

  // Termini di pagamento e incasso: fornitori a 60 giorni, costi interni a 30, fatture attive a 90.
  // Una parte delle scadenze passate resta aperta per mostrare crediti e debiti scaduti.
  await prisma.$executeRawUnsafe(`UPDATE "costs" SET "dueDate" = "date" + CASE WHEN "supplierId" IS NULL THEN 30 ELSE 60 END WHERE "tenantId" = $1::uuid`, T);
  await prisma.$executeRawUnsafe(`UPDATE "costs" SET "paidAt" = "dueDate" WHERE "tenantId" = $1::uuid AND "dueDate" < current_date AND NOT ("supplierId" IS NOT NULL AND abs(hashtext("id"::text)) % 6 = 0 AND "dueDate" > current_date - 50)`, T);
  await prisma.$executeRawUnsafe(`UPDATE "revenues" SET "dueDate" = "date" + 90 WHERE "tenantId" = $1::uuid AND "invoiced"`, T);
  await prisma.$executeRawUnsafe(`UPDATE "revenues" SET "collectedAt" = "dueDate" + (abs(hashtext("id"::text)) % 10) WHERE "tenantId" = $1::uuid AND "dueDate" + (abs(hashtext("id"::text)) % 10) <= current_date AND NOT (abs(hashtext("id"::text)) % 3 = 0 AND "dueDate" > current_date - 120)`, T);

  // Scadenze
  const r1 = await syncDeadlines(prisma, T);
  const r2 = await syncDeadlines(prisma, other.tenant.id);
  console.log(`  Scadenze generate: ${r1.upserted + r2.upserted}`);
  console.log('VELTRIS seed completato.');
  console.log(`  Accesso: admin@demo.veltris.local / ${DEMO_PASSWORD} (e gli altri utenti demo, stessa password)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
