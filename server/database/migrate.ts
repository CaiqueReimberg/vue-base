import { randomUUID } from 'node:crypto'
import type pg from 'pg'

export const DEFAULT_CATEGORIES: Array<[string, 'expense' | 'income']> = [
  ['Alimentação', 'expense'],
  ['Restaurantes', 'expense'],
  ['Supermercado', 'expense'],
  ['Delivery', 'expense'],
  ['Moradia', 'expense'],
  ['Aluguel', 'expense'],
  ['Financiamento', 'expense'],
  ['Condomínio', 'expense'],
  ['Energia', 'expense'],
  ['Água', 'expense'],
  ['Internet', 'expense'],
  ['Transporte', 'expense'],
  ['Combustível', 'expense'],
  ['Uber/Taxi', 'expense'],
  ['Manutenção Veículo', 'expense'],
  ['Seguro Veículo', 'expense'],
  ['Estacionamento', 'expense'],
  ['Saúde', 'expense'],
  ['Plano de Saúde', 'expense'],
  ['Farmácia', 'expense'],
  ['Academia', 'expense'],
  ['Educação', 'expense'],
  ['Cursos', 'expense'],
  ['Faculdade', 'expense'],
  ['Livros', 'expense'],
  ['Lazer', 'expense'],
  ['Viagem', 'expense'],
  ['Streaming', 'expense'],
  ['Jogos', 'expense'],
  ['Eventos', 'expense'],
  ['Compras', 'expense'],
  ['Roupas', 'expense'],
  ['Eletrônicos', 'expense'],
  ['Casa', 'expense'],
  ['Assinaturas', 'expense'],
  ['Serviços', 'expense'],
  ['Pets', 'expense'],
  ['Impostos', 'expense'],
  ['Taxas', 'expense'],
  ['Dívidas', 'expense'],
  ['Cartão de Crédito', 'expense'],
  ['Presentes', 'expense'],
  ['Doações', 'expense'],
  ['Outros', 'expense'],
  ['Salário', 'income'],
  ['Freelance', 'income'],
  ['Investimentos', 'income'],
  ['Rendimentos', 'income'],
  ['Bônus', 'income'],
  ['Cashback', 'income'],
  ['Venda', 'income'],
  ['Reembolso', 'income'],
  ['Outros', 'income'],
]

interface MigrationStep {
  id: string
  description: string
  up: (schema: string) => string
}

