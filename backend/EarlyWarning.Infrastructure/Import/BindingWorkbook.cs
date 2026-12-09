using System.Globalization;
using System.IO.Compression;
using ClosedXML.Excel;
using EarlyWarning.Application;
using EarlyWarning.Domain;

namespace EarlyWarning.Infrastructure.Import;

public sealed record BindingImportPreview(Guid DraftId, ScreenBindings Current, ScreenBindings Proposed, IReadOnlyList<BindingIssue> Issues);

public sealed class BindingWorkbook(IEquipmentCatalog equipment, BindingValidator validator)
{
    public const int MaximumUploadBytes = 2 * 1024 * 1024;
    private static readonly string[] SceneColumns = ["Action", "SceneKey", "AssetPath"];
    private static readonly string[] PointColumns = ["Action", "PointKey", "SceneKey", "AssetPath", "TagName", "LowLimit", "HighLimit"];
    private static readonly string[] HazardColumns = ["Action", "HazardId", "SceneKey", "AssetPath"];

    public async Task<byte[]> ExportAsync(ScreenDetail screen, AssetCatalog assets, CancellationToken ct)
    {
        var draft = screen.Draft.Bindings;
        var tags = new Dictionary<(int AssetId, int TagId), EquipmentTag>();
        foreach (var assetId in draft.Points.Select(point => point.AssetId).Distinct().Where(assets.Contains))
        {
            try
            {
                foreach (var tag in await equipment.GetTagsAsync(assetId, ct))
                    tags[(tag.AssetId, tag.Id)] = tag;
            }
            catch (EarlyWarningException error) when (error.StatusCode == 403 || error.StatusCode == 404 || error.StatusCode == 503)
            {
                // The template can still be used to unlink a retired or unavailable point.
            }
        }

        using var book = new XLWorkbook();
        var info = AddSheet(book, "Configuration", ["ScreenId", "DraftId", "SchemaVersion"]);
        Write(info, 2, [screen.Screen.Id.ToString(), screen.Draft.DraftId.ToString(), "1"]);

        var scenes = AddSheet(book, "Scenes", SceneColumns);
        var row = 2;
        foreach (var key in CoalToOlefinsTemplate.SceneKeys)
        {
            var binding = draft.Scenes.FirstOrDefault(item => item.SceneKey == key);
            Write(scenes, row++, ["", key, binding is null ? "" : assets.GetPath(binding.AssetId) ?? ""]);
        }

        var points = AddSheet(book, "Points", PointColumns);
        row = 2;
        foreach (var definition in CoalToOlefinsTemplate.Points)
        {
            var binding = draft.Points.FirstOrDefault(item => item.PointKey == definition.PointKey);
            var name = binding is null ? "" : tags.GetValueOrDefault((binding.AssetId, binding.TagId))?.Name ?? "";
            Write(points, row++, ["", definition.PointKey, binding?.SceneKey ?? "",
                binding is null ? "" : assets.GetPath(binding.AssetId) ?? "", name, Format(binding?.LowLimit), Format(binding?.HighLimit)]);
        }

        var hazards = AddSheet(book, "Hazards", HazardColumns);
        row = 2;
        foreach (var binding in draft.Hazards)
            Write(hazards, row++, ["", binding.HazardId.ToString(), binding.SceneKey, assets.GetPath(binding.AssetId) ?? ""]);

        using var bytes = new MemoryStream();
        book.SaveAs(bytes);
        return bytes.ToArray();
    }

