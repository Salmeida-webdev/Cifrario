import { env } from "cloudflare:workers";
import { hasAppSession } from "../../app/app-session";

const now = "2026-11-28T09:00:00.000-03:00";

async function seed(db: D1Database) {
  const existing = await db.prepare("SELECT COUNT(*) AS n FROM transactions").first<{ n: number }>();
  if ((existing?.n ?? 0) > 0) return;

  const accounts = [
    ["conta-operacional", "Conta operacional", "Banco Aurora", "•• 4821", 4285000, "2026-11-01"],
    ["conta-reserva", "Reserva de caixa", "Cooperativa Horizonte", "•• 0914", 1850000, "2026-11-01"],
  ];
  const cats = [
    ["vendas", "Vendas e serviços", "in", "#138a77", "receipt"],
    ["fornecedores", "Fornecedores", "out", "#345b66", "boxes"],
    ["servicos", "Serviços profissionais", "both", "#607b89", "briefcase-business"],
    ["energia", "Energia e estrutura", "out", "#d9a345", "zap"],
    ["marketing", "Marketing", "out", "#8e7ab9", "sparkles"],
    ["impostos", "Impostos", "out", "#d86f64", "landmark"],
    ["tarifas", "Tarifas bancárias", "out", "#82929a", "circle-dollar-sign"],
    ["folha", "Equipe e folha", "out", "#4c88a5", "users"],
    ["transferencias", "Transferências", "both", "#5d7d66", "arrow-left-right"],
    ["outros", "Outros", "both", "#a28b61", "circle-ellipsis"],
  ];
  for (const a of accounts) {
    await db.prepare("INSERT OR IGNORE INTO bank_accounts (id,name,institution,mask,opening_balance_cents,opening_date,active) VALUES (?,?,?,?,?,?,1)").bind(...a).run();
  }
  for (const c of cats) {
    await db.prepare("INSERT OR IGNORE INTO categories (id,name,kind,color,icon) VALUES (?,?,?,?,?)").bind(...c).run();
  }

  const bills = [
    ["rec-atelie", "receivable", "Projeto de identidade visual", "Ateliê Horizonte", "NF-FICT-1048", "vendas", "2026-11-27", 185000, 0, "open", "Parcela final do projeto", "demo-financeiro", now],
    ["rec-mercado", "receivable", "Lote de kits de balcão", "Mercado da Praça", "NF-FICT-1052", "vendas", "2026-11-30", 845000, 0, "open", "Venda faturada para demonstração", "demo-financeiro", now],
    ["pay-planalto", "payable", "Embalagens novembro", "Planalto Embalagens", "BOL-FICT-771", "fornecedores", "2026-11-25", 196000, 0, "open", "Pagamento parcial previsto", "demo-financeiro", now],
    ["pay-nuvem", "payable", "Licenças e infraestrutura", "Nuvem Componentes", "NF-FICT-883", "marketing", "2026-11-27", 249000, 0, "open", "A diferença do extrato precisa de revisão", "demo-financeiro", now],
    ["pay-luz", "payable", "Fatura de energia", "Luz do Sertão", "FAT-FICT-991", "energia", "2026-11-22", 128450, 128450, "paid", "Conta paga e conciliada no cenário fictício", "demo-financeiro", now],
    ["pay-contabilidade", "payable", "Assessoria contábil", "Ponto Claro Contábil", "NFS-FICT-413", "servicos", "2026-12-05", 56000, 0, "open", "Vencimento futuro", "demo-financeiro", now],
    ["pay-imposto", "payable", "Guia de tributos", "Receita Nacional (fictício)", "GUIA-FICT-118", "impostos", "2026-11-21", 74300, 0, "overdue", "Exemplo de conta vencida", "demo-financeiro", now],
    ["pay-marketing", "payable", "Produção de catálogo", "Estúdio Dobra", "NF-FICT-088", "marketing", "2026-12-10", 125000, 0, "pending_approval", "Aguardando aprovação de outra pessoa", "member-finance", now],
  ];
  for (const b of bills) {
    await db.prepare("INSERT OR IGNORE INTO payables (id,kind,title,party,document_number,category_id,due_date,amount_cents,paid_cents,status,notes,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(...b).run();
  }

  const txs = [
    ["tx-atelie", "conta-operacional", "2026-11-27", "PIX recebido • Ateliê Horizonte", 185000, "in", "pending", null, "vendas", "Descrição contém Ateliê Horizonte e corresponde ao recebível aberto.", "2026-11-27|pix recebido atelie horizonte|185000|in|conta-operacional", null, "demo-financeiro", now],
    ["tx-mercado", "conta-operacional", "2026-11-27", "PIX recebido • Mercado da Praça", 845000, "in", "pending", null, "vendas", "Valor e descrição coincidem com o documento de venda.", "2026-11-27|pix recebido mercado da praca|845000|in|conta-operacional", null, "demo-financeiro", now],
    ["tx-planalto", "conta-operacional", "2026-11-26", "TED • Planalto Embalagens • parcela", 98000, "out", "pending", null, "fornecedores", "O valor é menor que o saldo em aberto: possível pagamento parcial.", "2026-11-26|ted planalto embalagens parcela|98000|out|conta-operacional", null, "demo-financeiro", now],
    ["tx-nuvem", "conta-operacional", "2026-11-27", "TED • Nuvem Componentes", 247000, "out", "pending", null, "marketing", "A descrição coincide, mas o extrato difere R$ 20,00 do documento.", "2026-11-27|ted nuvem componentes|247000|out|conta-operacional", null, "demo-financeiro", now],
    ["tx-luz", "conta-reserva", "2026-11-20", "PIX • Luz do Sertão", 128450, "out", "conciliated", "energia", "energia", "Valor exato e nome do fornecedor coincidem.", "2026-11-20|pix luz do sertao|128450|out|conta-reserva", null, "demo-financeiro", now],
    ["tx-tarifa", "conta-operacional", "2026-11-24", "TARIFA PIX • Banco Aurora", 1590, "out", "pending", null, "tarifas", "A palavra TARIFA ativa a regra local de tarifas bancárias.", "2026-11-24|tarifa pix banco aurora|1590|out|conta-operacional", null, "demo-financeiro", now],
    ["tx-sem-par", "conta-operacional", "2026-11-23", "PIX • ORIGEM NÃO IDENTIFICADA", 62000, "out", "unmatched", null, "outros", "Nenhuma conta em aberto com este valor, data ou descrição.", "2026-11-23|pix origem nao identificada|62000|out|conta-operacional", null, "demo-financeiro", now],
    ["tx-dupe", "conta-operacional", "2026-11-27", "PIX recebido • Mercado da Praça", 845000, "in", "duplicate", null, "vendas", "Duplicidade fictícia já sinalizada no conjunto de demonstração.", "2026-11-27|pix recebido mercado da praca|845000|in|conta-operacional#demo", null, "demo-financeiro", now],
    ["tx-folha", "conta-operacional", "2026-11-25", "PIX • FOLHA EQUIPE NOVEMBRO", 640000, "out", "conciliated", "folha", "folha", "Regra local reconheceu FOLHA e sugeriu Equipe e folha.", "2026-11-25|pix folha equipe novembro|640000|out|conta-operacional", null, "demo-financeiro", now],
    ["tx-servico", "conta-operacional", "2026-11-26", "PIX recebido • Oficina Norte", 320000, "in", "pending", null, "vendas", "A descrição não tem vínculo documental; revisar classificação e conta.", "2026-11-26|pix recebido oficina norte|320000|in|conta-operacional", null, "demo-financeiro", now],
  ];
  for (const t of txs) {
    await db.prepare("INSERT OR IGNORE INTO transactions (id,account_id,occurred_at,description,amount_cents,direction,status,category_id,suggested_category_id,suggestion_reason,fingerprint,import_batch_id,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(...t).run();
  }

  const members = [
    ["member-admin", "Ana Martins", "admin", "ana@cifrario.demo"],
    ["member-finance", "Bruno Nascimento", "finance", "bruno@cifrario.demo"],
    ["member-viewer", "Camila Rocha", "viewer", "camila@cifrario.demo"],
  ];
  for (const m of members) await db.prepare("INSERT OR IGNORE INTO demo_members (id,name,role,email) VALUES (?,?,?,?)").bind(...m).run();

  const rules = [
    ["rule-tarifa", "TARIFA", "tarifas", "out", "A descrição contém TARIFA.", 100, 1],
    ["rule-luz", "LUZ DO SERTÃO", "energia", "out", "A descrição contém o fornecedor de energia.", 90, 1],
    ["rule-folha", "FOLHA", "folha", "out", "A descrição contém FOLHA.", 90, 1],
    ["rule-imposto", "GUIA", "impostos", "out", "A descrição contém GUIA.", 70, 1],
    ["rule-venda", "PIX RECEBIDO", "vendas", "in", "Entrada PIX reconhecida como receita; confirme a categoria.", 40, 1],
  ];
  for (const rule of rules) await db.prepare("INSERT OR IGNORE INTO classification_rules (id,pattern,category_id,direction,reason,priority,active) VALUES (?,?,?,?,?,?,?)").bind(...rule).run();

  await db.prepare("INSERT OR IGNORE INTO approvals (id,item_type,item_id,submitted_by,submitted_name,status,reviewer_id,reviewer_name,return_reason,submitted_at,reviewed_at) VALUES (?,?,?,?,?,'pending',NULL,NULL,'',?,NULL)").bind("approval-marketing", "payable", "pay-marketing", "member-finance", "Bruno Nascimento", now).run();
  await db.prepare("INSERT OR IGNORE INTO reconciliations (id,transaction_id,payable_id,kind,amount_cents,difference_cents,status,note,actor_id,actor_name,created_at) VALUES (?,?,?,?,?,0,'confirmed',?,?,?,?)").bind("rec-luz", "tx-luz", "pay-luz", "full", 128450, "Conciliação inicial do cenário fictício.", "demo-admin", "Ana Martins", now).run();
  await db.prepare("INSERT OR IGNORE INTO reconciliations (id,transaction_id,payable_id,kind,amount_cents,difference_cents,status,note,actor_id,actor_name,created_at) VALUES (?,?,NULL,'unmatched',0,0,'pending',?,?,?,?)").bind("rec-unmatched", "tx-sem-par", "Sem documento correspondente; exige investigação.", "demo-admin", "Ana Martins", now).run();
}

export async function GET(request: Request) {
  const user = { userId: "demo", displayName: "Demonstração" };
  if (!await hasAppSession(user.userId, request.headers.get("cookie"))) return Response.json({ error: "Entre com a senha do Cifrário para continuar." }, { status: 401, headers: { "Cache-Control": "private, no-store" } });
  const db = env.DB;
  if (!db) return Response.json({ error: "O banco Cloudflare D1 não está disponível." }, { status: 503 });
  try {
    await seed(db);
    const [accounts, categories, payables, transactions, reconciliations, approvals, rules, members, audit, batches] = await Promise.all([
      db.prepare("SELECT * FROM bank_accounts ORDER BY name").all(),
      db.prepare("SELECT * FROM categories ORDER BY name").all(),
      db.prepare("SELECT p.*, c.name AS category_name, c.color AS category_color FROM payables p LEFT JOIN categories c ON c.id=p.category_id ORDER BY p.due_date").all(),
      db.prepare("SELECT t.*, a.name AS account_name, c.name AS category_name, c.color AS category_color, s.name AS suggested_category_name FROM transactions t LEFT JOIN bank_accounts a ON a.id=t.account_id LEFT JOIN categories c ON c.id=t.category_id LEFT JOIN categories s ON s.id=t.suggested_category_id ORDER BY t.occurred_at DESC, t.created_at DESC").all(),
      db.prepare("SELECT * FROM reconciliations ORDER BY created_at DESC").all(),
      db.prepare("SELECT * FROM approvals ORDER BY submitted_at DESC").all(),
      db.prepare("SELECT r.*, c.name AS category_name FROM classification_rules r JOIN categories c ON c.id=r.category_id ORDER BY r.priority DESC").all(),
      db.prepare("SELECT * FROM demo_members ORDER BY role,name").all(),
      db.prepare("SELECT * FROM audit_log ORDER BY created_at DESC LIMIT 50").all(),
      db.prepare("SELECT * FROM import_batches ORDER BY imported_at DESC LIMIT 10").all(),
    ]);
    return Response.json({ ok: true, user: { id: user.userId, name: user.displayName }, data: { accounts: accounts.results, categories: categories.results, payables: payables.results, transactions: transactions.results, reconciliations: reconciliations.results, approvals: approvals.results, rules: rules.results, members: members.results, audit: audit.results, batches: batches.results } }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Cifrário demo data error", error);
    return Response.json({ error: "Não foi possível carregar os dados da demonstração." }, { status: 500 });
  }
}
