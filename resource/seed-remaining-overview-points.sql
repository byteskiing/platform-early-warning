-- Seed the remaining mapped overview points (Excel 2026-12-11 rows marked 待增加/无模型).
-- Scope: demo machine. Idempotent; every step is guarded.
-- Mode: Computed (gateway-simulated values, no OPC server dependency), mirroring EW_Comm_* demo tags.
-- Bindings: all keys ride parameter template 1 under asset 285 (0802气化装置), the subtree
--   every scene of screen 018a566b now binds.

USE EquipmentDb;

/* ------------------------------------------------------------------
   1. Create the missing tags under asset 285, Computed collection.
      Names follow the workbook PointKey so binding lookups stay exact.
------------------------------------------------------------------- */
DECLARE @seed TABLE (
    parameter_key nvarchar(100), tag_name nvarchar(100), unit nvarchar(50),
    label nvarchar(100), nominal float, raw_lo float, raw_hi float, ord int);

INSERT INTO @seed (parameter_key, tag_name, unit, label, nominal, raw_lo, raw_hi, ord) VALUES
    (N'OXYGEN_COAL_RATIO_FORECAST', N'EW_OXYGEN_COAL_RATIO_FORECAST', N'Nm³/m³', N'氧煤比预测', 412.1, 405, 412, 20),
    (N'CARBON_CONVERSION',          N'EW_CARBON_CONVERSION',          N'%',      N'碳转化率',   98.3,  98,  99.8, 21),
    (N'SLURRY_CONC',                N'EW_SLURRY_CONC',                N'%',      N'煤浆浓度',   59.2,  59.5, 60.5, 22),
    (N'VENTURI_DP',                 N'EW_VENTURI_DP',                 N'kPa',    N'文丘里压差', 42.5,  32,  55,  23),
    (N'FLASH_HP_PRESSURE',          N'EW_FLASH_HP_PRESSURE',          N'MPa',    N'高压闪蒸压力', 3.8,  3.2, 4.5, 24),
    (N'CLARIFIER_TURBIDITY',        N'EW_CLARIFIER_TURBIDITY',        N'mg/L',   N'澄清槽浊度', 18.5,  5,   35,  25),
    (N'SHIFT_BED_TEMP',             N'EW_SHIFT_BED_TEMP',             N'°C',     N'变换炉床层温度', 318, 280, 360, 26),
    (N'MILL_LOAD_CURRENT',          N'EW_MILL_LOAD_CURRENT',          N'A',      N'球磨机电流', 284,  220, 330, 27),
    (N'FACTORY_TOTAL_LOAD',         N'EW_FACTORY_TOTAL_LOAD',         N'%',      N'全厂综合负荷', 78.6, 60, 100, 28),
    (N'FACTORY_HEALTH_INDEX',       N'EW_FACTORY_HEALTH_INDEX',       N'%',      N'全厂健康指数', 87,   70, 100, 29);

INSERT INTO opc_tag
    (asset_node_id, name, address, data_type, access_mode, sampling_interval, publishing_interval,
     queue_size, discard_oldest, deadband_type, engineering_units, raw_min, raw_max,
     engineering_min, engineering_max, is_active, sort_order, created_at, updated_at,
     requires_durable_event_delivery, collection_mode, polling_interval_ms, history_buffer_size_bytes, description, opc_server_id)
SELECT 285, s.tag_name, N'computed://' + s.tag_name, N'Double', N'Read', 1000, 1000,
       1, 1, N'None', s.unit, s.raw_lo, s.raw_hi,
       s.raw_lo, s.raw_hi, 1, s.ord, SYSUTCDATETIME(), SYSUTCDATETIME(),
       0, N'Computed', 1000, 65536, N'Excel映射 ' + s.label + N'（演示仿真值）', NULL
FROM @seed s
WHERE NOT EXISTS (SELECT 1 FROM opc_tag t WHERE t.name = s.tag_name);

/* ------------------------------------------------------------------
   2. Template 1 gains any missing keys.
------------------------------------------------------------------- */
INSERT INTO parameter_template_item
    (parameter_template_id, parameter_key, name_zh, expected_data_type, engineering_unit, role, default_aggregation, is_required, sort_order, created_at, updated_at)
SELECT 1, s.parameter_key, s.label, N'Double', s.unit, N'ProcessValue', N'Current', 0, s.ord, SYSUTCDATETIME(), SYSUTCDATETIME()
FROM @seed s
WHERE NOT EXISTS (
    SELECT 1 FROM parameter_template_item i
    WHERE i.parameter_template_id = 1 AND i.parameter_key = s.parameter_key);

/* ------------------------------------------------------------------
   3. Bind every seeded key to its tag under the (template 1, asset 285)
      binding row.
------------------------------------------------------------------- */
DECLARE @binding_id int = (SELECT id FROM parameter_binding WHERE parameter_template_id = 1 AND asset_node_id = 285);
IF @binding_id IS NULL
BEGIN
    INSERT INTO parameter_binding (parameter_template_id, asset_node_id, sort_order, created_at, updated_at)
    VALUES (1, 285, 0, SYSUTCDATETIME(), SYSUTCDATETIME());
    SET @binding_id = SCOPE_IDENTITY();
END

DELETE bi FROM parameter_binding_item bi
JOIN parameter_template_item i ON i.id = bi.parameter_template_item_id
JOIN @seed s ON s.parameter_key = i.parameter_key
WHERE i.parameter_template_id = 1 AND bi.parameter_binding_id = @binding_id
  AND (bi.opc_tag_id IS NULL OR bi.opc_tag_id NOT IN (SELECT t.id FROM opc_tag t JOIN @seed s2 ON s2.tag_name = t.name));