    public async Task<BindingImportPreview> PreviewAsync(Stream file, ScreenDetail screen, AssetCatalog assets, CancellationToken ct)
    {
        using var book = Open(file);
        var info = RequireSheet(book, "Configuration", ["ScreenId", "DraftId", "SchemaVersion"]);
        if (!Guid.TryParse(CellText(info, 2, 1), out var id) || id != screen.Screen.Id || CellText(info, 2, 3) != "1" ||
            !Guid.TryParse(CellText(info, 2, 2), out var draftId))
            throw EarlyWarningException.Invalid("Download a binding template for this screen.");
        BindingManagement.EnsureDraft(screen.Draft, draftId);

        var scenes = screen.Draft.Bindings.Scenes.ToDictionary(item => item.SceneKey, StringComparer.Ordinal);
        var points = screen.Draft.Bindings.Points.ToDictionary(item => item.PointKey, StringComparer.Ordinal);
        var hazards = screen.Draft.Bindings.Hazards.ToDictionary(item => item.HazardId);
        var paths = assets.Choices.ToLookup(asset => asset.Path, StringComparer.OrdinalIgnoreCase);
        var issues = new List<BindingIssue>();

        foreach (var (row, cells, remove) in Changes(RequireSheet(book, "Scenes", SceneColumns), SceneColumns.Length, issues))
        {
            var key = cells[1];
            if (remove)
                Remove(scenes, key, "Scenes", row);
            else if (ResolveAsset(cells[2], "Scenes", row) is { } asset)
                scenes[key] = new(key, asset.Id);
        }
        var pointSheet = RequireSheet(book, "Points", PointColumns);
        var tagCatalogs = new Dictionary<int, IReadOnlyList<EquipmentTag>>();
        foreach (var (row, cells, remove) in Changes(pointSheet, PointColumns.Length, issues))
        {
            var key = cells[1];
            if (remove)
            {
                Remove(points, key, "Points", row);
                continue;
            }
            if (ResolveAsset(cells[3], "Points", row) is not { } asset)
                continue;
            if (!TryLimit(cells[5], out var low) || !TryLimit(cells[6], out var high))
            {
                issues.Add(new("Points", row.ToString(CultureInfo.InvariantCulture), "invalid_limit"));
                continue;
            }
            IReadOnlyList<EquipmentTag> tags;
            try
            {
                if (!tagCatalogs.TryGetValue(asset.Id, out tags!))
                    tagCatalogs[asset.Id] = tags = await equipment.GetTagsAsync(asset.Id, ct);
            }
            catch (EarlyWarningException error)
            {
                issues.Add(new("Points", row.ToString(CultureInfo.InvariantCulture), error.Code));
                continue;
            }
            var matches = tags.Where(tag => string.Equals(tag.Name, cells[4], StringComparison.OrdinalIgnoreCase)).Take(2).ToArray();
            if (matches.Length != 1)
                issues.Add(new("Points", row.ToString(CultureInfo.InvariantCulture), "point_name_not_unique_or_missing"));
            else
                points[key] = new(key, cells[2], asset.Id, matches[0].Id, low, high);
        }
        var changedHazards = new HashSet<Guid>();
        foreach (var (row, cells, remove) in Changes(RequireSheet(book, "Hazards", HazardColumns), HazardColumns.Length, issues))
        {
            if (!Guid.TryParse(cells[1], out var hazardId) || !changedHazards.Add(hazardId))
            {
                issues.Add(new("Hazards", row.ToString(CultureInfo.InvariantCulture), "invalid_or_duplicate_hazard_id"));
                continue;
            }
            if (remove)
                Remove(hazards, hazardId, "Hazards", row);
            else if (ResolveAsset(cells[3], "Hazards", row) is { } asset)
                hazards[hazardId] = new(cells[2], asset.Id, hazardId);
        }

        var proposed = new ScreenBindings(scenes.Values.ToArray(), points.Values.ToArray(), hazards.Values.ToArray());
        if (issues.Count == 0)
            issues.AddRange(await validator.ValidateAsync(proposed, assets, ct));
        return new(draftId, screen.Draft.Bindings, proposed, issues);

        AssetChoice? ResolveAsset(string path, string sheet, int row)
        {
            var matches = paths[path].Take(2).ToArray();
            if (matches.Length == 1)
                return matches[0];
            issues.Add(new(sheet, row.ToString(CultureInfo.InvariantCulture), "asset_path_not_unique_or_missing"));
            return null;
        }

        void Remove<TKey, TValue>(Dictionary<TKey, TValue> entries, TKey key, string sheet, int row) where TKey : notnull
        {
            if (!entries.Remove(key))
                issues.Add(new(sheet, row.ToString(CultureInfo.InvariantCulture), "binding_not_found"));
        }
    }

