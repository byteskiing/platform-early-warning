using System.Globalization;
using System.IO.Compression;
using ClosedXML.Excel;
using EarlyWarning.Application;
using EarlyWarning.Domain;

namespace EarlyWarning.Infrastructure.Import;

/// <summary>
/// The OPC import workbook. Rows are projected from the packed screen
/// declaration and scene bindings. Each parameter has one editable target
/// cell, even when several sections display the same Equipment binding.
/// </summary>
public sealed class BindingWorkbook : IBindingWorkbook
{
    public const int MaximumUploadBytes = 2 * 1024 * 1024;
    public const int SchemaVersion = 2;
    private const int TargetColumn = 10;
    private static readonly string[] ConfigurationColumns = ["SchemaVersion", "ScreenId", "ScreenVersion", "TemplateRevision", "BindingRevision"];
    private static readonly string[] PointColumns = ["ReferenceKey", "场景", "资产路径", "参数模板", "参数键", "指标", "单位", "绑定状态", "当前 Tag", "目标 Tag", "填写位置"];

    public byte[] Export(ScreenDetail screen, ScreenTemplateCatalog template, string bindingRevision,
        IReadOnlyList<ImportRequirement> requirements)
    {
        using var book = new XLWorkbook();
        IXLWorksheet? firstEditableSheet = null;
        foreach (var section in UsedSections(template))
        {
            var sheet = AddSheet(book, ScreenTemplateCatalog.SectionLabels[section], PointColumns);
            if (WriteSection(sheet, section, requirements) && firstEditableSheet is null)
                firstEditableSheet = sheet;
        }
        firstEditableSheet?.SetTabActive();
        var info = AddSheet(book, "Configuration", ConfigurationColumns);
        Write(info, 2, [SchemaVersion.ToString(), screen.Screen.Id.ToString(),
            screen.Screen.ActiveVersion?.ToString(CultureInfo.InvariantCulture) ?? "", template.Revision, bindingRevision]);
        info.Visibility = XLWorksheetVisibility.VeryHidden;

        using var bytes = new MemoryStream();
        book.SaveAs(bytes);
        return bytes.ToArray();
    }

    private static IEnumerable<string> UsedSections(ScreenTemplateCatalog template) =>
        ScreenTemplateCatalog.Regions.Where(section => template.Cards.Any(card => card.Region == section));

    private static bool WriteSection(IXLWorksheet sheet, string section, IReadOnlyList<ImportRequirement> requirements)
    {
        var row = 2;
        var hasEditable = false;
        var sectionRows = requirements
            .Where(item => item.Section == section || item.UsedSections?.Contains(section) == true)
            .OrderByDescending(item => item.Section == section && item.ReferenceKey.Length > 0);
        foreach (var item in sectionRows)
        {
            var editable = item.Section == section && item.ReferenceKey.Length > 0;
            if (editable) hasEditable = true;
            var location = FillLocation(item, section);
            var current = item.CurrentTagName ?? (item.CurrentTagId is { } id ? $"id:{id}" : "");
            Write(sheet, row, [
                item.ReferenceKey, item.SceneLabel ?? string.Join(",", item.SceneKeys), item.AssetPath ?? "",
                item.TemplateName, item.ParameterKey, item.Label, item.Unit ?? "", StatusLabel(item.Status), current, "", location,
            ]);
            if (editable)
            {
                var target = sheet.Cell(row, TargetColumn);
                target.Style.Protection.Locked = false;
                target.Style.NumberFormat.Format = "@";
                target.Style.Fill.BackgroundColor = XLColor.FromHtml("#E5F4ED");
            }
            row++;
        }

        // Leave room for the short number, localized device name and plant designation together.
        var widths = new[] { 12, 36, 40, 38, 32, 24, 10, 21, 30, 30, 40 };
        for (var i = 0; i < widths.Length; i++)
            sheet.Column(i + 1).Width = widths[i];
        sheet.Column(1).Hide();
        sheet.Range(1, 1, 1, PointColumns.Length).Style.Font.Bold = true;
        sheet.SheetView.FreezeRows(1);
        sheet.Protect(allowedElements: XLSheetProtectionElements.SelectEverything);
        return hasEditable;
    }

    private static string FillLocation(ImportRequirement item, string section)
    {
        if (item.ReferenceKey.Length == 0)
            return "请先补齐配置或核对权限";
        if (item.Section != section)
            return $"请到「{ScreenTemplateCatalog.SectionLabels[item.Section]}」填写";
        var otherSections = (item.UsedSections ?? []).Where(other => other != section)
            .Select(other => ScreenTemplateCatalog.SectionLabels[other]);
        var alsoUsedBy = string.Join("、", otherSections);
        return alsoUsedBy.Length == 0 ? "本表填写" : $"本表填写，同时用于{alsoUsedBy}";
    }

    private static string StatusLabel(string status) => status switch
    {
        CockpitQueries.StatusBound => "已绑定",
        CockpitQueries.StatusUnbound => "未绑定",
        CockpitQueries.StatusSceneUnbound => "场景未配置",
        CockpitQueries.StatusParameterMissing => "模板缺少参数",
        CockpitQueries.StatusTagMissing => "点位已失效",
        CockpitQueries.StatusTagInactive => "点位已停用",
        OpcPointRules.SubscriptionRequired => "点位需支持订阅",
        CockpitQueries.StatusUnavailable => "暂不可用",
        CockpitQueries.StatusUnauthorized => "无权限",
        "tag_not_readable" => "点位不可读",
        "engineering_unit_mismatch" => "工程单位不符",
        "data_type_mismatch" => "数据类型不符",
        _ => status,
    };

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

        var sections = UsedSections(template).ToArray();
        if (book.Worksheets.Count != sections.Length + 1)
            throw EarlyWarningException.Invalid("The workbook sections changed. Download a binding workbook for this screen.");
        var byReference = requirements.Where(requirement => requirement.ReferenceKey.Length > 0)
            .ToDictionary(requirement => requirement.ReferenceKey, StringComparer.Ordinal);
        var changes = new List<WorkbookChange>();
        var issues = new List<BindingImportRow>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var section in sections)
        {
            var sheet = RequireSheet(book, ScreenTemplateCatalog.SectionLabels[section], PointColumns);
            foreach (var (row, cells) in UsedRows(sheet))
            {
                var tag = cells[TargetColumn - 1];
                if (tag.Length == 0)
                    continue;
                var reference = cells[0];
                if (!byReference.TryGetValue(reference, out var requirement) ||
                    cells[1] != (requirement.SceneLabel ?? string.Join(",", requirement.SceneKeys)) || cells[4] != requirement.ParameterKey ||
                    cells[2] != (requirement.AssetPath ?? ""))
                {
                    issues.Add(new(row, reference, cells[1], cells[2], cells[3], cells[4], cells[5],
                        NullIfEmpty(cells[6]), cells[7], null, null, null, null, "unknown_or_stale_reference", sheet.Name));
                    continue;
                }
                var change = new WorkbookChange(row, requirement, tag, sheet.Name);
                if (requirement.Section != section)
                    issues.Add(change.IssueRow("wrong_section"));
                else if (!seen.Add(reference))
                    issues.Add(change.IssueRow("duplicate_reference"));
                else if (requirement.CurrentTagId is not { } currentId || !tag.Equals($"id:{currentId}", StringComparison.OrdinalIgnoreCase))
                    changes.Add(change);
            }
        }
        return (changes, issues);
    }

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
