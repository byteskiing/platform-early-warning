-- Audit fixes 2026-12-16 (table rows 13, 18, 23-25):
--  * row 13 plant carbon conversion: PLANT_GSF_CCVTR item + (template 1, 285) binding -> 1050
--  * rows 23-25 equipment card: gasifier pressure / quench chamber level / burner cooling
--    water flow items + (template 1, 286) bindings -> 723 / 664 / 807 (legacy DCS tags had
--    no opc_server_id; put them on server 5 like their TT701103/OX_COAL/FT701115 peers)
--  * row 18 slurry concentration level move: SLURRY_CONC rebinding moves from the
--    slurry-tank asset (EW0802-V-01) and the dormant 285 row to the gasifier asset (286);
--    the scene declaration moves in coal-to-olefins.scenes.json (gasifier required,
--    slurry-tank emptied) so the duplicate-measurement gate stays satisfied.
-- Idempotent. Business data: review before running.

USE EquipmentDb;
GO

UPDATE opc_tag SET opc_server_id = 5, updated_at = SYSUTCDATETIME()
WHERE id IN (723, 664, 807) AND opc_server_id IS NULL;

UPDATE opc_tag SET engineering_units = N'MPa', updated_at = SYSUTCDATETIME()
WHERE id = 723 AND (engineering_units IS NULL OR engineering_units = N'');
UPDATE opc_tag SET engineering_units = N'%', updated_at = SYSUTCDATETIME()
WHERE id = 664 AND (engineering_units IS NULL OR engineering_units = N'');
UPDATE opc_tag SET engineering_units = N'm³/h', updated_at = SYSUTCDATETIME()
WHERE id = 807 AND (engineering_units IS NULL OR engineering_units = N'');
UPDATE opc_tag SET engineering_units = N'%', updated_at = SYSUTCDATETIME()
WHERE id = 1050 AND (engineering_units IS NULL OR engineering_units = N'');

UPDATE parameter_template_item SET engineering_unit = N'm³/h', updated_at = SYSUTCDATETIME()
WHERE parameter_template_id = 1 AND parameter_key = N'BURNER_COOLING_FLOW' AND engineering_unit <> N'm³/h';

DECLARE @new TABLE (parameter_key nvarchar(100), name_zh nvarchar(100), unit nvarchar(50), ord int);
INSERT INTO @new (parameter_key, name_zh, unit, ord) VALUES
    (N'PLANT_GSF_CCVTR',    N'全厂碳转化率', N'MPa',  0),  -- unit fixed below
    (N'GASIFIER_PRESSURE',  N'气化炉压力',   N'MPa', 41),
    (N'QUENCH_CHAMBER_LEVEL', N'激冷室液位', N'%',    42);
UPDATE @new SET unit = N'%' WHERE parameter_key = N'PLANT_GSF_CCVTR';

INSERT INTO parameter_template_item
    (parameter_template_id, parameter_key, name_zh, expected_data_type, engineering_unit, role,
     default_aggregation, is_required, sort_order, created_at, updated_at)
SELECT 1, n.parameter_key, n.name_zh, N'Float', n.unit, N'ProcessValue', N'Current', 0,
       n.ord, SYSUTCDATETIME(), SYSUTCDATETIME()
FROM @new n
WHERE NOT EXISTS (
    SELECT 1 FROM parameter_template_item i
    WHERE i.parameter_template_id = 1 AND i.parameter_key = n.parameter_key);

-- bindings: plant carbon conversion on 285; gasifier card points + slurry on 286.
DECLARE @b285 int = (SELECT id FROM parameter_binding WHERE parameter_template_id = 1 AND asset_node_id = 285);
DECLARE @b286 int = (SELECT id FROM parameter_binding WHERE parameter_template_id = 1 AND asset_node_id = 286);
DECLARE @v01  int = (SELECT id FROM asset_node WHERE code = N'EW0802-V-01');

INSERT INTO parameter_binding_item (parameter_binding_id, parameter_template_item_id, opc_tag_id, sort_order, created_at, updated_at)
SELECT @b285, i.id, 1050, 400, SYSUTCDATETIME(), SYSUTCDATETIME()
FROM parameter_template_item i
WHERE i.parameter_template_id = 1 AND i.parameter_key = N'PLANT_GSF_CCVTR'
  AND NOT EXISTS (SELECT 1 FROM parameter_binding_item bi WHERE bi.parameter_binding_id = @b285 AND bi.parameter_template_item_id = i.id);

DECLARE @gas TABLE (parameter_key nvarchar(100), tag_id int, ord int);
INSERT INTO @gas (parameter_key, tag_id, ord) VALUES
    (N'GASIFIER_PRESSURE',     723,  410),
    (N'QUENCH_CHAMBER_LEVEL',  664,  420),
    (N'BURNER_COOLING_FLOW',   807,  430),
    (N'SLURRY_CONC',           1048, 440);

INSERT INTO parameter_binding_item (parameter_binding_id, parameter_template_item_id, opc_tag_id, sort_order, created_at, updated_at)
SELECT @b286, i.id, g.tag_id, g.ord, SYSUTCDATETIME(), SYSUTCDATETIME()
FROM @gas g
JOIN parameter_template_item i ON i.parameter_template_id = 1 AND i.parameter_key = g.parameter_key
WHERE NOT EXISTS (
    SELECT 1 FROM parameter_binding_item bi
    WHERE bi.parameter_binding_id = @b286 AND bi.parameter_template_item_id = i.id);

-- retire the old slurry-concentration bindings (slurry-tank asset + dormant 285 row).
DELETE bi
FROM parameter_binding_item bi
JOIN parameter_binding b ON b.id = bi.parameter_binding_id
JOIN parameter_template_item i ON i.id = bi.parameter_template_item_id
WHERE b.parameter_template_id = 1
  AND i.parameter_key = N'SLURRY_CONC'
  AND (b.asset_node_id = @v01 OR b.asset_node_id = 285);

UPDATE [dbo].[projection_version] WITH (UPDLOCK, HOLDLOCK)
SET [version] = [version] + 1, [updated_at] = SYSUTCDATETIME()
WHERE [id] = 1;
GO

SELECT b.asset_node_id, i.parameter_key, t.id AS tag, t.address, t.opc_server_id, t.engineering_units
FROM parameter_binding_item bi
JOIN parameter_binding b ON b.id = bi.parameter_binding_id
JOIN parameter_template_item i ON i.id = bi.parameter_template_item_id
JOIN opc_tag t ON t.id = bi.opc_tag_id
WHERE b.parameter_template_id = 1
  AND i.parameter_key IN (N'PLANT_GSF_CCVTR', N'GASIFIER_PRESSURE', N'QUENCH_CHAMBER_LEVEL',
                          N'BURNER_COOLING_FLOW', N'SLURRY_CONC')
ORDER BY b.asset_node_id, i.parameter_key;
GO