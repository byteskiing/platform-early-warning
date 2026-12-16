-- Connect the two plant-level parameters added with the oxygen-consumption / slurry-
-- throughput change: PLANT_GSF_OXG_T (tag 1052, 氧气消耗量) and PLANT_GSF_SLY_T
-- (tag 1053, 煤浆处理量), and align PLANT_GSF_STATE (tag 1058) to the non-empty unit
-- the scene contract requires (状态码). All tags ride (template 1, asset 285).
-- Idempotent. Business data: review before running.

USE EquipmentDb;
GO

UPDATE opc_tag SET engineering_units = N'状态码', updated_at = SYSUTCDATETIME()
WHERE id = 1058 AND (engineering_units IS NULL OR engineering_units = N'');
UPDATE opc_tag SET engineering_units = N'Nm³/h', updated_at = SYSUTCDATETIME()
WHERE id = 1052 AND (engineering_units IS NULL OR engineering_units = N'');
UPDATE opc_tag SET engineering_units = N'm³/h', updated_at = SYSUTCDATETIME()
WHERE id = 1053 AND (engineering_units IS NULL OR engineering_units = N'');

UPDATE parameter_template_item SET engineering_unit = N'状态码', updated_at = SYSUTCDATETIME()
WHERE parameter_template_id = 1 AND parameter_key = N'PLANT_GSF_STATE' AND engineering_unit <> N'状态码';

DECLARE @new TABLE (parameter_key nvarchar(100), name_zh nvarchar(100), unit nvarchar(50), tag_id int, ord int);
INSERT INTO @new VALUES
    (N'PLANT_GSF_OXG_T', N'氧气消耗量', N'Nm³/h', 1052, 37),
    (N'PLANT_GSF_SLY_T', N'煤浆处理量', N'm³/h',  1053, 38);

INSERT INTO parameter_template_item
    (parameter_template_id, parameter_key, name_zh, expected_data_type, engineering_unit, role,
     default_aggregation, is_required, sort_order, created_at, updated_at)
SELECT 1, n.parameter_key, n.name_zh, t.data_type, n.unit, N'ProcessValue', N'Current', 0,
       n.ord, SYSUTCDATETIME(), SYSUTCDATETIME()
FROM @new n
JOIN opc_tag t ON t.id = n.tag_id
WHERE NOT EXISTS (
    SELECT 1 FROM parameter_template_item i
    WHERE i.parameter_template_id = 1 AND i.parameter_key = n.parameter_key);

DECLARE @b int = (SELECT id FROM parameter_binding WHERE parameter_template_id = 1 AND asset_node_id = 285);

INSERT INTO parameter_binding_item (parameter_binding_id, parameter_template_item_id, opc_tag_id, sort_order, created_at, updated_at)
SELECT @b, i.id, n.tag_id, n.ord * 10, SYSUTCDATETIME(), SYSUTCDATETIME()
FROM @new n
JOIN parameter_template_item i ON i.parameter_template_id = 1 AND i.parameter_key = n.parameter_key
WHERE NOT EXISTS (
    SELECT 1 FROM parameter_binding_item bi
    WHERE bi.parameter_binding_id = @b AND bi.parameter_template_item_id = i.id);

UPDATE [dbo].[projection_version] WITH (UPDLOCK, HOLDLOCK)
SET [version] = [version] + 1, [updated_at] = SYSUTCDATETIME()
WHERE [id] = 1;
GO

SELECT i.parameter_key, i.engineering_unit, i.expected_data_type, bi.opc_tag_id, t.engineering_units AS tag_units
FROM parameter_template_item i
LEFT JOIN parameter_binding_item bi ON bi.parameter_template_item_id = i.id
JOIN parameter_binding b ON b.id = bi.parameter_binding_id
JOIN opc_tag t ON t.id = bi.opc_tag_id
WHERE i.parameter_template_id = 1
  AND i.parameter_key IN (N'PLANT_GSF_STATE', N'PLANT_GSF_OXG_T', N'PLANT_GSF_SLY_T')
  AND b.asset_node_id = 285;
GO