-- Map the six DCS unit health tags (GSF_UNIT1-6_HEALTH_INDEX, PANEL/GSF_UNIT{1-6}_HE_IDX.CV,
-- created 2026-12-16 under asset 285) onto the EW cockpit unit health parameters
-- (UNIT_*_HEALTH_INDEX, plant-overview cards) of screen 018a566b.
--
-- Owner direction 2026-12-16: the tags ride asset 285 (server 5 / DVINST). Each unit scene
-- instance (S0013-S0018) gets its own unit-type carrier asset under 285 and authorizes the
-- 285 tags through collection asset 285, the same pattern S0019-S0032 already use. The scene
-- hierarchy nests the equipment scenes under their unit scenes, and outside_parent_asset
-- requires the unit asset to be an ancestor of those equipment assets, so the 14 equipment
-- assets are nested under the carriers (sections 3b-3d) and the active hierarchy rule gains
-- unit -> unit.
--
-- Name mapping (EW parameter -> DCS tag):
--   UNIT_COAL_HEALTH_INDEX   磨煤单元健康指数 -> 1062 GSF_UNIT1_HEALTH_INDEX (磨煤单元健康度)
--   UNIT_SLURRY_HEALTH_INDEX 制浆单元健康指数 -> 1063 GSF_UNIT2_HEALTH_INDEX (制浆单元健康度)
--   UNIT_GAS_HEALTH_INDEX    气化单元健康指数 -> 1064 GSF_UNIT3_HEALTH_INDEX (气化单元健康度)
--   UNIT_FLASH_HEALTH_INDEX  闪蒸单元健康指数 -> 1065 GSF_UNIT4_HEALTH_INDEX (闪蒸单元健康度)
--   UNIT_WATER_HEALTH_INDEX  灰水单元健康指数 -> 1066 GSF_UNIT5_HEALTH_INDEX (灰水单元健康度)
--   UNIT_SHIFT_HEALTH_INDEX  变换单元健康指数 -> 1067 GSF_UNIT6_HEALTH_INDEX (变换单元健康度)
--
-- Idempotent. Business data: review before running. Rollback block at the bottom.
--
-- After running, the EW scene plan steps bind S0013-S0018 to the carrier assets below
-- with template 1, collection asset 285, and the matching optional health parameter
-- (scene-plan PUT -> check -> apply), then the cockpit shows the live values.

USE EquipmentDb;
GO

-- 1. The six tags exist under asset 285 (Subscription) but lack OPC server and
--    engineering units; point them at server 5 and fill '%' (matches the template
--    items and the scene declaration, same as the other PANEL points).
UPDATE opc_tag
SET opc_server_id = 5, updated_at = SYSUTCDATETIME()
WHERE address IN (
    N'PANEL/GSF_UNIT1_HE_IDX.CV', N'PANEL/GSF_UNIT2_HE_IDX.CV', N'PANEL/GSF_UNIT3_HE_IDX.CV',
    N'PANEL/GSF_UNIT4_HE_IDX.CV', N'PANEL/GSF_UNIT5_HE_IDX.CV', N'PANEL/GSF_UNIT6_HE_IDX.CV')
  AND opc_server_id IS NULL;
GO

UPDATE opc_tag
SET engineering_units = N'%', updated_at = SYSUTCDATETIME()
WHERE address IN (
    N'PANEL/GSF_UNIT1_HE_IDX.CV', N'PANEL/GSF_UNIT2_HE_IDX.CV', N'PANEL/GSF_UNIT3_HE_IDX.CV',
    N'PANEL/GSF_UNIT4_HE_IDX.CV', N'PANEL/GSF_UNIT5_HE_IDX.CV', N'PANEL/GSF_UNIT6_HE_IDX.CV')
  AND (engineering_units IS NULL OR engineering_units = N'');
GO

-- 2. Template 1 (0802 气化炉 OPC 通讯验证, open to all asset types) carries the
--    unit health keys. Names follow the EW scene template declarations.
DECLARE @items TABLE (parameter_key nvarchar(100), name_zh nvarchar(100), unit nvarchar(50), ord int);
INSERT INTO @items (parameter_key, name_zh, unit, ord) VALUES
    (N'UNIT_COAL_HEALTH_INDEX',   N'磨煤单元健康指数', N'%', 41),
    (N'UNIT_SLURRY_HEALTH_INDEX', N'制浆单元健康指数', N'%', 42),
    (N'UNIT_GAS_HEALTH_INDEX',    N'气化单元健康指数', N'%', 43),
    (N'UNIT_FLASH_HEALTH_INDEX',  N'闪蒸单元健康指数', N'%', 44),
    (N'UNIT_WATER_HEALTH_INDEX',  N'灰水单元健康指数', N'%', 45),
    (N'UNIT_SHIFT_HEALTH_INDEX',  N'变换单元健康指数', N'%', 46);

