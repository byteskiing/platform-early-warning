using System.Globalization;
using System.IO.Compression;
using ClosedXML.Excel;
using EarlyWarning.Application;
using EarlyWarning.Domain;

namespace EarlyWarning.Infrastructure.Import;

/// <summary>
/// The OPC import workbook. Rows are projected from the packed screen
/// declaration plus the published scene bindings; the Tag column is the only
/// field the field crew fills in. Blank cells keep the current binding, and
/// the same Tag as today is a no-op.
/// </summary>
public sealed class BindingWorkbook : IBindingWorkbook
{
    public const int MaximumUploadBytes = 2 * 1024 * 1024;
    public const int SchemaVersion = 1;
    private static readonly string[] ConfigurationColumns = ["SchemaVersion", "ScreenId", "ScreenVersion", "TemplateRevision", "BindingRevision"];
    private static readonly string[] PointColumns = ["ReferenceKey", "Scenes", "AssetPath", "ParameterTemplate", "ParameterKey", "Label", "Unit", "Status", "Tag"];

    public byte[] Export(ScreenDetail screen, ScreenTemplateCatalog template, string bindingRevision,
        IReadOnlyList<ImportRequirement> requirements)
    {
        using var book = new XLWorkbook();
        var info = AddSheet(book, "Configuration", ConfigurationColumns);
        Write(info, 2, [SchemaVersion.ToString(), screen.Screen.Id.ToString(),
            screen.Screen.ActiveVersion?.ToString(CultureInfo.InvariantCulture) ?? "", template.Revision, bindingRevision]);

        var points = AddSheet(book, "Points", PointColumns);
        var row = 2;
        foreach (var requirement in requirements)
        {
            var currentTag = requirement.CurrentTagName
                ?? (requirement.CurrentTagId is { } id ? $"id:{id}" : "");
            Write(points, row++, [
                requirement.ReferenceKey, string.Join(",", requirement.SceneKeys), requirement.AssetPath ?? "",
                requirement.TemplateName, requirement.ParameterKey, requirement.Label, requirement.Unit ?? "",
                requirement.Status, requirement.Status == "bound" ? currentTag : "",
            ]);
        }

        using var bytes = new MemoryStream();
        book.SaveAs(bytes);
        return bytes.ToArray();
    }

    /// <summary>Reads the uploaded workbook against the current requirement range. Unknown or stale references become per-row issues.</summary>
    public (IReadOnlyList<WorkbookChange> Changes, IReadOnlyList<BindingImportRow> Issues) Parse(
        Stream file, ScreenDetail screen, ScreenTemplateCatalog template, string bindingRevision,
        IReadOnlyList<ImportRequirement> requirements)
    {
        using var book = Open(file);
        var info = RequireSheet(book, "Configuration", ConfigurationColumns);
        if (!Guid.TryParse(CellText(info, 2, 2), out var screenId) || screenId != screen.Screen.Id ||
            CellText(info, 2, 1) != SchemaVersion.ToString())
            throw EarlyWarningException.Invalid("Download a binding workbook for this screen.");
        if (CellText(info, 2, 3) != (screen.Screen.ActiveVersion?.ToString(CultureInfo.InvariantCulture) ?? "") ||
            CellText(info, 2, 4) != template.Revision || CellText(info, 2, 5) != bindingRevision)
            throw EarlyWarningException.Conflict("The screen or its bindings changed. Download the binding workbook again.");

        var byReference = requirements.Where(requirement => requirement.ReferenceKey.Length > 0)
            .GroupBy(requirement => requirement.ReferenceKey, StringComparer.Ordinal)
            .ToDictionary(group => group.Key, group => group.First(), StringComparer.Ordinal);
        var changes = new List<WorkbookChange>();
        var issues = new List<BindingImportRow>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var (row, cells) in UsedRows(RequireSheet(book, "Points", PointColumns)))
        {
            var tag = cells[8];
            if (tag.Length == 0)
                continue; // Blank keeps the current binding.
            var reference = cells[0];
            if (!byReference.TryGetValue(reference, out var requirement))
            {
                issues.Add(new(row, reference, cells[1], cells[2], cells[3], cells[4], cells[5],
                    NullIfEmpty(cells[6]), cells[7], null, null, null, null, "unknown_or_stale_reference"));
                continue;
            }
            if (!seen.Add(reference))
            {
                issues.Add(RequirementRow(row, requirement, "duplicate_reference"));
                continue;
            }
            if (string.Equals(tag, requirement.CurrentTagName, StringComparison.OrdinalIgnoreCase) ||
                tag == (requirement.CurrentTagId is { } id ? $"id:{id}" : ""))
                continue; // Same Tag as today is a no-op.
            changes.Add(new(row, requirement, tag));
        }
        return (changes, issues);
    }

    private static BindingImportRow RequirementRow(int row, ImportRequirement requirement, string issue) => new(row,
        requirement.ReferenceKey, string.Join(",", requirement.SceneKeys), requirement.AssetPath ?? "",
        requirement.TemplateName, requirement.ParameterKey, requirement.Label, requirement.Unit,
        requirement.Status, requirement.CurrentTagId, requirement.CurrentTagName, null, null, issue);

    /// <summary>Data rows of the Points sheet with their nine cell values.</summary>
    private static IEnumerable<(int Row, string[] Cells)> UsedRows(IXLWorksheet sheet)
    {
        foreach (var row in sheet.RowsUsed().Where(row => row.RowNumber() > 1))
        {
            var cells = Enumerable.Range(1, PointColumns.Length).Select(i => CellText(sheet, row.RowNumber(), i)).ToArray();
            if (cells.All(cell => cell.Length == 0))
                continue;
            yield return (row.RowNumber(), cells);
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
            throw EarlyWarningException.Invalid("Upload a valid .xlsx binding workbook generated for this screen.");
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

    private static string CellText(IXLWorksheet sheet, int row, int column)
    {
        var cell = sheet.Cell(row, column);
        if (cell.HasFormula)
            throw EarlyWarningException.Invalid($"Formulas are unavailable in the binding workbook ({sheet.Name}, row {row}).");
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

    private static string? NullIfEmpty(string value) => value.Length == 0 ? null : value;
}
