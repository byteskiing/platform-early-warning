-- Correction to add-audit-fix-bindings.sql: the gasifier instance S0019 selects
-- parameter template 2 (not 1), so the gasifier-side bindings and template items
-- added by the audit fix must ride (template 2, asset 286). This script completes
-- what the previous run could not (its (1,286) lookup was NULL): template-2 items
-- for the moved slurry concentration and the three equipment-card points, the
-- (2,286) bindings, retirement of the old slurry-concentration bindings, projection
-- bump. Idempotent. Business data: review before running.

USE EquipmentDb;
GO

DECLARE @t2 TABLE (parameter_key nvarchar(100), name_zh nvarchar(100), unit nvarchar(50), tag_id int, ord int);
INSERT INTO @t2 (parameter_key, name_zh, unit, tag_id, ord) VALUES
    (N'SLURRY_CONC',           N'煤浆浓度',       N'%',    1048, 44),
    (N'GASIFIER_PRESSURE',     N'气化炉压力',     N'MPa',  723,  45),
    (N'QUENCH_CHAMBER_LEVEL',  N'激冷室液位',     N'%',    664,  46),
    (N'BURNER_COOLING_FLOW',   N'烧嘴冷却水流量', N'm³/h', 807,  47);

INSERT INTO parameter_template_item
    (parameter_template_id, parameter_key, name_zh, expected_data_type, engineering_unit, role,
     default_aggregation, is_required, sort_order, created_at, updated_at)
SELECT 2, t.parameter_key, t.name_zh, N'Float', t.unit, N'ProcessValue', N'Current', 0,
       t.ord, SYSUTCDATETIME(), SYSUTCDATETIME()
FROM @t2 t
WHERE NOT EXISTS (
    SELECT 1 FROM parameter_template_item i
    WHERE i.parameter_template_id = 2 AND i.parameter_key = t.parameter_key);

DECLARE @b286 int = (SELECT id FROM parameter_binding WHERE parameter_template_id = 2 AND asset_node_id = 286);
DECLARE @v01  int = (SELECT id FROM asset_node WHERE code = N'EW0802-V-01');
IF @b286 IS NULL THROW 51000, 'template-2 binding row for asset 286 missing', 1;

INSERT INTO parameter_binding_item (parameter_binding_id, parameter_template_item_id, opc_tag_id, sort_order, created_at, updated_at)
SELECT @b286, i.id, t.tag_id, t.ord * 10, SYSUTCDATETIME(), SYSUTCDATETIME()
FROM @t2 t
JOIN parameter_template_item i ON i.parameter_template_id = 2 AND i.parameter_key = t.parameter_key
WHERE NOT EXISTS (
    SELECT 1 FROM parameter_binding_item bi
    WHERE bi.parameter_binding_id = @b286 AND bi.parameter_template_item_id = i.id);

DELETE bi
FROM parameter_binding_item bi
JOIN parameter_binding b ON b.id = bi.parameter_binding_id
JOIN parameter_template_item i ON i.id = bi.parameter_template_item_id
WHERE i.parameter_key = N'SLURRY_CONC'
  AND ((b.parameter_template_id = 1 AND b.asset_node_id = 285)
    OR (b.parameter_template_id = 1 AND @v01 IS NOT NULL AND b.asset_node_id = @v01));

UPDATE [dbo].[projection_version] WITH (UPDLOCK, HOLDLOCK)
SET [version] = [version] + 1, [updated_at] = SYSUTCDATETIME()
WHERE [id] = 1;
GO

SELECT b.parameter_template_id AS tpl, b.asset_node_id, i.parameter_key, t.id AS tag, t.engineering_units
FROM parameter_binding_item bi
JOIN parameter_binding b ON b.id = bi.parameter_binding_id
JOIN parameter_template_item i ON i.id = bi.parameter_template_item_id
JOIN opc_tag t ON t.id = bi.opc_tag_id
WHERE i.parameter_key IN (N'SLURRY_CONC', N'GASIFIER_PRESSURE', N'QUENCH_CHAMBER_LEVEL', N'BURNER_COOLING_FLOW')
ORDER BY b.asset_node_id, i.parameter_key;
GO