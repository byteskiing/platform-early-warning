-- Register the real DCS panel points (PANEL/*.CV, OPC server 5 / DVINST) under asset 285
-- and prepare the Equipment catalog rows the cockpit needs to bind them.
-- Scope per owner direction 2026-12-16: every tag rides asset 285 (server 5); cockpit scene
-- assets stay as they are; instances authorize these tags through collection asset 285.
-- Idempotent. Business data: review before running. Rollback block at the bottom.
--
-- After running, the remaining steps are UI-only (see header of each step):
--   S0012  scenes tab: edit -> parameter template = 1 (0802 OPC 通讯验证) ->
--          check optional params 装置负荷 / 装置健康指数 -> save draft.
--   S0019  scenes tab: edit -> check optional params 碳转化率 / 氧煤比预测 -> save draft.
--   points tab: bind the two new real tags on the S0012 rows and the two on the S0019 rows
--          (绑定 Tag -> 预览变更 -> 应用绑定), then 质检与发布 -> check -> publish.
--   Factory-level pair (PANEL/FACTORY_LOAD.CV / PANEL/FACTORY_HE_IDX.CV) is registered here
--   but has no scene carrier yet: the factory root instance cannot own asset 285 while
--   S0012 owns it (duplicate_scene_asset / factory_asset_mismatch gates). Deferred.

USE EquipmentDb;
GO

-- 1. The PANEL tags already exist under asset 285 (ids 1046-1059,
--    Subscription). They lacked opc_server_id and engineering units, so
--    point them at server 5 (DVINST) and fill units for the in-scope
--    keys; units match the template items and the scene declaration
--    (Nm³/m³ with the superscript three, not ASCII "Nm3/m3").
UPDATE opc_tag
SET opc_server_id = 5, updated_at = SYSUTCDATETIME()
WHERE address IN (
    N'PANEL/PLANT_GSF_LOAD.CV', N'PANEL/PLANT_GSF_HE_IDX.CV',
    N'PANEL/GSF01_COAL_CVTR.CV', N'PANEL/GSF01_OCR_PRDT.CV', N'PANEL/GSF01_SLY_CONC.CV',
    N'PANEL/FACTORY_LOAD.CV', N'PANEL/FACTORY_HE_IDX.CV',
    N'PANEL/PLANT_GSF_CCVTR.CV', N'PANEL/PLANT_GSF_GAS_T.CV', N'PANEL/PLANT_GSF_OXG_T.CV',
    N'PANEL/PLANT_GSF_SLY_T.CV', N'PANEL/PLANT_GSF_STATE.CV', N'PANEL/WITNESS_TOTAL.CV')
  AND opc_server_id IS NULL;
GO

UPDATE opc_tag
SET engineering_units = CASE address
        WHEN N'PANEL/PLANT_GSF_LOAD.CV'   THEN N'%'
        WHEN N'PANEL/PLANT_GSF_HE_IDX.CV' THEN N'%'
        WHEN N'PANEL/GSF01_COAL_CVTR.CV'  THEN N'%'
        WHEN N'PANEL/GSF01_OCR_PRDT.CV'   THEN N'Nm³/m³'
        WHEN N'PANEL/GSF01_SLY_CONC.CV'   THEN N'%'
        WHEN N'PANEL/FACTORY_LOAD.CV'     THEN N'%'
        WHEN N'PANEL/FACTORY_HE_IDX.CV'   THEN N'%'
    END,
    updated_at = SYSUTCDATETIME()
WHERE address IN (
    N'PANEL/PLANT_GSF_LOAD.CV', N'PANEL/PLANT_GSF_HE_IDX.CV',
    N'PANEL/GSF01_COAL_CVTR.CV', N'PANEL/GSF01_OCR_PRDT.CV', N'PANEL/GSF01_SLY_CONC.CV',
    N'PANEL/FACTORY_LOAD.CV', N'PANEL/FACTORY_HE_IDX.CV')
  AND (engineering_units IS NULL OR engineering_units = N'');
GO

/* ------------------------------------------------------------------
   1b. Template 1 carries the plant/factory-level keys but every template
       targets 'equipment' while asset 285 is 'unit', so scene S0012 sees
       no selectable template. Open template 1 to all asset types.
------------------------------------------------------------------- */
UPDATE parameter_template
SET target_asset_node_type_code = NULL, updated_at = SYSUTCDATETIME()
WHERE id = 1 AND target_asset_node_type_code IS NOT NULL AND target_asset_node_type_code <> N'';
GO

/* ------------------------------------------------------------------
   2. Template items the cockpit types declare but template 1/2 lack.
      Template 1 (0802 OPC 通讯验证, asset 285): plant-level keys.
      Template 2 (asset 286 / S0019 gasifier): unit-level keys.
------------------------------------------------------------------- */
DECLARE @items TABLE (template_id int, parameter_key nvarchar(100), name_zh nvarchar(100), unit nvarchar(50), ord int);
INSERT INTO @items (template_id, parameter_key, name_zh, unit, ord) VALUES
    (1, N'PLANT_TOTAL_LOAD',           N'装置负荷',     N'%',      30),
    (1, N'PLANT_HEALTH_INDEX',         N'装置健康指数', N'%',      31),
    (2, N'CARBON_CONVERSION',          N'碳转化率',     N'%',      32),
    (2, N'OXYGEN_COAL_RATIO_FORECAST', N'氧煤比预测',   N'Nm³/m³', 33);

INSERT INTO parameter_template_item
    (parameter_template_id, parameter_key, name_zh, expected_data_type, engineering_unit, role,
     default_aggregation, is_required, sort_order, created_at, updated_at)
SELECT i.template_id, i.parameter_key, i.name_zh, N'Float', i.unit, N'ProcessValue', N'Current', 0,
       i.ord, SYSUTCDATETIME(), SYSUTCDATETIME()
FROM @items i
WHERE NOT EXISTS (
    SELECT 1 FROM parameter_template_item x
    WHERE x.parameter_template_id = i.template_id AND x.parameter_key = i.parameter_key);
GO

/* ------------------------------------------------------------------
   3. Repoint the template-1 demo (Computed) bindings to the real tags.
      Old ids kept for rollback: CARBON_CONVERSION 1037, SLURRY_CONC 1038,
      OXYGEN_COAL_RATIO_FORECAST 1036. Report shows old -> new.
------------------------------------------------------------------- */
DECLARE @b1 int = (SELECT id FROM parameter_binding WHERE parameter_template_id = 1 AND asset_node_id = 285);

SELECT i.parameter_key, bi.opc_tag_id AS old_tag_id, t2.id AS new_tag_id
FROM parameter_binding_item bi
JOIN parameter_template_item i ON i.id = bi.parameter_template_item_id
JOIN opc_tag t2 ON t2.address = CASE i.parameter_key
        WHEN N'CARBON_CONVERSION' THEN N'PANEL/GSF01_COAL_CVTR.CV'
        WHEN N'SLURRY_CONC' THEN N'PANEL/GSF01_SLY_CONC.CV'
        WHEN N'OXYGEN_COAL_RATIO_FORECAST' THEN N'PANEL/GSF01_OCR_PRDT.CV'
    END
WHERE bi.parameter_binding_id = @b1
  AND i.parameter_key IN (N'CARBON_CONVERSION', N'SLURRY_CONC', N'OXYGEN_COAL_RATIO_FORECAST');

UPDATE bi SET bi.opc_tag_id = t2.id, bi.updated_at = SYSUTCDATETIME()
FROM parameter_binding_item bi
JOIN parameter_template_item i ON i.id = bi.parameter_template_item_id
JOIN opc_tag t2 ON t2.address = CASE i.parameter_key
        WHEN N'CARBON_CONVERSION' THEN N'PANEL/GSF01_COAL_CVTR.CV'
        WHEN N'SLURRY_CONC' THEN N'PANEL/GSF01_SLY_CONC.CV'
        WHEN N'OXYGEN_COAL_RATIO_FORECAST' THEN N'PANEL/GSF01_OCR_PRDT.CV'
    END
WHERE bi.parameter_binding_id = @b1
  AND i.parameter_key IN (N'CARBON_CONVERSION', N'SLURRY_CONC', N'OXYGEN_COAL_RATIO_FORECAST');
GO

/* ------------------------------------------------------------------
   4. Bump the Equipment projection version so the OPC gateway rebuilds
      its snapshot without a restart (mirrors BumpProjectionVersionAsync).
------------------------------------------------------------------- */
UPDATE [dbo].[projection_version] WITH (UPDLOCK, HOLDLOCK)
SET [version] = [version] + 1, [updated_at] = SYSUTCDATETIME()
WHERE [id] = 1;
GO

/* ------------------------------------------------------------------
   5. Report: new tags and the template-1 binding state.
------------------------------------------------------------------- */
SELECT t.id, t.name, t.address, t.opc_server_id, t.collection_mode, t.engineering_units
FROM opc_tag t
WHERE t.address LIKE N'PANEL/%'
ORDER BY t.sort_order;

SELECT i.parameter_key, t.name AS tag_name, t.id AS tag_id
FROM parameter_template_item i
LEFT JOIN parameter_binding_item bi ON bi.parameter_template_item_id = i.id
LEFT JOIN parameter_binding b ON b.id = bi.parameter_binding_id AND b.asset_node_id = 285 AND b.parameter_template_id = 1
LEFT JOIN opc_tag t ON t.id = bi.opc_tag_id
WHERE i.parameter_template_id = 1
ORDER BY i.id;
GO

/* ------------------------------------------------------------------
   Rollback (run only if needed):
     UPDATE bi SET bi.opc_tag_id = 1037, bi.updated_at = SYSUTCDATETIME()
     FROM parameter_binding_item bi
     JOIN parameter_template_item i ON i.id = bi.parameter_template_item_id
     JOIN parameter_binding b ON b.id = bi.parameter_binding_id
     WHERE b.parameter_template_id = 1 AND b.asset_node_id = 285 AND i.parameter_key = N'CARBON_CONVERSION';
     -- same for SLURRY_CONC -> 1038 and OXYGEN_COAL_RATIO_FORECAST -> 1036
     -- DELETE the PANEL/* opc_tag rows and the four parameter_template_item rows
     -- added by sections 2 if the whole change must be undone.
------------------------------------------------------------------ */