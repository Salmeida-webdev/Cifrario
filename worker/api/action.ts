import { env } from "cloudflare:workers";
import { hasAppSession } from "../../app/app-session";

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  const expected = env.CIFRARIO_FRONTEND_URL;
  if (!origin || !expected) return false;
  try { return new URL(origin).origin === new URL(expected).origin; } catch { return false; }
}

type DemoActor = { id: string; name: string; role: "admin" | "finance" | "viewer" };
const isoNow = () => new Date().toISOString();
const id = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

function fingerprint(row: { date: string; description: string; amountCents: number; direction: string; accountId: string }) {
  const description = row.description.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  return `${row.date}|${description}|${row.amountCents}|${row.direction}|${row.accountId}`;
}

async function actorFor(db: D1Database, personaId: string, user: { userId: string; displayName: string }): Promise<DemoActor | null> {
  const m = await db.prepare("SELECT id,name,role FROM demo_members WHERE id=?").bind(personaId).first<DemoActor>();
  return m ? { ...m, id: m.id, name: m.name } : null;
}

async function audit(db: D1Database, userId: string, actor: DemoActor, action: string, entityType: string, entityId: string, details: unknown) {
  await db.prepare("INSERT INTO audit_log (id,actor_id,actor_name,actor_role,action,entity_type,entity_id,details,created_at) VALUES (?,?,?,?,?,?,?,?,?)")
    .bind(id("audit"), userId, `${actor.name} · perfil de demonstração`, actor.role, action, entityType, entityId, JSON.stringify(details), isoNow()).run();
}

