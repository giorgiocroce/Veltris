import { OPTIONS } from '@veltris/shared';

const map = (o: { value: string; label: string }[]) => Object.fromEntries(o.map((x) => [x.value, x.label])) as Record<string, string>;
export const DEADLINE_TYPES: Record<string, string> = {
  contratto: 'Contratto',
  formazione: 'Formazione',
  visita_medica: 'Visita medica',
  dpi: 'DPI',
  documento_sicurezza: 'Documento sicurezza',
  azione_correttiva: 'Azione correttiva',
  durc: 'DURC',
  patente_crediti: 'Patente a crediti',
  attivita: 'Attività',
  problematica: 'Problematica',
  documento: 'Documento',
};
export const MODULE_LABELS: Record<string, string> = { core: 'Piattaforma', operations: 'Operations', finance: 'Finance', safety: 'Safety', people: 'People', intelligence: 'Intelligence' };
export const PROJECT_STATUS = map(OPTIONS.projectStatus);
export const TASK_STATUS = map(OPTIONS.taskStatus);
export const ISSUE_STATUS = map(OPTIONS.issueStatus);
export const SAFETY_TYPES: Record<string, string> = { incidente: 'Infortuni', quasi_incidente: 'Quasi incidenti', non_conformita: 'Non conformità', osservazione: 'Osservazioni' };
export const ATTENDANCE_TYPES = map(OPTIONS.attendanceType);
export const optMap = map;
export const pctDelta = (cur: number, prev: number) => (prev ? Math.round(((cur - prev) / Math.abs(prev)) * 1000) / 10 : null);
