-- Repair: the template catalog revision changed when coal-to-olefins*.json gained the
-- factory witness card/parameter (deployed 2026-12-16), so every stored scene plan
-- (draft + published revisions) still carries the previous revision stamp and all
-- Expand-based reads fail with 409 "published scene catalog revision is not installed".
-- Re-stamping the stored plans is equivalent to re-saving/re-publishing them; the plan
-- content is unchanged, only the revision identity is refreshed.
-- Old stamp 93432793405cb043 -> new stamp ab1d3d6f14866609 (read from GET bindings/scene-types).

USE EarlyWarningDb;
GO

UPDATE Screens
SET DraftJson = REPLACE(DraftJson, N'93432793405cb043', N'ab1d3d6f14866609'),
    UpdatedAt = SYSUTCDATETIME()
WHERE Id = '018a566b-413c-446f-b6cc-ec7433cff1e2'
  AND DraftJson LIKE N'%93432793405cb043%';

UPDATE BindingRevisions
SET BindingsJson = REPLACE(BindingsJson, N'93432793405cb043', N'ab1d3d6f14866609')
WHERE BindingsJson LIKE N'%93432793405cb043%';
GO

SELECT Id, ActiveVersion,
       CASE WHEN DraftJson LIKE N'%ab1d3d6f14866609%' THEN 1 ELSE 0 END AS draft_stamped,
       CASE WHEN DraftJson LIKE N'%93432793405cb043%' THEN 1 ELSE 0 END AS draft_old_left
FROM Screens WHERE Id = '018a566b-413c-446f-b6cc-ec7433cff1e2';
SELECT Version,
       CASE WHEN BindingsJson LIKE N'%ab1d3d6f14866609%' THEN 1 ELSE 0 END AS stamped,
       CASE WHEN BindingsJson LIKE N'%93432793405cb043%' THEN 1 ELSE 0 END AS old_left
FROM BindingRevisions WHERE ScreenId = '018a566b-413c-446f-b6cc-ec7433cff1e2' ORDER BY Version;
GO