-- Mevcut veritabanları için: muayeneyi PACS'taki kaydına bağlayan sütun. Veri silmez, tekrar çalıştırılabilir.
ALTER TABLE us_examinations ADD COLUMN IF NOT EXISTS study_instance_uid VARCHAR(64);
CREATE UNIQUE INDEX IF NOT EXISTS uk_us_examinations_study_instance_uid ON us_examinations (study_instance_uid);
-- Accession number tekil değildir ve DICOM tarihi boş olabilir
ALTER TABLE us_examinations DROP CONSTRAINT IF EXISTS us_examinations_external_examination_id_key;
ALTER TABLE us_examinations ALTER COLUMN examination_date DROP NOT NULL;
