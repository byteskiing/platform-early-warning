-- Connect PLANT_GSF_STATE (PANEL/PLANT_GSF_STATE.CV, tag 1058, gasification-plant state
-- code) as the gasification-plant parameter 气化装置状态, shown next to the mill-current
-- primary card. Tag already lives under 285 (owner of the (template 1, 285) binding).
-- Idempotent. Business data: review before running.
-- Companion code change: templates/coal-to-olefins.scenes.json + cards + LeftOperationsPanel.

USE EquipmentDb;
GO

UPDATE opc_tag
SET engineering_units = N'', updated_at = SYSUTCDATETIME()
WHERE id = 1058 AND engineering_units IS NULL;

INSERT INTO parameter_template_item
    (parameter_template_id, parameter_key, name_zh, expected_data_type, engineering_unit, role,
     default_aggregation, is_required, sort_order, created_at, updated_at)
SELECT 1, N'PLANT_GSF_STATE', N'气化装置状态', t.data_type, N'', N'ProcessValue', N'Current', 0,
       36, SYSUTCDATETIME(), SYSUTCDATETIME()
FROM opc_tag t
WHERE t.id = 1058
  AND NOT EXISTS (
      SELECT 1 FROM parameter_template_item i
      WHERE i.parameter_template_id = 1 AND i.parameter_key = N'PLANT_GSF_STATE');

DECLARE @b int = (SELECT id FROM parameter_binding WHERE parameter_template_id = 1 AND asset_node_id = 285);

INSERT INTO parameter_binding_item (parameter_binding_id, parameter_template_item_id, opc_tag_id, sort_order, created_at, updated_at)
SELECT @b, i.id, 1058, 360, SYSUTCDATETIME(), SYSUTCDATETIME()
FROM parameter_template_item i
WHERE i.parameter_template_id = 1 AND i.parameter_key = N'PLANT_GSF_STATE'
  AND NOT EXISTS (
      SELECT 1 FROM parameter_binding_item bi
      WHERE bi.parameter_binding_id = @b AND bi.parameter_template_item_id = i.id);

UPDATE [dbo].[projection_version] WITH (UPDLOCK, HOLDLOCK)
SET [version] = [version] + 1, [updated_at] = SYSUTCDATETIME()
WHERE [id] = 1;
GO

SELECT t.id, t.name, t.asset_node_id, t.engineering_units, t.data_type FROM opc_tag t WHERE t.id = 1058;
SELECT i.parameter_key, i.engineering_unit, bi.opc_tag_id
FROM parameter_template_item i
LEFT JOIN parameter_binding_item bi ON bi.parameter_template_item_id = i.id
JOIN parameter_binding b ON b.id = bi.parameter_binding_id
WHERE i.parameter_template_id = 1 AND i.parameter_key = N'PLANT_GSF_STATE' AND b.asset_node_id = 285;
GO