INSERT INTO parameter_template_item
    (parameter_template_id, parameter_key, name_zh, expected_data_type, engineering_unit, role,
     default_aggregation, is_required, sort_order, created_at, updated_at)
SELECT 1, i.parameter_key, i.name_zh, N'Float', i.unit, N'ProcessValue', N'Current', 0,
       i.ord, SYSUTCDATETIME(), SYSUTCDATETIME()
FROM @items i
WHERE NOT EXISTS (
    SELECT 1 FROM parameter_template_item x
    WHERE x.parameter_template_id = 1 AND x.parameter_key = i.parameter_key);
GO

-- 3. Carrier assets, one per unit scene, under 285. The scene hierarchy nests the
--    equipment scenes under their unit scenes, and outside_parent_asset requires the
--    unit asset to be an ancestor of those equipment assets, so the carriers are
--    unit-type nodes (section 3b nests the equipment under them) and the active
--    hierarchy rule gains unit -> unit (285 already sits directly under the site).
DECLARE @units TABLE (code nvarchar(100), name_zh nvarchar(100), name_en nvarchar(100), ord int);
INSERT INTO @units (code, name_zh, name_en, ord) VALUES
    (N'EW0802-COAL-UNIT',   N'磨煤单元', N'Coal Grinding Unit',    61),
    (N'EW0802-SLURRY-UNIT', N'制浆单元', N'Slurry Preparation Unit', 62),
    (N'EW0802-GAS-UNIT',    N'气化单元', N'Gasification Unit',     63),
    (N'EW0802-FLASH-UNIT',  N'闪蒸单元', N'Flash Unit',            64),
    (N'EW0802-WATER-UNIT',  N'灰水单元', N'Grey Water Unit',       65),
    (N'EW0802-SHIFT-UNIT',  N'变换单元', N'Shift Conversion Unit', 66);

INSERT INTO asset_node
    (parent_id, asset_node_type_code, code, extra_code, name_en, name_zh, is_enabled,
     sort_order, created_at, updated_at, scope_code)
SELECT 285, N'unit', u.code, NULL, u.name_en, u.name_zh, 1, u.ord,
       SYSUTCDATETIME(), SYSUTCDATETIME(), N'enterprise'
FROM @units u
WHERE NOT EXISTS (SELECT 1 FROM asset_node a WHERE a.code = u.code);
GO

-- 3b. Repair for carriers first inserted as equipment (2026-12-16 first run).
UPDATE asset_node
SET asset_node_type_code = N'unit', updated_at = SYSUTCDATETIME()
WHERE code IN (N'EW0802-COAL-UNIT', N'EW0802-SLURRY-UNIT', N'EW0802-GAS-UNIT',
               N'EW0802-FLASH-UNIT', N'EW0802-WATER-UNIT', N'EW0802-SHIFT-UNIT')
  AND asset_node_type_code <> N'unit';
GO

-- 3c. Hierarchy rule: a unit may contain units (the 0802 gasification unit carries
--     the six process units). Active version only; the draft version is untouched.
IF NOT EXISTS (
    SELECT 1 FROM asset_hierarchy_type_rule
    WHERE asset_hierarchy_version_id = 1 AND parent_type_code = N'unit' AND child_type_code = N'unit')
INSERT INTO asset_hierarchy_type_rule (asset_hierarchy_version_id, parent_type_code, child_type_code)
VALUES (1, N'unit', N'unit');
GO

