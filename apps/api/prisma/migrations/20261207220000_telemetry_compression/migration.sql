-- Lot 10 : compression des mesures des colliers (TimescaleDB).
-- Les morceaux de plus de 30 jours sont compressés (≈ 10 fois moins de place) et restent lisibles
-- par les courbes et les rapports. Aucune suppression automatique : l'historique est conservé
-- (durée de conservation à décider avec la déclaration CDP, docs/07).
ALTER TABLE telemetry SET (
  timescaledb.compress,
  timescaledb.compress_segmentby = 'device_id',
  timescaledb.compress_orderby = 'ts DESC'
);
SELECT add_compression_policy('telemetry', compress_after => INTERVAL '30 days', if_not_exists => true);
