import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const bankAccounts = sqliteTable("bank_accounts", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  institution: text("institution").notNull(),
  mask: text("mask").notNull(),
  openingBalanceCents: integer("opening_balance_cents").notNull(),
  openingDate: text("opening_date").notNull(),
  active: integer("active").notNull().default(1),
});

export const categories = sqliteTable("categories", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind").notNull(),
  color: text("color").notNull(),
  icon: text("icon").notNull(),
});

export const payables = sqliteTable("payables", {
  id: text("id").primaryKey(),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  party: text("party").notNull(),
  documentNumber: text("document_number").notNull(),
  categoryId: text("category_id").notNull(),
  dueDate: text("due_date").notNull(),
  amountCents: integer("amount_cents").notNull(),
  paidCents: integer("paid_cents").notNull().default(0),
  status: text("status").notNull(),
  notes: text("notes").notNull().default(""),
  createdBy: text("created_by").notNull(),
  createdAt: text("created_at").notNull(),
});

export const importBatches = sqliteTable("import_batches", {
  id: text("id").primaryKey(),
  fileName: text("file_name").notNull(),
  rowsTotal: integer("rows_total").notNull(),
  rowsImported: integer("rows_imported").notNull(),
  rowsInvalid: integer("rows_invalid").notNull(),
  rowsDuplicate: integer("rows_duplicate").notNull(),
  importedBy: text("imported_by").notNull(),
  importedAt: text("imported_at").notNull(),
});

export const transactions = sqliteTable("transactions", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  occurredAt: text("occurred_at").notNull(),
  description: text("description").notNull(),
  amountCents: integer("amount_cents").notNull(),
  direction: text("direction").notNull(),
  status: text("status").notNull(),
  categoryId: text("category_id"),
  suggestedCategoryId: text("suggested_category_id"),
  suggestionReason: text("suggestion_reason").notNull().default(""),
  fingerprint: text("fingerprint").notNull().unique(),
  importBatchId: text("import_batch_id"),
  createdBy: text("created_by").notNull(),
  createdAt: text("created_at").notNull(),
});

export const reconciliations = sqliteTable("reconciliations", {
  id: text("id").primaryKey(),
  transactionId: text("transaction_id").notNull(),
  payableId: text("payable_id"),
  kind: text("kind").notNull(),
  amountCents: integer("amount_cents").notNull(),
  differenceCents: integer("difference_cents").notNull().default(0),
  status: text("status").notNull(),
  note: text("note").notNull().default(""),
  actorId: text("actor_id").notNull(),
  actorName: text("actor_name").notNull(),
  createdAt: text("created_at").notNull(),
});

export const approvals = sqliteTable("approvals", {
  id: text("id").primaryKey(),
  itemType: text("item_type").notNull(),
  itemId: text("item_id").notNull(),
  submittedBy: text("submitted_by").notNull(),
  submittedName: text("submitted_name").notNull(),
  status: text("status").notNull(),
  reviewerId: text("reviewer_id"),
  reviewerName: text("reviewer_name"),
  returnReason: text("return_reason").notNull().default(""),
  submittedAt: text("submitted_at").notNull(),
  reviewedAt: text("reviewed_at"),
});

export const classificationRules = sqliteTable("classification_rules", {
  id: text("id").primaryKey(),
  pattern: text("pattern").notNull(),
  categoryId: text("category_id").notNull(),
  direction: text("direction").notNull(),
  reason: text("reason").notNull(),
  priority: integer("priority").notNull().default(50),
  active: integer("active").notNull().default(1),
});

export const demoMembers = sqliteTable("demo_members", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  role: text("role").notNull(),
  email: text("email").notNull(),
});

export const auditLog = sqliteTable("audit_log", {
  id: text("id").primaryKey(),
  actorId: text("actor_id").notNull(),
  actorName: text("actor_name").notNull(),
  actorRole: text("actor_role").notNull(),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id").notNull(),
  details: text("details").notNull(),
  createdAt: text("created_at").notNull(),
});
