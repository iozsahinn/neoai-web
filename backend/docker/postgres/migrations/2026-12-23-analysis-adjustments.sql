-- Mevcut veritabanları için. Veri silmez, tekrar çalıştırılabilir.
-- Doktorun simülatörde değiştirdiği değerler. AI sonucu result_data içinde değişmeden kalır.
ALTER TABLE us_ai_analyses ADD COLUMN IF NOT EXISTS adjusted_probabilities JSONB;
ALTER TABLE us_ai_analyses ADD COLUMN IF NOT EXISTS adjusted_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE us_ai_analyses ADD COLUMN IF NOT EXISTS adjusted_at TIMESTAMP;
