-- Convierte lampPoints de un arreglo de puntos a un arreglo de puntos por lampara.
-- Los puntos ya marcados se copian a cada lampara de la observacion, de modo que lo ya calibrado no
-- cambia de resultado.
UPDATE `calibration`
SET `lampPoints` = CASE
  WHEN json_valid(`lampPoints`) = 0 THEN '[]'
  WHEN json_array_length(`lampPoints`) = 0 THEN '[]'
  WHEN json_type(`lampPoints`, '$[0]') = 'array' THEN `lampPoints`
  -- Sin espectros de lampara no hay a cual copiar: se conservan como una sola lista
  WHEN NOT EXISTS (
    SELECT 1 FROM `spectrum`
    WHERE `spectrum`.`observation_id` = `calibration`.`observation_id`
      AND `spectrum`.`type` = 'lamp'
  ) THEN '[' || `lampPoints` || ']'
  WHEN json_type(`lampPoints`, '$[0]') = 'object' THEN (
    SELECT json_group_array(json(`points`))
    FROM (
      SELECT `calibration`.`lampPoints` AS `points`
      FROM `spectrum`
      WHERE `spectrum`.`observation_id` = `calibration`.`observation_id`
        AND `spectrum`.`type` = 'lamp'
    )
  )
  ELSE '[]'
END;