const MIGRATIONS: MigrationStep[] = [
  {
    id: '0001_init_dualpact_schema',
    description: 'Cria schema apartado e tabelas base do DuoPact',
    up: (s) => `
      CREATE TABLE IF NOT EXISTS "${s}".families (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS "${s}".users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        password TEXT NOT NULL,
        name TEXT,
        family_id TEXT REFERENCES "${s}".families(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_${s}_users_family_id ON "${s}".users(family_id);

      CREATE TABLE IF NOT EXISTS "${s}".accounts (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        balance DOUBLE PRECISION NOT NULL DEFAULT 0,
        initial_balance DOUBLE PRECISION NOT NULL DEFAULT 0,
        bank_name TEXT,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        share_with_partner BOOLEAN NOT NULL DEFAULT FALSE,
        user_id TEXT NOT NULL REFERENCES "${s}".users(id) ON DELETE CASCADE,
        family_id TEXT REFERENCES "${s}".families(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_${s}_accounts_user_id ON "${s}".accounts(user_id);

      CREATE TABLE IF NOT EXISTS "${s}".cards (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        limit_amount DOUBLE PRECISION NOT NULL,
        closing_day INTEGER NOT NULL,
        due_day INTEGER NOT NULL,
        bank_name TEXT,
        brand TEXT,
        last4 TEXT,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        share_with_partner BOOLEAN NOT NULL DEFAULT FALSE,
        user_id TEXT NOT NULL REFERENCES "${s}".users(id) ON DELETE CASCADE,
        family_id TEXT REFERENCES "${s}".families(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_${s}_cards_user_id ON "${s}".cards(user_id);

      CREATE TABLE IF NOT EXISTS "${s}".categories (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        user_id TEXT REFERENCES "${s}".users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS "${s}".budgets (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        scope TEXT NOT NULL,
        period TEXT NOT NULL DEFAULT 'monthly',
        audience TEXT NOT NULL DEFAULT 'individual',
        limit_amount DOUBLE PRECISION NOT NULL,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        start_date TEXT,
        end_date TEXT,
        reference_month TEXT,
        owner_id TEXT NOT NULL REFERENCES "${s}".users(id) ON DELETE CASCADE,
        person_id TEXT REFERENCES "${s}".users(id) ON DELETE SET NULL,
        category_id TEXT REFERENCES "${s}".categories(id) ON DELETE SET NULL,
        family_id TEXT REFERENCES "${s}".families(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS "${s}".recurrings (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        kind TEXT NOT NULL,
        type TEXT NOT NULL,
        frequency TEXT NOT NULL DEFAULT 'monthly',
        amount DOUBLE PRECISION NOT NULL,
        description TEXT,
        due_day INTEGER,
        start_date TEXT NOT NULL,
        end_date TEXT,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        is_shared BOOLEAN NOT NULL DEFAULT FALSE,
        user_id TEXT NOT NULL REFERENCES "${s}".users(id) ON DELETE CASCADE,
        account_id TEXT REFERENCES "${s}".accounts(id) ON DELETE SET NULL,
        card_id TEXT REFERENCES "${s}".cards(id) ON DELETE SET NULL,
        category_id TEXT REFERENCES "${s}".categories(id) ON DELETE SET NULL,
        family_id TEXT REFERENCES "${s}".families(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_${s}_recurrings_user_id ON "${s}".recurrings(user_id);

      CREATE TABLE IF NOT EXISTS "${s}".recurring_payments (
        id TEXT PRIMARY KEY,
        recurring_id TEXT NOT NULL REFERENCES "${s}".recurrings(id) ON DELETE CASCADE,
        reference_month TEXT NOT NULL,
        paid_at TEXT NOT NULL,
        user_id TEXT NOT NULL REFERENCES "${s}".users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        UNIQUE(recurring_id, reference_month)
      );

      CREATE INDEX IF NOT EXISTS idx_${s}_recurring_payments_month
        ON "${s}".recurring_payments(reference_month);

      CREATE TABLE IF NOT EXISTS "${s}".transactions (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        amount DOUBLE PRECISION NOT NULL,
        description TEXT NOT NULL,
        occurred_at TEXT NOT NULL,
        due_date TEXT,
        paid_at TEXT,
        reference_month TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        kind TEXT,
        debt_category TEXT,
        installment_number INTEGER,
        installment_total INTEGER,
        is_shared BOOLEAN NOT NULL DEFAULT FALSE,
        notes TEXT,
        user_id TEXT NOT NULL REFERENCES "${s}".users(id) ON DELETE CASCADE,
        account_id TEXT REFERENCES "${s}".accounts(id) ON DELETE CASCADE,
        card_id TEXT REFERENCES "${s}".cards(id) ON DELETE CASCADE,
        category_id TEXT REFERENCES "${s}".categories(id) ON DELETE SET NULL,
        family_id TEXT REFERENCES "${s}".families(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_${s}_transactions_user_month
        ON "${s}".transactions(user_id, reference_month);
    `,
  },
  {
    id: '0002_add_monthly_plans',
    description: 'Adiciona tabela monthly_plans para Renda Mensal, Meta Quero Guardar e Fechamento do Mês',
    up: (s) => `
      CREATE TABLE IF NOT EXISTS "${s}".monthly_plans (
        id TEXT PRIMARY KEY,
        reference_month TEXT NOT NULL,
        monthly_income DOUBLE PRECISION NOT NULL DEFAULT 0,
        savings_goal DOUBLE PRECISION NOT NULL DEFAULT 0,
        savings_paid_at TEXT,
        end_of_month_leftover DOUBLE PRECISION,
        closed_at TEXT,
        notes TEXT,
        user_id TEXT NOT NULL REFERENCES "${s}".users(id) ON DELETE CASCADE,
        family_id TEXT REFERENCES "${s}".families(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_${s}_monthly_plans_user_month
        ON "${s}".monthly_plans(user_id, reference_month);
    `,
  },
  {
    id: '0003_add_recurring_month_overrides',
    description: 'Adiciona tabela recurring_month_overrides para valor variável por mês em contas fixas (ex: Luz, Água)',
    up: (s) => `
      CREATE TABLE IF NOT EXISTS "${s}".recurring_month_overrides (
        id TEXT PRIMARY KEY,
        recurring_id TEXT NOT NULL REFERENCES "${s}".recurrings(id) ON DELETE CASCADE,
        reference_month TEXT NOT NULL,
        amount DOUBLE PRECISION NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(recurring_id, reference_month)
      );

      CREATE INDEX IF NOT EXISTS idx_${s}_recurring_month_overrides_month
        ON "${s}".recurring_month_overrides(reference_month);
    `,
  },
  {
    id: '0004_add_invoice_analyses',
    description: 'Adiciona tabela invoice_analyses para raio-x de faturas de cartão destrinchadas',
    up: (s) => `
      CREATE TABLE IF NOT EXISTS "${s}".invoice_analyses (
        id TEXT PRIMARY KEY,
        card_name TEXT NOT NULL,
        reference_month TEXT NOT NULL,
        total_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
        items_count INTEGER NOT NULL DEFAULT 0,
        items_json TEXT NOT NULL,
        is_shared BOOLEAN NOT NULL DEFAULT TRUE,
        user_id TEXT NOT NULL REFERENCES "${s}".users(id) ON DELETE CASCADE,
        family_id TEXT REFERENCES "${s}".families(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_${s}_invoice_analyses_user_month
        ON "${s}".invoice_analyses(user_id, reference_month);
    `,
  },
  {
    id: '0005_add_user_invoice_analysis_enabled',
    description: 'Adiciona coluna invoice_analysis_enabled na tabela users para feature flag de análise de faturas',
    up: (s) => `
      ALTER TABLE "${s}".users
        ADD COLUMN IF NOT EXISTS invoice_analysis_enabled BOOLEAN NOT NULL DEFAULT FALSE;
    `,
  },
  {
    id: '0006_add_user_is_admin',
    description: 'Adiciona coluna is_admin na tabela users para controle de administradores e gestão de feature flags',
    up: (s) => `
      ALTER TABLE "${s}".users
        ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT FALSE;
    `,
  },
  {
    id: '0007_add_feature_flags',
    description: 'Adiciona tabela feature_flags para controle global de módulos e funcionalidades do sistema',
    up: (s) => `
      CREATE TABLE IF NOT EXISTS "${s}".feature_flags (
        key TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        description TEXT NOT NULL,
        enabled BOOLEAN NOT NULL DEFAULT TRUE,
        updated_at TEXT NOT NULL
      );

      INSERT INTO "${s}".feature_flags (key, label, description, enabled, updated_at)
      VALUES
        ('accounts', 'Dinheiro Guardado (CDBs)', 'Controle de contas, reservas e CDBs', TRUE, NOW()::text),
        ('invoices', 'Análise de Faturas (IA)', 'Destrinchador de faturas OFX e CSV com Gemini (também exige permissão no usuário)', TRUE, NOW()::text),
        ('monthly_control', 'Contas Fixas', 'Gestão de contas fixas e recorrentes do mês', TRUE, NOW()::text),
        ('debts', 'Dívidas & Parcelas', 'Controle de financiamentos e compras parceladas', TRUE, NOW()::text),
        ('cards', 'Cartões de Crédito', 'Cadastro manual de limites e cartões (módulo legado)', FALSE, NOW()::text),
        ('agenda', 'Agenda de Vencimentos', 'Calendário de vencimentos do mês', TRUE, NOW()::text)
      ON CONFLICT (key) DO NOTHING;
    `,
  },
  {
    id: '0008_add_debt_payments',
    description: 'Adiciona tabela debt_payments para baixa mensal independente de financiamentos e parcelamentos',
    up: (s) => `
      CREATE TABLE IF NOT EXISTS "${s}".debt_payments (
        id TEXT PRIMARY KEY,
        transaction_id TEXT NOT NULL REFERENCES "${s}".transactions(id) ON DELETE CASCADE,
        reference_month TEXT NOT NULL,
        paid_at TEXT NOT NULL,
        user_id TEXT NOT NULL REFERENCES "${s}".users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        UNIQUE(transaction_id, reference_month)
      );

      CREATE INDEX IF NOT EXISTS idx_${s}_debt_payments_month
        ON "${s}".debt_payments(reference_month);
    `,
  },
  {
    id: '0009_add_savings_goals',
    description: 'Adiciona metas de poupança e seus aportes para acompanhar progresso',
    up: (s) => `
      CREATE TABLE IF NOT EXISTS "${s}".savings_goals (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        target_amount DOUBLE PRECISION NOT NULL,
        target_date TEXT,
        is_shared BOOLEAN NOT NULL DEFAULT TRUE,
        archived_at TEXT,
        user_id TEXT NOT NULL REFERENCES "${s}".users(id) ON DELETE CASCADE,
        family_id TEXT REFERENCES "${s}".families(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS "${s}".savings_contributions (
        id TEXT PRIMARY KEY,
        goal_id TEXT NOT NULL REFERENCES "${s}".savings_goals(id) ON DELETE CASCADE,
        amount DOUBLE PRECISION NOT NULL,
        contributed_at TEXT NOT NULL,
        note TEXT,
        user_id TEXT NOT NULL REFERENCES "${s}".users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_${s}_savings_contributions_goal
        ON "${s}".savings_contributions(goal_id);
    `,
  },
  {
    id: '0010_add_goal_account_link',
    description: 'Adiciona vinculo account_id em savings_goals para conectar Metas aos CDBs e Contas',
    up: (s) => `
      ALTER TABLE "${s}".savings_goals
        ADD COLUMN IF NOT EXISTS account_id TEXT REFERENCES "${s}".accounts(id) ON DELETE SET NULL;
    `,
  },
  {
    id: '0011_add_user_is_premium',
    description: 'Adiciona coluna is_premium na tabela users para controle de acesso completo vs somente perfil',
    up: (s) => `
      ALTER TABLE "${s}".users
        ADD COLUMN IF NOT EXISTS is_premium BOOLEAN NOT NULL DEFAULT FALSE;

      UPDATE "${s}".users
        SET is_premium = TRUE
        WHERE is_admin = TRUE;
    `,
  },
  {
    id: '0012_add_user_onboarding_state',
    description: 'Adiciona solo_mode e onboarding_completed_at em users para persistir conclusao do onboarding entre dispositivos',
    up: (s) => `
      ALTER TABLE "${s}".users
        ADD COLUMN IF NOT EXISTS solo_mode BOOLEAN NOT NULL DEFAULT FALSE;

      ALTER TABLE "${s}".users
        ADD COLUMN IF NOT EXISTS onboarding_completed_at TEXT;
    `,
  },
  {
    id: '0013_add_couple_overview_and_payer',
    description: 'Adiciona share_overview em families e paid_by_user_id em transactions',
    up: (s) => `
      ALTER TABLE "${s}".families
        ADD COLUMN IF NOT EXISTS share_overview BOOLEAN NOT NULL DEFAULT FALSE;

      ALTER TABLE "${s}".transactions
        ADD COLUMN IF NOT EXISTS paid_by_user_id TEXT REFERENCES "${s}".users(id) ON DELETE SET NULL;
    `,
  },
  {
    id: '0014_add_income_entries',
    description: 'Adiciona tabela income_entries para ganhos fixos e variaveis com origem por mes',
    up: (s) => `
      CREATE TABLE IF NOT EXISTS "${s}".income_entries (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        source TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'freelance',
        amount DOUBLE PRECISION NOT NULL,
        reference_month TEXT NOT NULL,
        received_at TEXT NOT NULL,
        is_recurring BOOLEAN NOT NULL DEFAULT FALSE,
        end_month TEXT,
        notes TEXT,
        user_id TEXT NOT NULL REFERENCES "${s}".users(id) ON DELETE CASCADE,
        family_id TEXT REFERENCES "${s}".families(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_${s}_income_entries_user_month
        ON "${s}".income_entries(user_id, reference_month);
    `,
  },
  {
    id: '0015_add_card_monthly_invoices',
    description: 'Vincula faturas mensais e analises diretamente a cards com idempotencia por card_id e reference_month',
    up: (s) => `
      CREATE TABLE IF NOT EXISTS "${s}".card_monthly_invoices (
        id TEXT PRIMARY KEY,
        card_id TEXT NOT NULL REFERENCES "${s}".cards(id) ON DELETE CASCADE,
        reference_month TEXT NOT NULL,
        amount DOUBLE PRECISION NOT NULL,
        due_day INTEGER,
        is_shared BOOLEAN NOT NULL DEFAULT FALSE,
        paid_at TEXT,
        paid_by_user_id TEXT REFERENCES "${s}".users(id) ON DELETE SET NULL,
        user_id TEXT NOT NULL REFERENCES "${s}".users(id) ON DELETE CASCADE,
        family_id TEXT REFERENCES "${s}".families(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(card_id, reference_month)
      );

      CREATE INDEX IF NOT EXISTS idx_${s}_card_monthly_invoices_user_month
        ON "${s}".card_monthly_invoices(user_id, reference_month);

      ALTER TABLE "${s}".invoice_analyses
        ADD COLUMN IF NOT EXISTS card_id TEXT REFERENCES "${s}".cards(id) ON DELETE SET NULL;

      UPDATE "${s}".feature_flags
        SET enabled = TRUE,
            label = 'Cartões & Faturas',
            description = 'Cadastro de cartões de crédito e lançamento mensal de faturas'
        WHERE key = 'cards';
    `,
  },
  {
    id: '0016_add_telegram_notifications',
    description: 'Adiciona sessao de avisos no Telegram com feature flag, vinculo de conta, preferencias e log de envios',
    up: (s) => `
      ALTER TABLE "${s}".users
        ADD COLUMN IF NOT EXISTS telegram_enabled BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS telegram_chat_id TEXT,
        ADD COLUMN IF NOT EXISTS telegram_username TEXT,
        ADD COLUMN IF NOT EXISTS telegram_linked_at TEXT,
        ADD COLUMN IF NOT EXISTS telegram_link_token TEXT,
        ADD COLUMN IF NOT EXISTS telegram_link_token_expires_at TEXT,
        ADD COLUMN IF NOT EXISTS telegram_notify_enabled BOOLEAN NOT NULL DEFAULT TRUE,
        ADD COLUMN IF NOT EXISTS telegram_days_before INTEGER NOT NULL DEFAULT 3,
        ADD COLUMN IF NOT EXISTS telegram_notify_overdue BOOLEAN NOT NULL DEFAULT TRUE,
        ADD COLUMN IF NOT EXISTS telegram_include_couple BOOLEAN NOT NULL DEFAULT TRUE,
        ADD COLUMN IF NOT EXISTS telegram_last_sent_date TEXT;

      UPDATE "${s}".users
        SET telegram_enabled = TRUE
        WHERE is_admin = TRUE OR is_premium = TRUE;

      CREATE TABLE IF NOT EXISTS "${s}".telegram_notification_logs (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES "${s}".users(id) ON DELETE CASCADE,
        kind TEXT NOT NULL,
        reference_date TEXT NOT NULL,
        items_count INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL,
        summary TEXT,
        error_message TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_${s}_telegram_logs_user_created
        ON "${s}".telegram_notification_logs(user_id, created_at DESC);

      INSERT INTO "${s}".feature_flags (key, label, description, enabled, updated_at)
      VALUES (
        'telegram',
        'Avisos no Telegram',
        'Sessão de vínculo com Bot do Telegram e alertas diários de vencimento',
        TRUE,
        NOW()::text
      )
      ON CONFLICT (key) DO UPDATE
        SET label = EXCLUDED.label,
            description = EXCLUDED.description;
    `,
  },
  {
    id: '0017_add_suggestions',
    description: 'Adiciona mural de sugestoes, votos de apoio e resposta oficial da administracao',
    up: (s) => `
      CREATE TABLE IF NOT EXISTS "${s}".suggestions (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'feature',
        status TEXT NOT NULL DEFAULT 'open',
        admin_note TEXT,
        user_id TEXT NOT NULL REFERENCES "${s}".users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_${s}_suggestions_created
        ON "${s}".suggestions(created_at DESC);

      CREATE TABLE IF NOT EXISTS "${s}".suggestion_votes (
        id TEXT PRIMARY KEY,
        suggestion_id TEXT NOT NULL REFERENCES "${s}".suggestions(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES "${s}".users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        UNIQUE(suggestion_id, user_id)
      );

      CREATE INDEX IF NOT EXISTS idx_${s}_suggestion_votes_suggestion
        ON "${s}".suggestion_votes(suggestion_id);

      INSERT INTO "${s}".feature_flags (key, label, description, enabled, updated_at)
      VALUES (
        'suggestions',
        'Sugestões & Ideias',
        'Mural colaborativo para usuários enviarem ideias, votarem e acompanharem entregas',
        TRUE,
        NOW()::text
      )
      ON CONFLICT (key) DO UPDATE
        SET label = EXCLUDED.label,
            description = EXCLUDED.description;
    `,
  },
  {
    id: '0018_add_contexts_and_shopping_list',
    description: 'Adiciona modo admin_only em feature_flags, preferencia hidden_modules_json em users e modulo Lista de Compras',
    up: (s) => `
      ALTER TABLE "${s}".feature_flags
        ADD COLUMN IF NOT EXISTS admin_only BOOLEAN NOT NULL DEFAULT FALSE;

      ALTER TABLE "${s}".users
        ADD COLUMN IF NOT EXISTS hidden_modules_json TEXT NOT NULL DEFAULT '[]';

      CREATE TABLE IF NOT EXISTS "${s}".shopping_items (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'mercearia',
        quantity TEXT,
        estimated_price DOUBLE PRECISION,
        checked BOOLEAN NOT NULL DEFAULT FALSE,
        checked_at TEXT,
        is_shared BOOLEAN NOT NULL DEFAULT TRUE,
        notes TEXT,
        user_id TEXT NOT NULL REFERENCES "${s}".users(id) ON DELETE CASCADE,
        family_id TEXT REFERENCES "${s}".families(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_${s}_shopping_items_user_checked
        ON "${s}".shopping_items(user_id, checked);

      CREATE INDEX IF NOT EXISTS idx_${s}_shopping_items_family
        ON "${s}".shopping_items(family_id);

      CREATE TABLE IF NOT EXISTS "${s}".shopping_frequent_items (
        id TEXT PRIMARY KEY,
        normalized_name TEXT NOT NULL,
        name TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'mercearia',
        default_quantity TEXT,
        times_added INTEGER NOT NULL DEFAULT 1,
        last_added_at TEXT NOT NULL,
        user_id TEXT NOT NULL REFERENCES "${s}".users(id) ON DELETE CASCADE,
        family_id TEXT REFERENCES "${s}".families(id) ON DELETE SET NULL,
        UNIQUE(user_id, normalized_name)
      );

      INSERT INTO "${s}".feature_flags (key, label, description, enabled, admin_only, updated_at)
      VALUES (
        'shopping_list',
        'Lista de Compras (Casa)',
        'Lista de mercado inteligente por setor no contexto Casa e Rotina',
        TRUE,
        TRUE,
        NOW()::text
      )
      ON CONFLICT (key) DO UPDATE
        SET label = EXCLUDED.label,
            description = EXCLUDED.description;
    `,
  },
  {
    id: '0019_add_home_modules_chores_meals_vehicles',
    description: 'Adiciona modulos Afazeres da Casa, Cardapio da Semana e Historico do Carro no contexto Casa e Rotina',
    up: (s) => `
      CREATE TABLE IF NOT EXISTS "${s}".household_chores (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'geral',
        frequency TEXT NOT NULL DEFAULT 'weekly',
        next_due_date TEXT NOT NULL,
        assigned_user_id TEXT REFERENCES "${s}".users(id) ON DELETE SET NULL,
        auto_rotate BOOLEAN NOT NULL DEFAULT FALSE,
        is_shared BOOLEAN NOT NULL DEFAULT TRUE,
        completed BOOLEAN NOT NULL DEFAULT FALSE,
        last_completed_at TEXT,
        last_completed_by_user_id TEXT REFERENCES "${s}".users(id) ON DELETE SET NULL,
        completed_count INTEGER NOT NULL DEFAULT 0,
        notes TEXT,
        user_id TEXT NOT NULL REFERENCES "${s}".users(id) ON DELETE CASCADE,
        family_id TEXT REFERENCES "${s}".families(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_${s}_household_chores_due
        ON "${s}".household_chores(next_due_date);

      CREATE INDEX IF NOT EXISTS idx_${s}_household_chores_family
        ON "${s}".household_chores(family_id);

      CREATE TABLE IF NOT EXISTS "${s}".chore_completions (
        id TEXT PRIMARY KEY,
        chore_id TEXT NOT NULL REFERENCES "${s}".household_chores(id) ON DELETE CASCADE,
        completed_by_user_id TEXT NOT NULL REFERENCES "${s}".users(id) ON DELETE CASCADE,
        completed_date TEXT NOT NULL,
        family_id TEXT REFERENCES "${s}".families(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_${s}_chore_completions_date
        ON "${s}".chore_completions(completed_date);

      CREATE TABLE IF NOT EXISTS "${s}".meal_plan_entries (
        id TEXT PRIMARY KEY,
        week_start TEXT NOT NULL,
        day_of_week INTEGER NOT NULL,
        slot TEXT NOT NULL DEFAULT 'dinner',
        title TEXT NOT NULL,
        ingredients TEXT,
        cook_user_id TEXT REFERENCES "${s}".users(id) ON DELETE SET NULL,
        is_shared BOOLEAN NOT NULL DEFAULT TRUE,
        notes TEXT,
        user_id TEXT NOT NULL REFERENCES "${s}".users(id) ON DELETE CASCADE,
        family_id TEXT REFERENCES "${s}".families(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_${s}_meal_plan_entries_week
        ON "${s}".meal_plan_entries(week_start);

      CREATE TABLE IF NOT EXISTS "${s}".vehicles (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        brand_model TEXT,
        plate TEXT,
        year INTEGER,
        fuel_type TEXT NOT NULL DEFAULT 'flex',
        current_km INTEGER NOT NULL DEFAULT 0,
        is_shared BOOLEAN NOT NULL DEFAULT TRUE,
        notes TEXT,
        user_id TEXT NOT NULL REFERENCES "${s}".users(id) ON DELETE CASCADE,
        family_id TEXT REFERENCES "${s}".families(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS "${s}".vehicle_records (
        id TEXT PRIMARY KEY,
        vehicle_id TEXT NOT NULL REFERENCES "${s}".vehicles(id) ON DELETE CASCADE,
        type TEXT NOT NULL DEFAULT 'manutencao',
        title TEXT NOT NULL,
        service_date TEXT NOT NULL,
        km_at_service INTEGER,
        cost DOUBLE PRECISION,
        next_due_date TEXT,
        next_due_km INTEGER,
        shop_name TEXT,
        notes TEXT,
        expense_transaction_id TEXT,
        user_id TEXT NOT NULL REFERENCES "${s}".users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_${s}_vehicle_records_vehicle
        ON "${s}".vehicle_records(vehicle_id, service_date DESC);

      INSERT INTO "${s}".feature_flags (key, label, description, enabled, admin_only, updated_at)
      VALUES
        (
          'chores',
          'Afazeres da Casa',
          'Tarefas domésticas, divisão justa e rodízio automático do casal',
          TRUE,
          TRUE,
          NOW()::text
        ),
        (
          'meal_plan',
          'Cardápio da Semana',
          'Planejamento semanal de refeições integrado à Lista de Compras',
          TRUE,
          TRUE,
          NOW()::text
        ),
        (
          'vehicles',
          'Histórico do Carro',
          'Garagem, revisões por KM ou data, documentos e gastos do veículo',
          TRUE,
          TRUE,
          NOW()::text
        )
      ON CONFLICT (key) DO UPDATE
        SET label = EXCLUDED.label,
            description = EXCLUDED.description;
    `,
  },
  {
    id: '0020_add_user_last_access_at',
    description: 'Adiciona coluna last_access_at em users para registrar o ultimo acesso da conta',
    up: (s) => `
      ALTER TABLE "${s}".users
        ADD COLUMN IF NOT EXISTS last_access_at TEXT;
    `,
  },
]