-- 3d. Nest the equipment assets under their unit carriers so the scene containment
--     chain (equipment scene -> unit scene -> plant) stays inside the asset tree.
DECLARE @nest TABLE (asset_id int, unit_code nvarchar(100));
INSERT INTO @nest (asset_id, unit_code) VALUES
    (286, N'EW0802-GAS-UNIT'),    -- 气化炉单元-01 GASIFIER-01
    (302, N'EW0802-GAS-UNIT'),    -- 合成气洗涤塔 T1301
    (303, N'EW0802-GAS-UNIT'),    -- 五级文丘里洗涤器 X1301
    (304, N'EW0802-GAS-UNIT'),    -- A 列锁斗 V1207A
    (305, N'EW0802-GAS-UNIT'),    -- B 列锁斗 V1207B
    (306, N'EW0802-GAS-UNIT'),    -- 氧气缓冲罐 V1210
    (307, N'EW0802-SLURRY-UNIT'), -- 煤浆搅拌储槽 V-01
    (308, N'EW0802-COAL-UNIT'),   -- 湿式棒磨机 M-01
    (309, N'EW0802-FLASH-UNIT'),  -- 高压闪蒸罐 V1303
    (310, N'EW0802-FLASH-UNIT'),  -- 低压闪蒸罐 V1305
    (311, N'EW0802-WATER-UNIT'),  -- 灰水澄清浓缩槽 V1403
    (312, N'EW0802-WATER-UNIT'),  -- 灰水除氧缓冲槽 V1309
    (313, N'EW0802-SHIFT-UNIT'),  -- 耐硫变换炉 R-02
    (314, N'EW0802-SHIFT-UNIT');  -- 二级变换炉 R-03

UPDATE a
SET a.parent_id = u.id, a.updated_at = SYSUTCDATETIME()
FROM asset_node a
JOIN @nest n ON n.asset_id = a.id
JOIN asset_node u ON u.code = n.unit_code
WHERE a.parent_id <> u.id OR a.parent_id IS NULL;
GO

-- 4. One parameter_binding (template 1) per carrier asset, with the single
--    health binding item on the matching DCS tag.
DECLARE @map TABLE (unit_code nvarchar(100), parameter_key nvarchar(100), tag_address nvarchar(200));
INSERT INTO @map (unit_code, parameter_key, tag_address) VALUES
    (N'EW0802-COAL-UNIT',   N'UNIT_COAL_HEALTH_INDEX',   N'PANEL/GSF_UNIT1_HE_IDX.CV'),
    (N'EW0802-SLURRY-UNIT', N'UNIT_SLURRY_HEALTH_INDEX', N'PANEL/GSF_UNIT2_HE_IDX.CV'),
    (N'EW0802-GAS-UNIT',    N'UNIT_GAS_HEALTH_INDEX',    N'PANEL/GSF_UNIT3_HE_IDX.CV'),
    (N'EW0802-FLASH-UNIT',  N'UNIT_FLASH_HEALTH_INDEX',  N'PANEL/GSF_UNIT4_HE_IDX.CV'),
    (N'EW0802-WATER-UNIT',  N'UNIT_WATER_HEALTH_INDEX',  N'PANEL/GSF_UNIT5_HE_IDX.CV'),
    (N'EW0802-SHIFT-UNIT',  N'UNIT_SHIFT_HEALTH_INDEX',  N'PANEL/GSF_UNIT6_HE_IDX.CV');

INSERT INTO parameter_binding (parameter_template_id, asset_node_id, sort_order, created_at, updated_at)
SELECT 1, a.id, 0, SYSUTCDATETIME(), SYSUTCDATETIME()
FROM @map m
JOIN asset_node a ON a.code = m.unit_code
WHERE NOT EXISTS (
    SELECT 1 FROM parameter_binding b
    WHERE b.parameter_template_id = 1 AND b.asset_node_id = a.id);
GO

DECLARE @map TABLE (unit_code nvarchar(100), parameter_key nvarchar(100), tag_address nvarchar(200));
INSERT INTO @map (unit_code, parameter_key, tag_address) VALUES
    (N'EW0802-COAL-UNIT',   N'UNIT_COAL_HEALTH_INDEX',   N'PANEL/GSF_UNIT1_HE_IDX.CV'),
    (N'EW0802-SLURRY-UNIT', N'UNIT_SLURRY_HEALTH_INDEX', N'PANEL/GSF_UNIT2_HE_IDX.CV'),
    (N'EW0802-GAS-UNIT',    N'UNIT_GAS_HEALTH_INDEX',    N'PANEL/GSF_UNIT3_HE_IDX.CV'),
    (N'EW0802-FLASH-UNIT',  N'UNIT_FLASH_HEALTH_INDEX',  N'PANEL/GSF_UNIT4_HE_IDX.CV'),
    (N'EW0802-WATER-UNIT',  N'UNIT_WATER_HEALTH_INDEX',  N'PANEL/GSF_UNIT5_HE_IDX.CV'),
    (N'EW0802-SHIFT-UNIT',  N'UNIT_SHIFT_HEALTH_INDEX',  N'PANEL/GSF_UNIT6_HE_IDX.CV');

