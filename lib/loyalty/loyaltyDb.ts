import { pool } from "@/lib/db/db"

export type LoyaltySettings = {
  base_referral_bonus_ngn: number
  volume_bonus_ref_count: number
  volume_bonus_tier1_min_cbm: number
  volume_bonus_tier1_max_cbm: number
  volume_bonus_tier1_amount_ngn: number
  volume_bonus_tier2_min_cbm: number
  volume_bonus_tier2_max_cbm: number
  volume_bonus_tier2_amount_ngn: number
  silver_min_kg: number
  silver_min_cbm: number
  gold_min_kg: number
  gold_min_cbm: number
  vip_min_kg: number
  vip_min_cbm: number
  milestone_1_label: string
  milestone_3_label: string
  milestone_5_label: string
  milestone_10_label: string
  milestone_20_label: string
}

export const DEFAULT_LOYALTY_SETTINGS: LoyaltySettings = {
  base_referral_bonus_ngn: 5000,
  volume_bonus_ref_count: 20,
  volume_bonus_tier1_min_cbm: 1,
  volume_bonus_tier1_max_cbm: 2,
  volume_bonus_tier1_amount_ngn: 100000,
  volume_bonus_tier2_min_cbm: 5,
  volume_bonus_tier2_max_cbm: 10,
  volume_bonus_tier2_amount_ngn: 200000,
  silver_min_kg: 25,
  silver_min_cbm: 0.5,
  gold_min_kg: 75,
  gold_min_cbm: 1.5,
  vip_min_kg: 150,
  vip_min_cbm: 3.0,
  milestone_1_label: "₦5,000 bonus per verified referral",
  milestone_3_label: "Priority handling + ₦15,000 earned",
  milestone_5_label: "₦25,000 earned + local dispatch credit",
  milestone_10_label: "Business Spotlight Wall + ₦50,000 earned",
  milestone_20_label: "Volume Bonus: ₦100,000 (1–2 CBM) or ₦200,000 (5–10 CBM)",
}

let ensurePromise: Promise<void> | null = null