export const LAST_MIGRATION_ID = MIGRATIONS[MIGRATIONS.length - 1]?.id ?? ''

let migrationPromise: Promise<void> | null = null

export function runPostgresMigrations(pool: pg.Pool, schemaName: string): Promise<void> {
  if (migrationPromise) return migrationPromise

  migrationPromise = (async () => {
    const safeSchema = schemaName.replace(/[^a-zA-Z0-9_]/g, '') || 'dualpact'

    // Caminho rápido: se todas as migrations já estão aplicadas, não abre transação
    // nem executa DDL (reduz idas ao banco em cada cold start na Vercel).
    try {
      const quick = await pool.query<{ id: string }>(
        `SELECT id FROM "${safeSchema}"._migrations`,
      )
      const done = new Set(quick.rows.map((r) => r.id))
      if (MIGRATIONS.every((m) => done.has(m.id))) {
        return
      }
    } catch (err) {
      const code = (err as { code?: string })?.code
      // 42P01 (tabela não existe) / 3F000 (schema não existe): segue para criar tudo
      if (code !== '42P01' && code !== '3F000') throw err
    }

    const client = await pool.connect()
    try {
      await client.query('BEGIN')

      // 1. Garante que o schema isolado e a tabela de controle de migrations existam dentro dele
      await client.query(`CREATE SCHEMA IF NOT EXISTS "${safeSchema}";`)
      await client.query(`
        CREATE TABLE IF NOT EXISTS "${safeSchema}"._migrations (
          id TEXT PRIMARY KEY,
          description TEXT NOT NULL,
          applied_at TEXT NOT NULL
        );
      `)

      const appliedRes = await client.query<{ id: string }>(
        `SELECT id FROM "${safeSchema}"._migrations`,
      )
      const appliedIds = new Set(appliedRes.rows.map((r) => r.id))

      for (const step of MIGRATIONS) {
        if (appliedIds.has(step.id)) continue
        console.log(`[DuoPact Migration] Aplicando ${step.id} (${step.description})...`)
        await client.query(step.up(safeSchema))
        await client.query(
          `INSERT INTO "${safeSchema}"._migrations (id, description, applied_at) VALUES ($1, $2, $3)`,
          [step.id, step.description, new Date().toISOString()],
        )
      }

      // 2. Seed de categorias padrão se a tabela estiver vazia
      const countRes = await client.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM "${safeSchema}".categories WHERE user_id IS NULL`,
      )
      if (!countRes.rows[0] || countRes.rows[0].cnt === 0) {
        const now = new Date().toISOString()
        for (const [name, type] of DEFAULT_CATEGORIES) {
          await client.query(
            `INSERT INTO "${safeSchema}".categories (id, name, type, user_id, created_at, updated_at) VALUES ($1, $2, $3, NULL, $4, $5)`,
            [randomUUID(), name, type, now, now],
          )
        }
        console.log(`[DuoPact Migration] 53 categorias padrão inseridas em "${safeSchema}".categories.`)
      }

      await client.query('COMMIT')
      console.log(`[DuoPact Migration] Schema "${safeSchema}" pronto e atualizado!`)
    } catch (err) {
      try {
        await client.query('ROLLBACK')
      } catch {
        // conexão já morreu: ignora para não mascarar o erro original
      }
      throw err
    } finally {
      client.release()
    }
  })().catch((err) => {
    // Qualquer falha (inclusive ao conectar) limpa o cache: a próxima chamada tenta de novo
    migrationPromise = null
    throw err
  })

  return migrationPromise
}
