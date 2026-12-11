-- Align the gasification unit overview (screen 018a566b) with the mapped OPC point workbook.
-- Scope: demo machine only. Idempotent; each step is guarded and reports the rows it touched.
-- Rollback: binding rows record their previous values in the comments below; reverse the
--   UPDATE/DELETE statements if needed. The EarlyWarningDb version bump is additive (version 2).

:setvar EWDB "EarlyWarningDb"
:setvar EQDB "EquipmentDb"

/* ============================================================
   1. EquipmentDb — parameter template 1 gains the overview keys
      Excel 2026-12-11: 氧煤比 411.8 Nm³/m³, 碳转化率 98.3 %,
      煤浆浓度 59.2 %, 有效气产量 159800 Nm³/h, 氧煤比预测 412.1.
   ============================================================ */
USE $(EQDB);

INSERT INTO parameter_template_item
    (parameter_template_id, parameter_key, name_zh, expected_data_type, engineering_unit, role, default_aggregation, is_required, sort_order)
SELECT 1, k.parameter_key, k.name_zh, 'Double', k.unit, 'ProcessValue', 'Current', 0, 100 + k.ord
FROM (VALUES
    (N'OXYGEN_COAL_RATIO',           N'氧煤比',     N'Nm³/m³', 10),
    (N'OXYGEN_COAL_RATIO_FORECAST',  N'氧煤比预测', N'Nm³/m³', 11),
    (N'CARBON_CONVERSION',           N'碳转化率',   N'%',      12),
    (N'SLURRY_CONC',                 N'煤浆浓度',   N'%',      13),
    (N'SYNGAS_OUTPUT',               N'有效气产量', N'Nm³/h',  14)
) AS k(parameter_key, name_zh, unit, ord)
WHERE NOT EXISTS (
    SELECT 1 FROM parameter_template_item
    WHERE parameter_template_id = 1 AND parameter_key = k.parameter_key);

/* ============================================================
   2. EquipmentDb — the mapped tags hang under asset 285
      (0802气化装置). Scene R1201 previously bound asset 286,
      whose subtree holds none of them; move the template-1
      binding for that scene to 285.
      Previous asset_node_id = 286.
   ============================================================ */
UPDATE parameter_binding SET asset_node_id = 285, updated_at = SYSUTCDATETIME()
WHERE id = 1 AND parameter_template_id = 1 AND asset_node_id = 286;

-- The resolved (template, asset) pair must exist for scenes bound to 285.
INSERT INTO parameter_binding (parameter_template_id, asset_node_id, sort_order, created_at, updated_at)
SELECT 1, 285, 0, SYSUTCDATETIME(), SYSUTCDATETIME()
WHERE NOT EXISTS (SELECT 1 FROM parameter_binding WHERE parameter_template_id = 1 AND asset_node_id = 285);

/* ============================================================
   3. EquipmentDb — bind the mapped points that exist in the tag
      table. Tags (from the workbook OPC标签 column):
        氧煤比      OX_COAL_R1     -> tag 876
        气化炉温度  TT701103_AI1   -> tag 728 (was demo tag 1019)
        有效气产量  FT701115_AI1   -> tag 614
      碳转化率 / 煤浆浓度 / 氧煤比预测 stay unbound (workbook says 待增加).
   ============================================================ */
DECLARE @moved TABLE (item_key nvarchar(100), tag_name nvarchar(100), tag_id int);
INSERT INTO @moved (item_key, tag_name, tag_id)
SELECT i.parameter_key, k.tag_name, t.id
FROM (VALUES
    (N'OXYGEN_COAL_RATIO', N'OX_COAL_R1'),
    (N'GASIFIER_TEMP',     N'TT701103_AI1'),
    (N'SYNGAS_OUTPUT',     N'FT701115_AI1')
) AS k(parameter_key, tag_name)
JOIN parameter_template_item i ON i.parameter_template_id = 1 AND i.parameter_key = k.parameter_key
JOIN opc_tag t ON t.name = k.tag_name AND t.asset_node_id = 285;

DECLARE @binding_id int = (SELECT id FROM parameter_binding WHERE parameter_template_id = 1 AND asset_node_id = 285);

-- Drop stale items for the keys we are rebinding (previous tags: GASIFIER_TEMP=1019).
DELETE bi FROM parameter_binding_item bi
JOIN parameter_template_item i ON i.id = bi.parameter_template_item_id
JOIN @moved m ON m.item_key = i.parameter_key
WHERE i.parameter_template_id = 1 AND bi.parameter_binding_id = @binding_id;

INSERT INTO parameter_binding_item (parameter_binding_id, parameter_template_item_id, opc_tag_id, sort_order, created_at, updated_at)
SELECT @binding_id, i.id, m.tag_id, 10 + ROW_NUMBER() OVER (ORDER BY m.item_key), SYSUTCDATETIME(), SYSUTCDATETIME()
FROM @moved m
JOIN parameter_template_item i ON i.parameter_template_id = 1 AND i.parameter_key = m.item_key;

SELECT 'equipment' AS step, m.item_key, m.tag_name, m.tag_id FROM @moved m;

/* ============================================================
   4. EarlyWarningDb — scene bindings follow the same asset.
      R1201 moves 286 -> 285; T1301 and V-01 bind 285 so the
      syngas/slurry cards resolve against the same subtree.
      Then publish as version 2 (mirrors ApplyAsync).
      Previous ActiveVersion = 1.
   ============================================================ */
USE $(EWDB);

DECLARE @screen uniqueidentifier = '018a566b-413c-446f-b6cc-ec7433cff1e2';
DECLARE @scenes nvarchar(max) =
    N'{"scenes":[' +
    N'{"sceneKey":"R1201","assetId":285,"parameterTemplateId":1},' +
    N'{"sceneKey":"T1301","assetId":285,"parameterTemplateId":1},' +
    N'{"sceneKey":"V-01","assetId":285,"parameterTemplateId":1}],' +
    N'"hazards":[]}';

UPDATE Screens SET DraftJson = @scenes, UpdatedAt = SYSUTCDATETIME()
WHERE Id = @screen;

IF EXISTS (SELECT 1 FROM Screens WHERE Id = @screen AND ActiveVersion = 1)
    AND NOT EXISTS (SELECT 1 FROM BindingRevisions WHERE ScreenId = @screen AND Version = 2)
BEGIN
    INSERT INTO BindingRevisions (ScreenId, Version, DraftId, BindingsJson, AppliedBy, AppliedAt)
    SELECT Id, 2, DraftId, DraftJson, 1, SYSUTCDATETIME() FROM Screens WHERE Id = @screen;

    UPDATE Screens SET ActiveVersion = 2 WHERE Id = @screen;
END

SELECT 'early-warning' AS step, Id, ActiveVersion FROM Screens WHERE Id = @screen;
SELECT 'revision' AS step, Version, LEFT(BindingsJson, 120) FROM BindingRevisions WHERE ScreenId = @screen ORDER BY Version;
