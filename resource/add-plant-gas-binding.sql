-- Connect PLANT_GSF_GAS_T (PANEL/PLANT_GSF_GAS_T.CV, tag 1051, plant-level 有效气产量)
-- so the plant operations list shows the DCS plant value instead of the scrubber unit
-- measurement. Rides (template 1, asset 285) like its siblings. Idempotent.
-- Business data: review before running.

USE EquipmentDb;
GO

UPDATE opc_tag SET engineering_units = N'Nm³/h', updated_at = SYSUTCDATETIME()
WHERE id = 1051 AND (engineering_units IS NULL OR engineering_units = N'');

INSERT INTO parameter_template_item
    (parameter_template_id, parameter_key, name_zh, expected_data_type, engineering_unit, role,
     default_aggregation, is_required, sort_order, created_at, updated_at)
SELECT 1, N'PLANT_GSF_GAS_T', N'有效气产量', t.data_type, N'Nm³/h', N'ProcessValue', N'Current', 0,
       39, SYSUTCDATETIME(), SYSUTCDATETIME()
FROM opc_tag t
WHERE t.id = 1051
  AND NOT EXISTS (
      SELECT 1 FROM parameter_template_item i
      WHERE i.parameter_template_id = 1 AND i.parameter_key = N'PLANT_GSF_GAS_T');

DECLARE @b int = (SELECT id FROM parameter_binding WHERE parameter_template_id = 1 AND asset_node_id = 285);

INSERT INTO parameter_binding_item (parameter_binding_id, parameter_template_item_id, opc_tag_id, sort_order, created_at, updated_at)
SELECT @b, i.id, 1051, 390, SYSUTCDATETIME(), SYSUTCDATETIME()
FROM parameter_template_item i
WHERE i.parameter_template_id = 1 AND i.parameter_key = N'PLANT_GSF_GAS_T'
  AND NOT EXISTS (
      SELECT 1 FROM parameter_binding_item bi
      WHERE bi.parameter_binding_id = @b AND bi.parameter_template_item_id = i.id);

UPDATE [dbo].[projection_version] WITH (UPDLOCK, HOLDLOCK)
SET [version] = [version] + 1, [updated_at] = SYSUTCDATETIME()
WHERE [id] = 1;
GO

SELECT i.parameter_key, i.engineering_unit, bi.opc_tag_id, t.name, t.engineering_units
FROM parameter_template_item i
LEFT JOIN parameter_binding_item bi ON bi.parameter_template_item_id = i.id
JOIN parameter_binding b ON b.id = bi.parameter_binding_id
JOIN opc_tag t ON t.id = bi.opc_tag_id
WHERE i.parameter_template_id = 1 AND i.parameter_key = N'PLANT_GSF_GAS_T' AND b.asset_node_id = 285;
GO