    private static XLWorkbook Open(Stream file)
    {
        if (file.Length is <= 0 or > MaximumUploadBytes)
            throw new EarlyWarningException("workbook_size_limit", 413, "The workbook must be between 1 byte and 2 MiB.");
        try
        {
            using (var archive = new ZipArchive(file, ZipArchiveMode.Read, leaveOpen: true))
            {
                if (archive.Entries.Sum(entry => (decimal)entry.Length) > 32 * 1024 * 1024)
                    throw new EarlyWarningException("workbook_size_limit", 413, "The expanded workbook is too large.");
            }
            file.Position = 0;
            return new XLWorkbook(file);
        }
        catch (Exception error) when (error is ArgumentException or InvalidDataException or System.Xml.XmlException
            or DocumentFormat.OpenXml.Packaging.OpenXmlPackageException)
        {
            throw EarlyWarningException.Invalid("Upload a valid .xlsx workbook generated for this screen.");
        }
    }

    private static IXLWorksheet RequireSheet(XLWorkbook book, string name, string[] columns)
    {
        if (!book.TryGetWorksheet(name, out var sheet) || columns.Where((column, i) => column != CellText(sheet, 1, i + 1)).Any())
            throw EarlyWarningException.Invalid($"The '{name}' worksheet is missing or its column names changed.");
        if ((sheet.LastRowUsed()?.RowNumber() ?? 0) > 1001)
            throw new EarlyWarningException("workbook_row_limit", 413, $"The '{name}' worksheet exceeds 1000 data rows.");
        return sheet;
    }

    private static IEnumerable<(int Row, string[] Cells, bool Remove)> Changes(IXLWorksheet sheet, int columns, List<BindingIssue> issues)
    {
        var keys = new HashSet<string>(StringComparer.Ordinal);
        foreach (var row in sheet.RowsUsed().Where(row => row.RowNumber() > 1))
        {
            var cells = Enumerable.Range(1, columns).Select(i => CellText(sheet, row.RowNumber(), i)).ToArray();
            if (cells[0].Length == 0)
                continue;
            if (cells[0] is not ("upsert" or "remove") || cells[1].Length == 0 || !keys.Add(cells[1]))
                issues.Add(new(sheet.Name, row.RowNumber().ToString(CultureInfo.InvariantCulture), "invalid_action_or_duplicate_key"));
            else
                yield return (row.RowNumber(), cells, cells[0] == "remove");
        }
    }

    private static string CellText(IXLWorksheet sheet, int row, int column)
    {
        var cell = sheet.Cell(row, column);
        if (cell.HasFormula)
            throw EarlyWarningException.Invalid($"Formulas are unavailable in the binding template ({sheet.Name}, row {row}).");
        var value = cell.DataType == XLDataType.Number
            ? cell.GetDouble().ToString(CultureInfo.InvariantCulture)
            : cell.GetString().Trim();
        if (value.Length > 1000)
            throw EarlyWarningException.Invalid($"A cell in {sheet.Name}, row {row} exceeds 1000 characters.");
        return value;
    }

    private static IXLWorksheet AddSheet(XLWorkbook book, string name, string[] columns)
    {
        var sheet = book.Worksheets.Add(name);
        Write(sheet, 1, columns);
        return sheet;
    }

    private static void Write(IXLWorksheet sheet, int row, string[] values)
    {
        for (var i = 0; i < values.Length; i++)
            sheet.Cell(row, i + 1).Value = values[i];
    }

    private static string Format(double? value) => value?.ToString(CultureInfo.InvariantCulture) ?? "";

    private static bool TryLimit(string text, out double? limit)
    {
        limit = null;
        if (text.Length == 0)
            return true;
        if (!double.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out var value) || !double.IsFinite(value))
            return false;
        limit = value;
        return true;
    }
}
