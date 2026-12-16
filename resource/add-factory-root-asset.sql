-- Insert a factory root asset (水煤浆工艺工厂) above the 0802 gasification unit so the
-- cockpit factory node (S0011) has a legal carrier, then point screen 018a566b at it.
-- Owner direction 2026-12-16: factory-level points move under the new root; all other
-- points stay under 285. Idempotent. Business data: review before running.
--
-- After running, UI-only steps:
--   S0011 scenes tab: edit -> asset = 水煤浆工艺工厂 -> parameter template = 1 ->
--   check 全厂综合负荷 / 全厂健康指数 -> save draft -> 质检与发布 -> check -> publish.

USE EquipmentDb;
GO

-- 1. New factory root as its own site-type top root: the hierarchy rule table allows
--    site as root only (is_root_allowed), and the plant is not at the Yantai base, so
--    282 stays a second site root (legitimate multi-site tree).
IF NOT EXISTS (SELECT 1 FROM asset_node WHERE code = N'WCS_SITE')
BEGIN
    INSERT INTO asset_node
        (parent_id, asset_node_type_code, code, extra_code, name_en, name_zh, is_enabled,
         sort_order, created_at, updated_at, scope_code)
    VALUES (NULL, N'site', N'WCS_SITE', NULL, N'Water Coal Slurry Process Plant',
            N'水煤浆工艺工厂', 1, 0, SYSUTCDATETIME(), SYSUTCDATETIME(), N'enterprise');
END
GO

DECLARE @R int = (SELECT id FROM asset_node WHERE code = N'WCS_SITE');

-- 2. Hang the gasification unit under the new factory root (only when still orphan-top).
UPDATE asset_node
SET parent_id = @R, updated_at = SYSUTCDATETIME()
WHERE id = 285 AND parent_id IS NULL;
GO

DECLARE @R int = (SELECT id FROM asset_node WHERE code = N'WCS_SITE');

-- 3. Move the three factory-level tags under the new root.
UPDATE opc_tag
SET asset_node_id = @R, updated_at = SYSUTCDATETIME()
WHERE id IN (1056, 1057, 1059) AND asset_node_id = 285;
GO

DECLARE @R int = (SELECT id FROM asset_node WHERE code = N'WCS_SITE');

-- 4. Template 1 factory items: expected type Float to match the real tags, and a
--    (template 1, new root) binding row carrying the two factory parameters.
UPDATE parameter_template_item
SET expected_data_type = N'Float', updated_at = SYSUTCDATETIME()
WHERE parameter_template_id = 1
  AND parameter_key IN (N'FACTORY_TOTAL_LOAD', N'FACTORY_HEALTH_INDEX')
  AND expected_data_type <> N'Float';

DECLARE @b int = (SELECT id FROM parameter_binding WHERE parameter_template_id = 1 AND asset_node_id = @R);
IF @b IS NULL
BEGIN
    INSERT INTO parameter_binding (parameter_template_id, asset_node_id, sort_order, created_at, updated_at)
    VALUES (1, @R, 0, SYSUTCDATETIME(), SYSUTCDATETIME());
    SET @b = SCOPE_IDENTITY();
END

INSERT INTO parameter_binding_item (parameter_binding_id, parameter_template_item_id, opc_tag_id, sort_order, created_at, updated_at)
SELECT @b, i.id, t.id, 200 + i.sort_order, SYSUTCDATETIME(), SYSUTCDATETIME()
FROM parameter_template_item i
JOIN opc_tag t ON t.id = CASE i.parameter_key
        WHEN N'FACTORY_TOTAL_LOAD' THEN 1057
        WHEN N'FACTORY_HEALTH_INDEX' THEN 1056
    END
WHERE i.parameter_template_id = 1
  AND i.parameter_key IN (N'FACTORY_TOTAL_LOAD', N'FACTORY_HEALTH_INDEX')
  AND NOT EXISTS (
      SELECT 1 FROM parameter_binding_item bi
      WHERE bi.parameter_binding_id = @b AND bi.parameter_template_item_id = i.id);
GO

-- 5. Hierarchy and tag ownership changed by hand, so mirror the service-side
--    BumpProjectionVersionAsync and let consumers refresh their snapshots.
UPDATE [dbo].[projection_version] WITH (UPDLOCK, HOLDLOCK)
SET [version] = [version] + 1, [updated_at] = SYSUTCDATETIME()
WHERE [id] = 1;
GO

-- 6. Point the screen at the new factory root (no API exists for this; install-level).
USE EarlyWarningDb;
GO

UPDATE Screens
SET RootAssetId = (SELECT id FROM EquipmentDb.dbo.asset_node WHERE code = N'WCS_SITE'),
    UpdatedAt = SYSUTCDATETIME()
WHERE Id = '018a566b-413c-446f-b6cc-ec7433cff1e2'
  AND RootAssetId <> (SELECT id FROM EquipmentDb.dbo.asset_node WHERE code = N'WCS_SITE');
GO

-- 7. Report.
USE EquipmentDb;
GO
SELECT id, code, name_zh, asset_node_type_code, parent_id FROM asset_node
WHERE id IN (282, 285, 286) OR code = N'WCS_SITE' ORDER BY id;
SELECT id, name, asset_node_id FROM opc_tag WHERE id IN (1056, 1057, 1059);
SELECT b.id AS binding_id, b.asset_node_id, i.parameter_key, t.id AS tag_id
FROM parameter_binding b
JOIN parameter_binding_item bi ON bi.parameter_binding_id = b.id
JOIN parameter_template_item i ON i.id = bi.parameter_template_item_id
JOIN opc_tag t ON t.id = bi.opc_tag_id
WHERE b.parameter_template_id = 1 AND b.asset_node_id = (SELECT id FROM asset_node WHERE code = N'WCS_SITE');
USE EarlyWarningDb;
GO
SELECT Id, RootAssetId, ActiveVersion FROM Screens WHERE Id = '018a566b-413c-446f-b6cc-ec7433cff1e2';
GO

/* ------------------------------------------------------------------
   Rollback:
     UPDATE asset_node SET parent_id = NULL, updated_at = SYSUTCDATETIME() WHERE id = 285 AND parent_id = (SELECT id FROM asset_node WHERE code = N'WCS_SITE');
     UPDATE opc_tag SET asset_node_id = 285, updated_at = SYSUTCDATETIME() WHERE id IN (1056,1057,1059) AND asset_node_id = (SELECT id FROM asset_node WHERE code = N'WCS_SITE');
     DELETE bi FROM parameter_binding_item bi JOIN parameter_binding b ON b.id = bi.parameter_binding_id WHERE b.parameter_template_id = 1 AND b.asset_node_id = (SELECT id FROM asset_node WHERE code = N'WCS_SITE');
     DELETE FROM parameter_binding WHERE parameter_template_id = 1 AND asset_node_id = (SELECT id FROM asset_node WHERE code = N'WCS_SITE');
     DELETE FROM asset_node WHERE code = N'WCS_SITE';
     -- EarlyWarningDb: UPDATE Screens SET RootAssetId = 285 WHERE Id = '018a566b-…';
     -- plus bump projection_version again.
------------------------------------------------------------------ */