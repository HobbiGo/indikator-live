CREATE TABLE IF NOT EXISTS hanz_users (
  id BIGSERIAL PRIMARY KEY,
  full_name VARCHAR(100) NOT NULL,
  email VARCHAR(254) NOT NULL UNIQUE,
  password_hash CHAR(128) NOT NULL,
  password_salt CHAR(32) NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'client' CHECK (role IN ('client','admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hanz_plans (
  id BIGSERIAL PRIMARY KEY,
  code VARCHAR(20) NOT NULL UNIQUE,
  name VARCHAR(60) NOT NULL,
  price_idr INTEGER NOT NULL DEFAULT 0 CHECK (price_idr >= 0),
  billing_interval VARCHAR(20) NOT NULL DEFAULT 'monthly' CHECK (billing_interval = 'monthly'),
  features JSONB NOT NULL DEFAULT '[]'::jsonb,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hanz_subscriptions (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES hanz_users(id) ON DELETE CASCADE,
  plan_id BIGINT NOT NULL REFERENCES hanz_plans(id),
  status VARCHAR(20) NOT NULL CHECK (status IN ('pending','active','expired','cancelled')),
  started_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  activated_by BIGINT REFERENCES hanz_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hanz_subscriptions_user_created_idx ON hanz_subscriptions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS hanz_subscriptions_status_end_idx ON hanz_subscriptions(status, ends_at);

CREATE TABLE IF NOT EXISTS hanz_payments (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES hanz_users(id) ON DELETE CASCADE,
  subscription_id BIGINT REFERENCES hanz_subscriptions(id),
  provider VARCHAR(40),
  provider_reference VARCHAR(160) UNIQUE,
  amount_idr INTEGER NOT NULL CHECK (amount_idr >= 0),
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','failed','refunded')),
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hanz_admin_audit_logs (
  id BIGSERIAL PRIMARY KEY,
  admin_id BIGINT NOT NULL REFERENCES hanz_users(id),
  action VARCHAR(80) NOT NULL,
  target_user_id BIGINT REFERENCES hanz_users(id),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO hanz_plans(code,name,price_idr,billing_interval,features,sort_order)
VALUES
('FREE','Free',0,'monthly','["Akses dashboard akun","Status data provider"]'::jsonb,1),
('PRO','Pro',149000,'monthly','["Terminal multi-market","Indikator teknikal","Multi-timeframe","Watchlist"]'::jsonb,2),
('ELITE','Elite',299000,'monthly','["Semua fitur Pro","Pemantauan beberapa aset","Alert lanjutan","Laporan analisis"]'::jsonb,3)
ON CONFLICT (code) DO NOTHING;
