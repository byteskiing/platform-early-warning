-- Instantiate the parameter bindings the remaining (currently uncommissioned) scene
-- instances need, so commissioning them in the EW UI produces bound point rows.
-- Template 1 is the universal catalog template (target type opened to NULL); every
-- binding rides template 1 on the instance's own asset, and the tags stay under 285
-- (instances authorize them through collection asset 285 in the UI).
-- Idempotent. Business data: review before running. Rollback block at the bottom.

USE EquipmentDb;
GO

-- 1. (template 1, asset) binding row per equipment asset that declares parameters.
DECLARE @pairs TABLE (code nvarchar(100), parameter_key nvarchar(100), tag_id int);
INSERT INTO @pairs (code, parameter_key, tag_id) VALUES
    (N'EW0802-X1301',  N'VENTURI_DP',             1039),
    (N'EW0802-V-01',   N'SLURRY_CONC',            1048),
    (N'EW0802-M-01',   N'MILL_LOAD_CURRENT',      1043),
    (N'EW0802-V1303',  N'FLASH_HP_PRESSURE',      1040),
    (N'EW0802-V1403',  N'CLARIFIER_TURBIDITY',    1041),
    (N'EW0802-R-02',   N'SHIFT_BED_TEMP',         1042),
    (N'EW0802-R-03',   N'SHIFT_BED_TEMP',         1042);

DECLARE @code nvarchar(100), @asset int;
DECLARE cur CURSOR LOCAL FAST_FORWARD FOR
    SELECT DISTINCT code FROM @pairs;
OPEN cur;
FETCH NEXT FROM cur INTO @code;
WHILE @@FETCH_STATUS = 0
BEGIN
    SET @asset = (SELECT id FROM asset_node WHERE code = @code);
    IF @asset IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM parameter_binding WHERE parameter_template_id = 1 AND asset_node_id = @asset)
        INSERT INTO parameter_binding (parameter_template_id, asset_node_id, sort_order, created_at, updated_at)
        VALUES (1, @asset, 0, SYSUTCDATETIME(), SYSUTCDATETIME());
    FETCH NEXT FROM cur INTO @code;
END
CLOSE cur; DEALLOCATE cur;
GO

-- 2. Binding items -> the registered tags (real where available, demo Computed otherwise).
DECLARE @p2 TABLE (code nvarchar(100), parameter_key nvarchar(100), tag_id int);
INSERT INTO @p2 (code, parameter_key, tag_id) VALUES
    (N'EW0802-X1301',  N'VENTURI_DP',             1039),
    (N'EW0802-V-01',   N'SLURRY_CONC',            1048),
    (N'EW0802-M-01',   N'MILL_LOAD_CURRENT',      1043),
    (N'EW0802-V1303',  N'FLASH_HP_PRESSURE',      1040),
    (N'EW0802-V1403',  N'CLARIFIER_TURBIDITY',    1041),
    (N'EW0802-R-02',   N'SHIFT_BED_TEMP',         1042),
    (N'EW0802-R-03',   N'SHIFT_BED_TEMP',         1042);

INSERT INTO parameter_binding_item (parameter_binding_id, parameter_template_item_id, opc_tag_id, sort_order, created_at, updated_at)
SELECT b.id, i.id, t.id, 300, SYSUTCDATETIME(), SYSUTCDATETIME()
FROM @p2 p
JOIN asset_node a ON a.code = p.code
JOIN parameter_binding b ON b.parameter_template_id = 1 AND b.asset_node_id = a.id
JOIN parameter_template_item i ON i.parameter_template_id = 1 AND i.parameter_key = p.parameter_key
JOIN opc_tag t ON t.id = p.tag_id
WHERE NOT EXISTS (
    SELECT 1 FROM parameter_binding_item bi
    WHERE bi.parameter_binding_id = b.id AND bi.parameter_template_item_id = i.id);
GO

-- 3. SLURRY_CONC now rides the real Float tag 1048; keep the catalog expectation aligned.
UPDATE parameter_template_item
SET expected_data_type = N'Float', updated_at = SYSUTCDATETIME()
WHERE parameter_template_id = 1 AND parameter_key = N'SLURRY_CONC'
  AND expected_data_type <> N'Float';

-- 4. New binding rows: refresh consumer snapshots.
UPDATE [dbo].[projection_version] WITH (UPDLOCK, HOLDLOCK)
SET [version] = [version] + 1, [updated_at] = SYSUTCDATETIME()
WHERE [id] = 1;
GO

-- 5. Report.
SELECT a.code, b.id AS binding_id, i.parameter_key, t.id AS tag_id, t.name AS tag_name, t.collection_mode
FROM parameter_binding b
JOIN asset_node a ON a.id = b.asset_node_id
JOIN parameter_binding_item bi ON bi.parameter_binding_id = b.id
JOIN parameter_template_item i ON i.id = bi.parameter_template_item_id
JOIN opc_tag t ON t.id = bi.opc_tag_id
WHERE b.parameter_template_id = 1
  AND a.code IN (N'EW0802-X1301', N'EW0802-V-01', N'EW0802-M-01', N'EW0802-V1303',
                 N'EW0802-V1403', N'EW0802-R-02', N'EW0802-R-03')
ORDER BY a.code;
GO

/* ------------------------------------------------------------------
   Rollback: delete the parameter_binding_item rows added above (match on
   sort_order = 300 and the listed template-1 items), then delete the
   parameter_binding rows for the seven assets, then bump projection_version.
------------------------------------------------------------------ */