export async function ensureLoyaltyTables(): Promise<void> {
  if (!ensurePromise) {
    ensurePromise = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS loyalty_settings (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          base_referral_bonus_ngn NUMERIC(14,2) NOT NULL DEFAULT 5000,
          volume_bonus_ref_count INTEGER NOT NULL DEFAULT 20,
          volume_bonus_tier1_min_cbm NUMERIC(10,2) NOT NULL DEFAULT 1,
          volume_bonus_tier1_max_cbm NUMERIC(10,2) NOT NULL DEFAULT 2,
          volume_bonus_tier1_amount_ngn NUMERIC(14,2) NOT NULL DEFAULT 100000,
          volume_bonus_tier2_min_cbm NUMERIC(10,2) NOT NULL DEFAULT 5,
          volume_bonus_tier2_max_cbm NUMERIC(10,2) NOT NULL DEFAULT 10,
          volume_bonus_tier2_amount_ngn NUMERIC(14,2) NOT NULL DEFAULT 200000,
          silver_min_kg NUMERIC(10,2) NOT NULL DEFAULT 25,
          silver_min_cbm NUMERIC(10,2) NOT NULL DEFAULT 0.5,
          gold_min_kg NUMERIC(10,2) NOT NULL DEFAULT 75,
          gold_min_cbm NUMERIC(10,2) NOT NULL DEFAULT 1.5,
          vip_min_kg NUMERIC(10,2) NOT NULL DEFAULT 150,
          vip_min_cbm NUMERIC(10,2) NOT NULL DEFAULT 3.0,
          milestone_1_label TEXT NOT NULL DEFAULT '₦5,000 bonus per verified referral',
          milestone_3_label TEXT NOT NULL DEFAULT 'Priority handling + ₦15,000 earned',
          milestone_5_label TEXT NOT NULL DEFAULT '₦25,000 earned + local dispatch credit',
          milestone_10_label TEXT NOT NULL DEFAULT 'Business Spotlight Wall + ₦50,000 earned',
          milestone_20_label TEXT NOT NULL DEFAULT 'Volume Bonus: ₦100,000 (1–2 CBM) or ₦200,000 (5–10 CBM)',
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        INSERT INTO loyalty_settings (id) VALUES (1)
        ON CONFLICT (id) DO NOTHING;

        CREATE TABLE IF NOT EXISTS customer_referrals (
          id BIGSERIAL PRIMARY KEY,
          referrer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          referred_user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
          referral_code TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CHECK (referrer_user_id <> referred_user_id)
        );

        CREATE INDEX IF NOT EXISTS idx_customer_referrals_referrer
          ON customer_referrals (referrer_user_id);

        CREATE TABLE IF NOT EXISTS loyalty_reward_payouts (
          id BIGSERIAL PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          period_key TEXT NOT NULL,
          reward_type TEXT NOT NULL,
          amount_ngn NUMERIC(14,2) NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('pending', 'paid', 'claimed')),
          admin_note TEXT,
          marked_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
          marked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (user_id, period_key, reward_type)
        );

        CREATE TABLE IF NOT EXISTS loyalty_spotlights (
          id BIGSERIAL PRIMARY KEY,
          user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
          business_name TEXT NOT NULL,
          tagline TEXT,
          featured BOOLEAN NOT NULL DEFAULT false,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `)
    })().catch((err) => {
      ensurePromise = null
      throw err
    })
  }
  return ensurePromise
}

export async function getLoyaltySettings(): Promise<LoyaltySettings> {
  await ensureLoyaltyTables()
  const res = await pool.query(`SELECT * FROM loyalty_settings WHERE id = 1 LIMIT 1`)
  const row = res.rows[0]
  if (!row) return { ...DEFAULT_LOYALTY_SETTINGS }
  return {
    base_referral_bonus_ngn: Number(row.base_referral_bonus_ngn ?? 5000),
    volume_bonus_ref_count: Number(row.volume_bonus_ref_count ?? 20),
    volume_bonus_tier1_min_cbm: Number(row.volume_bonus_tier1_min_cbm ?? 1),
    volume_bonus_tier1_max_cbm: Number(row.volume_bonus_tier1_max_cbm ?? 2),
    volume_bonus_tier1_amount_ngn: Number(row.volume_bonus_tier1_amount_ngn ?? 100000),
    volume_bonus_tier2_min_cbm: Number(row.volume_bonus_tier2_min_cbm ?? 5),
    volume_bonus_tier2_max_cbm: Number(row.volume_bonus_tier2_max_cbm ?? 10),
    volume_bonus_tier2_amount_ngn: Number(row.volume_bonus_tier2_amount_ngn ?? 200000),
    silver_min_kg: Number(row.silver_min_kg ?? 25),
    silver_min_cbm: Number(row.silver_min_cbm ?? 0.5),
    gold_min_kg: Number(row.gold_min_kg ?? 75),
    gold_min_cbm: Number(row.gold_min_cbm ?? 1.5),
    vip_min_kg: Number(row.vip_min_kg ?? 150),
    vip_min_cbm: Number(row.vip_min_cbm ?? 3.0),
    milestone_1_label: String(row.milestone_1_label || DEFAULT_LOYALTY_SETTINGS.milestone_1_label),
    milestone_3_label: String(row.milestone_3_label || DEFAULT_LOYALTY_SETTINGS.milestone_3_label),
    milestone_5_label: String(row.milestone_5_label || DEFAULT_LOYALTY_SETTINGS.milestone_5_label),
    milestone_10_label: String(row.milestone_10_label || DEFAULT_LOYALTY_SETTINGS.milestone_10_label),
    milestone_20_label: String(row.milestone_20_label || DEFAULT_LOYALTY_SETTINGS.milestone_20_label),
  }
}