function result(message: string, status = 200, data?: unknown) {
  return Response.json({ ok: status < 400, message, ...(data === undefined ? {} : { data }) }, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return result("Origem inválida.", 403);
  const user = { userId: "demo", displayName: "Demonstração" };
  if (!await hasAppSession(user.userId, request.headers.get("cookie"))) return result("Entre com a senha do Cifrário para continuar.", 401);
  const db = env.DB;
  if (!db) return result("O banco Cloudflare D1 não está disponível.", 503);
  let body: any;
  try { body = await request.json(); } catch { return result("O corpo da solicitação não é JSON válido.", 400); }
  const actor = await actorFor(db, String(body?.personaId ?? "member-admin"), user);
  if (!actor) return result("Perfil de demonstração não encontrado.", 400);
  const action = String(body?.action ?? "");
  const payload = body?.payload ?? {};
  const isEditor = actor.role === "admin" || actor.role === "finance";
  if (!isEditor) return result("O perfil de consulta pode visualizar, mas não alterar registros.", 403);

  try {
    if (action === "import") {
      const rows = Array.isArray(payload.rows) ? payload.rows : [];
      if (!rows.length) return result("Não há linhas válidas para importar.", 400);
      if (rows.length > 500) return result("Importe no máximo 500 linhas por arquivo.", 400);
      const batchId = id("batch");
      const importedAt = isoNow();
      let imported = 0;
      let duplicateCount = Number(payload.duplicates ?? 0);
      for (const raw of rows) {
        const row = {
          date: String(raw.date ?? ""),
          description: String(raw.description ?? "").trim().slice(0, 180),
          amountCents: Math.round(Number(raw.amountCents)),
          direction: raw.direction === "in" ? "in" : raw.direction === "out" ? "out" : "",
          accountId: String(raw.accountId ?? "conta-operacional"),
        };
        if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date) || !row.description || !Number.isSafeInteger(row.amountCents) || row.amountCents <= 0 || !row.direction) continue;
        const dupe = await db.prepare("SELECT id FROM transactions WHERE fingerprint=?").bind(fingerprint(row)).first<{ id: string }>();
        if (dupe) { duplicateCount++; continue; }
        const rule = await db.prepare("SELECT category_id,reason FROM classification_rules WHERE active=1 AND direction IN (?, 'both') AND instr(upper(?), upper(pattern))>0 ORDER BY priority DESC LIMIT 1").bind(row.direction, row.description).first<{ category_id: string; reason: string }>();
        await db.prepare("INSERT INTO transactions (id,account_id,occurred_at,description,amount_cents,direction,status,category_id,suggested_category_id,suggestion_reason,fingerprint,import_batch_id,created_by,created_at) VALUES (?,?,?,?,?,?,'pending',NULL,?,?,?,?,?,?)")
          .bind(id("tx"), row.accountId, row.date, row.description, row.amountCents, row.direction, rule?.category_id ?? null, rule?.reason ?? "Nenhuma regra local correspondeu; escolha a categoria manualmente.", fingerprint(row), batchId, user.userId, importedAt).run();
        imported++;
      }
      await db.prepare("INSERT INTO import_batches (id,file_name,rows_total,rows_imported,rows_invalid,rows_duplicate,imported_by,imported_at) VALUES (?,?,?,?,?,?,?,?)")
        .bind(batchId, String(payload.fileName ?? "extrato.csv").slice(0, 120), Number(payload.totalRows ?? rows.length), imported, Number(payload.invalid ?? 0), duplicateCount, user.userId, importedAt).run();
      await audit(db, user.userId, actor, "importou extrato CSV", "import_batch", batchId, { imported, invalid: Number(payload.invalid ?? 0), duplicates: duplicateCount, fileName: payload.fileName });
      return result(`${imported} movimentação(ões) válida(s) importada(s); ${duplicateCount} duplicidade(s) ignorada(s).`, 200, { imported, duplicates: duplicateCount, batchId });
    }

    if (action === "reconcile") {
      const transactionId = String(payload.transactionId ?? "");
      const payableId = String(payload.payableId ?? "");
      const tx = await db.prepare("SELECT * FROM transactions WHERE id=?").bind(transactionId).first<any>();
      const bill = await db.prepare("SELECT * FROM payables WHERE id=?").bind(payableId).first<any>();
      if (!tx || !bill) return result("Movimentação ou conta não encontrada.", 404);
      const prior = await db.prepare("SELECT id FROM reconciliations WHERE transaction_id=? AND status='confirmed' LIMIT 1").bind(transactionId).first<{id:string}>();
      if (prior) return result("Esta movimentação já tem uma conciliação confirmada. Revise o histórico antes de registrar outro vínculo.", 409);
      if ((tx.direction === "in" && bill.kind !== "receivable") || (tx.direction === "out" && bill.kind !== "payable")) return result("A movimentação e a conta têm direções incompatíveis.", 400);
      if (bill.status === "pending_approval") return result("A conta precisa ser aprovada antes da conciliação.", 409);
      const remaining = Math.max(0, Number(bill.amount_cents) - Number(bill.paid_cents));
      const amount = Number(tx.amount_cents);
      const applied = Math.min(amount, remaining);
      const rawDifference = amount - remaining;
      const treatment = payload.treatment === "partial" ? "partial" : payload.treatment === "divergence" ? "divergence" : "automatic";
      const nextPaid = Number(bill.paid_cents) + applied;
      const isPartial = nextPaid < Number(bill.amount_cents);
      const recKind = rawDifference > 0 || (rawDifference < 0 && treatment === "divergence") ? "divergence" : isPartial ? "partial" : "full";
      const difference = recKind === "divergence" ? Math.abs(rawDifference) : 0;
      const txStatus = difference > 0 ? "divergence" : isPartial ? "partial" : "conciliated";
      const billStatus = isPartial ? "partial" : "paid";
      const note = String(payload.note ?? "Vínculo confirmado manualmente após revisão da pessoa responsável.").slice(0, 500);
      const pending = await db.prepare("SELECT id FROM reconciliations WHERE transaction_id=? AND status='pending' ORDER BY created_at DESC LIMIT 1").bind(transactionId).first<{ id: string }>();
      if (pending) {
        await db.prepare("UPDATE reconciliations SET payable_id=?,kind=?,amount_cents=?,difference_cents=?,status='confirmed',note=?,actor_id=?,actor_name=?,created_at=? WHERE id=?")
          .bind(payableId, recKind, amount, difference, note, user.userId, `${actor.name} · perfil de demonstração`, isoNow(), pending.id).run();
      } else {
        await db.prepare("INSERT INTO reconciliations (id,transaction_id,payable_id,kind,amount_cents,difference_cents,status,note,actor_id,actor_name,created_at) VALUES (?,?,?,?,?,?, 'confirmed',?,?,?,?)")
          .bind(id("rec"), transactionId, payableId, recKind, amount, difference, note, user.userId, `${actor.name} · perfil de demonstração`, isoNow()).run();
      }
      await db.prepare("UPDATE transactions SET status=?,category_id=?,suggestion_reason=? WHERE id=?").bind(txStatus, bill.category_id, recKind === "divergence" ? `Divergência de ${difference} centavos registrada e mantida para revisão.` : recKind === "partial" ? "Pagamento parcial vinculado; saldo restante continua previsto." : "Correspondência confirmada por uma pessoa.", transactionId).run();
      await db.prepare("UPDATE payables SET paid_cents=?,status=? WHERE id=?").bind(nextPaid, billStatus, payableId).run();
      await audit(db, user.userId, actor, "confirmou conciliação", "transaction", transactionId, { payableId, amountCents: amount, appliedCents: applied, differenceCents: difference, kind: recKind, note });
      return result(recKind === "partial" ? "Pagamento parcial registrado; o saldo restante continua aberto." : recKind === "divergence" ? `Vínculo salvo com diferença de ${formatMoney(difference)} para revisão.` : "Conciliação confirmada e conta atualizada.");
    }

    if (action === "unmatched") {
      const transactionId = String(payload.transactionId ?? "");
      const tx = await db.prepare("SELECT id FROM transactions WHERE id=?").bind(transactionId).first();
      if (!tx) return result("Movimentação não encontrada.", 404);
      const prior = await db.prepare("SELECT id FROM reconciliations WHERE transaction_id=? AND status='confirmed' LIMIT 1").bind(transactionId).first<{id:string}>();
      if (prior) return result("Esta movimentação já tem uma conciliação confirmada; não é possível reabri-la como item sem par.", 409);
      const note = String(payload.note ?? "Sem documento ou conta correspondente; investigar origem.").slice(0, 500);
      await db.prepare("UPDATE transactions SET status='unmatched' WHERE id=?").bind(transactionId).run();
      const pending = await db.prepare("SELECT id FROM reconciliations WHERE transaction_id=? AND status='pending' LIMIT 1").bind(transactionId).first<{ id: string }>();
      if (pending) await db.prepare("UPDATE reconciliations SET note=?,actor_id=?,actor_name=?,created_at=? WHERE id=?").bind(note, user.userId, actor.name, isoNow(), pending.id).run();
      else await db.prepare("INSERT INTO reconciliations (id,transaction_id,payable_id,kind,amount_cents,difference_cents,status,note,actor_id,actor_name,created_at) VALUES (?,?,NULL,'unmatched',0,0,'pending',?,?,?,?)").bind(id("rec"), transactionId, note, user.userId, actor.name, isoNow()).run();
      await audit(db, user.userId, actor, "registrou item sem correspondente", "transaction", transactionId, { note });
      return result("Pendência sem correspondente registrada para acompanhamento.");
    }

    if (action === "classify") {
      const transactionId = String(payload.transactionId ?? "");
      const categoryId = String(payload.categoryId ?? "");
      const category = await db.prepare("SELECT id,name FROM categories WHERE id=?").bind(categoryId).first<{id:string;name:string}>();
      if (!category) return result("Categoria não encontrada.", 404);
      await db.prepare("UPDATE transactions SET category_id=?,suggestion_reason=? WHERE id=?").bind(categoryId, "Categoria confirmada pela pessoa revisora.", transactionId).run();
      await audit(db, user.userId, actor, "confirmou classificação", "transaction", transactionId, { categoryId, categoryName: category.name });
      return result(`Categoria “${category.name}” confirmada.`);
    }

    if (action === "reject-suggestion") {
      const transactionId = String(payload.transactionId ?? "");
      await db.prepare("UPDATE transactions SET suggested_category_id=NULL,suggestion_reason=? WHERE id=?").bind("Sugestão rejeitada; escolha uma categoria manualmente.", transactionId).run();
      await audit(db, user.userId, actor, "rejeitou sugestão de categoria", "transaction", transactionId, { reason: String(payload.reason ?? "Revisão humana") });
      return result("Sugestão rejeitada. A movimentação continua sem categoria confirmada.");
    }

    if (action === "create-payable") {
      const kind = payload.kind === "receivable" ? "receivable" : "payable";
      const amountCents = Math.round(Number(payload.amountCents));
      const title = String(payload.title ?? "").trim().slice(0, 120);
      const party = String(payload.party ?? "").trim().slice(0, 120);
      const dueDate = String(payload.dueDate ?? "");
      const categoryId = String(payload.categoryId ?? "outros");
      if (!title || !party || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || !Number.isSafeInteger(amountCents) || amountCents <= 0) return result("Preencha descrição, cliente/fornecedor, vencimento e um valor válido.", 400);
      const category = await db.prepare("SELECT id FROM categories WHERE id=?").bind(categoryId).first();
      if (!category) return result("Selecione uma categoria válida.", 400);
      const payableId = id("pay");
      const now = isoNow();
      await db.prepare("INSERT INTO payables (id,kind,title,party,document_number,category_id,due_date,amount_cents,paid_cents,status,notes,created_by,created_at) VALUES (?,?,?,?,?,?,?, ?,0,'pending_approval',?,?,?)")
        .bind(payableId, kind, title, party, String(payload.documentNumber ?? "DOC-FICT-" + Date.now()).slice(0, 50), categoryId, dueDate, amountCents, String(payload.notes ?? "").slice(0, 300), actor.id, now).run();
      await db.prepare("INSERT INTO approvals (id,item_type,item_id,submitted_by,submitted_name,status,reviewer_id,reviewer_name,return_reason,submitted_at,reviewed_at) VALUES (?,?,?, ?,?,'pending',NULL,NULL,'',?,NULL)")
        .bind(id("approval"), "payable", payableId, actor.id, actor.name, now).run();
      await audit(db, user.userId, actor, "preparou conta para aprovação", "payable", payableId, { kind, title, party, amountCents, dueDate });
      return result("Lançamento preparado e enviado para aprovação por outra pessoa.");
    }

    if (action === "approval") {
      if (actor.role !== "admin") return result("Somente o perfil de administração pode aprovar ou devolver lançamentos.", 403);
      const approvalId = String(payload.approvalId ?? "");
      const status = payload.status === "returned" ? "returned" : "approved";
      const approval = await db.prepare("SELECT * FROM approvals WHERE id=?").bind(approvalId).first<any>();
      if (!approval || approval.status !== "pending") return result("A aprovação não está mais pendente.", 409);
      if (approval.submitted_by === actor.id) return result("Outra pessoa precisa revisar este lançamento. O perfil atual é o mesmo que preparou.", 403);
      const reason = String(payload.reason ?? "").trim().slice(0, 500);
      if (status === "returned" && reason.length < 5) return result("Informe uma justificativa de pelo menos 5 caracteres para devolver.", 400);
      await db.prepare("UPDATE approvals SET status=?,reviewer_id=?,reviewer_name=?,return_reason=?,reviewed_at=? WHERE id=?")
        .bind(status, actor.id, actor.name, status === "returned" ? reason : "", isoNow(), approvalId).run();
      await db.prepare("UPDATE payables SET status=? WHERE id=?").bind(status === "approved" ? "open" : "returned", approval.item_id).run();
      await audit(db, user.userId, actor, status === "approved" ? "aprovou lançamento" : "devolveu lançamento", "approval", approvalId, { itemId: approval.item_id, reason });
      return result(status === "approved" ? "Lançamento aprovado e liberado para o fluxo financeiro." : "Lançamento devolvido com justificativa registrada.");
    }

    if (action === "rule") {
      if (actor.role !== "admin") return result("Somente administração pode alterar as regras locais.", 403);
      const pattern = String(payload.pattern ?? "").trim().slice(0, 60).toUpperCase();
      const categoryId = String(payload.categoryId ?? "");
      const direction = payload.direction === "in" ? "in" : "out";
      const category = await db.prepare("SELECT id FROM categories WHERE id=?").bind(categoryId).first();
      if (pattern.length < 3 || !category) return result("Informe um termo com pelo menos 3 caracteres e uma categoria.", 400);
      const ruleId = id("rule");
      await db.prepare("INSERT INTO classification_rules (id,pattern,category_id,direction,reason,priority,active) VALUES (?,?,?,?,?,50,1)")
        .bind(ruleId, pattern, categoryId, direction, `A descrição contém “${pattern}”; confirme antes de gravar.`).run();
      await audit(db, user.userId, actor, "criou regra de classificação", "classification_rule", ruleId, { pattern, categoryId, direction });
      return result("Regra salva. Ela apenas sugere uma categoria; a pessoa ainda confirma.");
    }

    return result("Ação não reconhecida.", 400);
  } catch (error) {
    console.error("Cifrário action error", error);
    return result("Não foi possível salvar a alteração. Revise os dados e tente novamente.", 500);
  }
}

function formatMoney(cents: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
}