INSERT INTO parameter_binding_item
    (parameter_binding_id, parameter_template_item_id, opc_tag_id, sort_order, created_at, updated_at)
SELECT b.id, ti.id, t.id, ti.sort_order, SYSUTCDATETIME(), SYSUTCDATETIME()
FROM @map m
JOIN asset_node a ON a.code = m.unit_code
JOIN parameter_binding b ON b.parameter_template_id = 1 AND b.asset_node_id = a.id
JOIN parameter_template_item ti ON ti.parameter_template_id = 1 AND ti.parameter_key = m.parameter_key
JOIN opc_tag t ON t.address = m.tag_address
WHERE NOT EXISTS (
    SELECT 1 FROM parameter_binding_item bi
    WHERE bi.parameter_binding_id = b.id AND bi.parameter_template_item_id = ti.id);
GO

-- 5. New tag server assignment, so bump the projection version and let the OPC
--    gateway rebuild its snapshot without a restart (mirrors BumpProjectionVersionAsync).
UPDATE [dbo].[projection_version] WITH (UPDLOCK, HOLDLOCK)
SET [version] = [version] + 1, [updated_at] = SYSUTCDATETIME()
WHERE [id] = 1;
GO

-- 6. Report: carrier assets, bindings and the resolved mapping.
SELECT a.id AS asset_id, a.code, a.name_zh, b.id AS binding_id,
       i.parameter_key, t.id AS tag_id, t.name AS tag_name, t.address,
       t.opc_server_id, t.engineering_units
FROM asset_node a
JOIN parameter_binding b ON b.parameter_template_id = 1 AND b.asset_node_id = a.id
JOIN parameter_binding_item bi ON bi.parameter_binding_id = b.id
JOIN parameter_template_item i ON i.id = bi.parameter_template_item_id
JOIN opc_tag t ON t.id = bi.opc_tag_id
WHERE a.code LIKE N'EW0802-%-UNIT'
ORDER BY a.id;
GO

/* ------------------------------------------------------------------
   Rollback (run only if needed):
     DELETE bi FROM parameter_binding_item bi
     JOIN parameter_binding b ON b.id = bi.parameter_binding_id
     JOIN asset_node a ON a.id = b.asset_node_id
     WHERE b.parameter_template_id = 1 AND a.code LIKE N'EW0802-%-UNIT';
     DELETE FROM parameter_binding
     WHERE parameter_template_id = 1
       AND asset_node_id IN (SELECT id FROM asset_node WHERE code LIKE N'EW0802-%-UNIT');
     -- restore the equipment nesting (parent back to 285) before deleting carriers:
     UPDATE asset_node SET parent_id = 285, updated_at = SYSUTCDATETIME()
     WHERE id IN (286, 302, 303, 304, 305, 306, 307, 308, 309, 310, 311, 312, 313, 314);
     DELETE FROM asset_hierarchy_type_rule
     WHERE asset_hierarchy_version_id = 1 AND parent_type_code = N'unit' AND child_type_code = N'unit';
     DELETE FROM asset_node WHERE code LIKE N'EW0802-%-UNIT';
     DELETE FROM parameter_template_item
     WHERE parameter_template_id = 1 AND parameter_key LIKE N'UNIT_%_HEALTH_INDEX';
     UPDATE opc_tag SET opc_server_id = NULL, engineering_units = NULL, updated_at = SYSUTCDATETIME()
     WHERE address IN (N'PANEL/GSF_UNIT1_HE_IDX.CV', N'PANEL/GSF_UNIT2_HE_IDX.CV',
                       N'PANEL/GSF_UNIT3_HE_IDX.CV', N'PANEL/GSF_UNIT4_HE_IDX.CV',
                       N'PANEL/GSF_UNIT5_HE_IDX.CV', N'PANEL/GSF_UNIT6_HE_IDX.CV');
     -- bump projection_version again, then restore the EW draft/scene plan.
------------------------------------------------------------------ */