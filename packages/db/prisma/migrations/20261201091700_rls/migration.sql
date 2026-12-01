-- VELTRIS — Row-Level Security (seconda barriera di isolamento tra clienti)
-- L'applicazione si collega con un utente membro del ruolo veltris_rls, che NON è proprietario delle tabelle:
-- per lui valgono le policy. Ogni richiesta imposta app.tenant_id nella propria transazione.
-- Senza app.tenant_id impostato, nessuna riga è visibile (default deny).

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'veltris_rls') THEN
    CREATE ROLE veltris_rls NOLOGIN;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO veltris_rls;
GRANT SELECT ON permissions TO veltris_rls;
GRANT SELECT ON tenants TO veltris_rls;

CREATE OR REPLACE FUNCTION app_tenant_id() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid
$$;

ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON tenants USING (id = app_tenant_id());

ALTER TABLE "companies" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "companies" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "companies" TO veltris_rls;

ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "users" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "users" TO veltris_rls;

ALTER TABLE "roles" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "roles" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "roles" TO veltris_rls;

ALTER TABLE "role_permissions" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "role_permissions" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "role_permissions" TO veltris_rls;

ALTER TABLE "memberships" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "memberships" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "memberships" TO veltris_rls;

ALTER TABLE "departments" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "departments" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "departments" TO veltris_rls;

ALTER TABLE "cost_centers" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "cost_centers" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "cost_centers" TO veltris_rls;

ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "audit_logs" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "audit_logs" TO veltris_rls;

ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "notifications" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "notifications" TO veltris_rls;

ALTER TABLE "documents" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "documents" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "documents" TO veltris_rls;

ALTER TABLE "document_versions" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "document_versions" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "document_versions" TO veltris_rls;

ALTER TABLE "document_links" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "document_links" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "document_links" TO veltris_rls;

ALTER TABLE "deadlines" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "deadlines" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "deadlines" TO veltris_rls;

ALTER TABLE "import_jobs" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "import_jobs" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "import_jobs" TO veltris_rls;

ALTER TABLE "dashboard_layouts" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "dashboard_layouts" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "dashboard_layouts" TO veltris_rls;

ALTER TABLE "outbox_events" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "outbox_events" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "outbox_events" TO veltris_rls;

ALTER TABLE "customers" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "customers" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "customers" TO veltris_rls;

ALTER TABLE "suppliers" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "suppliers" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "suppliers" TO veltris_rls;

ALTER TABLE "projects" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "projects" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "projects" TO veltris_rls;

ALTER TABLE "subprojects" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "subprojects" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "subprojects" TO veltris_rls;

ALTER TABLE "construction_sites" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "construction_sites" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "construction_sites" TO veltris_rls;

ALTER TABLE "project_suppliers" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "project_suppliers" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "project_suppliers" TO veltris_rls;

ALTER TABLE "tasks" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "tasks" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "tasks" TO veltris_rls;

ALTER TABLE "work_progress" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "work_progress" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "work_progress" TO veltris_rls;

ALTER TABLE "issues" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "issues" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "issues" TO veltris_rls;

ALTER TABLE "cost_categories" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "cost_categories" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "cost_categories" TO veltris_rls;

ALTER TABLE "revenue_categories" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "revenue_categories" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "revenue_categories" TO veltris_rls;

ALTER TABLE "budgets" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "budgets" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "budgets" TO veltris_rls;

ALTER TABLE "budget_lines" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "budget_lines" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "budget_lines" TO veltris_rls;

ALTER TABLE "costs" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "costs" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "costs" TO veltris_rls;

ALTER TABLE "revenues" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "revenues" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "revenues" TO veltris_rls;

ALTER TABLE "employees" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "employees" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "employees" TO veltris_rls;

ALTER TABLE "job_roles" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "job_roles" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "job_roles" TO veltris_rls;

ALTER TABLE "contracts" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "contracts" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "contracts" TO veltris_rls;

ALTER TABLE "site_assignments" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "site_assignments" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "site_assignments" TO veltris_rls;

ALTER TABLE "attendance" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "attendance" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "attendance" TO veltris_rls;

ALTER TABLE "timesheet_entries" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "timesheet_entries" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "timesheet_entries" TO veltris_rls;

ALTER TABLE "leave_requests" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "leave_requests" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "leave_requests" TO veltris_rls;

ALTER TABLE "safety_documents" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "safety_documents" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "safety_documents" TO veltris_rls;

ALTER TABLE "ppe_items" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ppe_items" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "ppe_items" TO veltris_rls;

ALTER TABLE "ppe_deliveries" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ppe_deliveries" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "ppe_deliveries" TO veltris_rls;

ALTER TABLE "training_courses" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "training_courses" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "training_courses" TO veltris_rls;

ALTER TABLE "training_records" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "training_records" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "training_records" TO veltris_rls;

ALTER TABLE "medical_fitness" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "medical_fitness" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "medical_fitness" TO veltris_rls;

ALTER TABLE "safety_records" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "safety_records" USING ("tenantId" = app_tenant_id()) WITH CHECK ("tenantId" = app_tenant_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON "safety_records" TO veltris_rls;

-- Audit log: solo inserimento e lettura per l'applicazione (nessuna modifica o cancellazione)
REVOKE UPDATE, DELETE ON audit_logs FROM veltris_rls;

-- Ricerca globale: indici trigram
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS projects_name_trgm ON projects USING gin (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS customers_name_trgm ON customers USING gin (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS suppliers_name_trgm ON suppliers USING gin (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS employees_last_name_trgm ON employees USING gin ("lastName" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS documents_name_trgm ON documents USING gin (name gin_trgm_ops);

-- Vincoli di integrità su importi e percentuali
ALTER TABLE work_progress ADD CONSTRAINT work_progress_percent_range CHECK (percent >= 0 AND percent <= 100);
ALTER TABLE tasks ADD CONSTRAINT tasks_progress_range CHECK (progress >= 0 AND progress <= 100);
ALTER TABLE timesheet_entries ADD CONSTRAINT timesheet_hours_range CHECK (hours > 0 AND hours <= 24);
ALTER TABLE attendance ADD CONSTRAINT attendance_hours_range CHECK ("ordinaryHours" >= 0 AND "ordinaryHours" <= 24 AND "overtimeHours" >= 0 AND "overtimeHours" <= 24);

-- Vista unica dei movimenti economici (costi e ricavi affiancati) usata dalle analisi.
-- security_invoker: la vista rispetta la RLS di chi la interroga.
CREATE VIEW economic_movements WITH (security_invoker = true) AS
  SELECT id, "tenantId", "companyId", 'costo'::text AS type, date, amount, description,
         "projectId", "subprojectId", "categoryId", "supplierId" AS "counterpartId", "costCenterId", "deletedAt"
    FROM costs
  UNION ALL
  SELECT id, "tenantId", "companyId", 'ricavo'::text AS type, date, amount, description,
         "projectId", "subprojectId", "categoryId", "customerId" AS "counterpartId", NULL::uuid AS "costCenterId", "deletedAt"
    FROM revenues;
GRANT SELECT ON economic_movements TO veltris_rls;
