-- Mevcut veritabanları için: muayeneyi PACS'taki kaydına bağlayan sütun. Veri silmez, tekrar çalıştırılabilir.
ALTER TABLE us_examinations ADD COLUMN IF NOT EXISTS study_instance_uid VARCHAR(64);
CREATE UNIQUE INDEX IF NOT EXISTS uk_us_examinations_study_instance_uid ON us_examinations (study_instance_uid);
