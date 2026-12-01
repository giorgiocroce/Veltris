-- Flussi di cassa: scadenza di pagamento/incasso e data di effettivo pagamento/incasso
ALTER TABLE "costs" ADD COLUMN "dueDate" DATE, ADD COLUMN "paidAt" DATE;
ALTER TABLE "revenues" ADD COLUMN "dueDate" DATE, ADD COLUMN "collectedAt" DATE;
CREATE INDEX "costs_companyId_dueDate_idx" ON "costs"("companyId", "dueDate");
CREATE INDEX "revenues_companyId_dueDate_idx" ON "revenues"("companyId", "dueDate");
