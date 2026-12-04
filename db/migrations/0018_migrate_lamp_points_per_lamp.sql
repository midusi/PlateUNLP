-- Convierte lampPoints de un arreglo de puntos a un arreglo de puntos por lampara.
-- Los puntos ya marcados quedan en la primera lampara.
UPDATE `calibration`
SET `lampPoints` = CASE
  WHEN json_valid(`lampPoints`) = 0 THEN '[]'
  WHEN json_array_length(`lampPoints`) = 0 THEN '[]'
  WHEN json_type(`lampPoints`, '$[0]') = 'array' THEN `lampPoints`
  WHEN json_type(`lampPoints`, '$[0]') = 'object' THEN '[' || `lampPoints` || ']'
  ELSE '[]'
END;