INSERT INTO parameter_binding_item (parameter_binding_id, parameter_template_item_id, opc_tag_id, sort_order, created_at, updated_at)
SELECT @binding_id, i.id, t.id, s.ord + 100, SYSUTCDATETIME(), SYSUTCDATETIME()
FROM @seed s
JOIN parameter_template_item i ON i.parameter_template_id = 1 AND i.parameter_key = s.parameter_key
JOIN opc_tag t ON t.name = s.tag_name
WHERE NOT EXISTS (
    SELECT 1 FROM parameter_binding_item bi2
    WHERE bi2.parameter_binding_id = @binding_id AND bi2.parameter_template_item_id = i.id
      AND bi2.opc_tag_id = t.id);

/* ------------------------------------------------------------------
   4. Report the final state of every key.
------------------------------------------------------------------- */
SELECT i.parameter_key, t.id AS tag_id, t.name AS tag_name, t.opc_server_id, t.collection_mode
FROM parameter_template_item i
LEFT JOIN parameter_binding_item bi ON bi.parameter_template_item_id = i.id
LEFT JOIN opc_tag t ON t.id = bi.opc_tag_id
WHERE i.parameter_template_id = 1
ORDER BY i.id;

/* ------------------------------------------------------------------
   5. Live demo values: each computed tag emits a constant equal to its
      workbook 标称值, re-evaluated whenever OX_COAL_R1 (tag 876, DVINST)
      ticks. [Tag]*0 + <nominal> keeps quality Good and timestamps live
      without a real DCS address. Idempotent.
------------------------------------------------------------------- */
UPDATE opc_tag SET expression = N'[OX_COAL_R1]*0+' + CONVERT(nvarchar(50),
    CASE name
        WHEN N'EW_OXYGEN_COAL_RATIO_FORECAST' THEN 412.1
        WHEN N'EW_CARBON_CONVERSION' THEN 98.3
        WHEN N'EW_SLURRY_CONC' THEN 59.2
        WHEN N'EW_VENTURI_DP' THEN 42.5
        WHEN N'EW_FLASH_HP_PRESSURE' THEN 3.8
        WHEN N'EW_CLARIFIER_TURBIDITY' THEN 18.5
        WHEN N'EW_SHIFT_BED_TEMP' THEN 318
        WHEN N'EW_MILL_LOAD_CURRENT' THEN 284
        WHEN N'EW_FACTORY_TOTAL_LOAD' THEN 78.6
        WHEN N'EW_FACTORY_HEALTH_INDEX' THEN 87
    END), dependency_tag_ids = N'[876]', updated_at = SYSUTCDATETIME()
WHERE name IN (N'EW_OXYGEN_COAL_RATIO_FORECAST', N'EW_CARBON_CONVERSION', N'EW_SLURRY_CONC',
    N'EW_VENTURI_DP', N'EW_FLASH_HP_PRESSURE', N'EW_CLARIFIER_TURBIDITY', N'EW_SHIFT_BED_TEMP',
    N'EW_MILL_LOAD_CURRENT', N'EW_FACTORY_TOTAL_LOAD', N'EW_FACTORY_HEALTH_INDEX');

/* ------------------------------------------------------------------
   6. Bump the Equipment projection version so the OPC gateway
      rebuilds its snapshot without a restart (mirrors
      BumpProjectionVersionAsync).
------------------------------------------------------------------- */
UPDATE [dbo].[projection_version] WITH (UPDLOCK, HOLDLOCK)
SET [version] = [version] + 1, [updated_at] = SYSUTCDATETIME()
WHERE [id] = 1;

/* ------------------------------------------------------------------
   7. Encoding repair: rows first inserted through a GBK-decoded
      sqlcmd pipe carry UTF-8-as-GBK mojibake. Rewrite with clean
      Unicode (this file is UTF-8 with N-prefixed literals).
------------------------------------------------------------------- */
UPDATE parameter_template_item SET name_zh = N'文丘里压差', updated_at = SYSUTCDATETIME() WHERE id = 9 AND name_zh NOT LIKE N'文丘里%';
UPDATE parameter_template_item SET name_zh = N'高压闪蒸压力', updated_at = SYSUTCDATETIME() WHERE id = 10 AND name_zh NOT LIKE N'高压%';
UPDATE parameter_template_item SET name_zh = N'澄清槽浊度', updated_at = SYSUTCDATETIME() WHERE id = 11 AND name_zh NOT LIKE N'澄清%';
UPDATE parameter_template_item SET name_zh = N'变换炉床层温度', updated_at = SYSUTCDATETIME() WHERE id = 12 AND name_zh NOT LIKE N'变换%';
UPDATE parameter_template_item SET name_zh = N'球磨机电流', updated_at = SYSUTCDATETIME() WHERE id = 13 AND name_zh NOT LIKE N'球磨%';
UPDATE parameter_template_item SET name_zh = N'全厂综合负荷', updated_at = SYSUTCDATETIME() WHERE id = 14 AND name_zh NOT LIKE N'全厂%';
UPDATE parameter_template_item SET name_zh = N'全厂健康指数', updated_at = SYSUTCDATETIME() WHERE id = 15 AND name_zh NOT LIKE N'全厂%';
UPDATE parameter_template_item SET engineering_unit = N'°C', updated_at = SYSUTCDATETIME() WHERE id = 12 AND engineering_unit NOT LIKE N'°C';
UPDATE opc_tag SET engineering_units = N'Nm³/m³', updated_at = SYSUTCDATETIME() WHERE id = 1036 AND engineering_units NOT LIKE N'Nm³%';
UPDATE opc_tag SET engineering_units = N'°C', updated_at = SYSUTCDATETIME() WHERE id = 1042 AND engineering_units NOT LIKE N'°C';
