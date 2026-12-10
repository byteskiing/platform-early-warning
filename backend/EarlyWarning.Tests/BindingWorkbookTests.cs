using ClosedXML.Excel;
using EarlyWarning.Application;
using EarlyWarning.Domain;
using EarlyWarning.Infrastructure.Import;
using Xunit;

namespace EarlyWarning.Tests;

[Trait("Category", "Unit")]
public sealed class BindingWorkbookTests
{
    private readonly BindingWorkbook workbook = new();
    private readonly ScreenDetail screen = new(
        new(Guid.NewGuid(), "coal-to-olefins", "测试", null, 1, 1, DateTimeOffset.UnixEpoch),
        new(Guid.NewGuid(), ScreenBindings.Empty));
    private readonly ScreenTemplateCatalog template = ScreenTemplateCatalog.FromJson("""
        {"schemaVersion":1,"templateKey":"coal-to-olefins","scenes":["R1201","T1301"],"cards":[
          {"id":"trend","region":"analysis","kind":"trend","source":{"sceneKey":"R1201","parameterKey":"GASIFIER_TEMP"}},
          {"id":"value","region":"unit-parameters","kind":"number","source":{"sceneKey":"R1201","parameterKey":"GASIFIER_TEMP"}},
          {"id":"level","region":"analysis","kind":"number","source":{"sceneKey":"T1301","parameterKey":"SCRUBBER_LEVEL"}}
        ]}
        """);
    private readonly ImportRequirement[] requirements = [
        new("a1-t1-p1", ["R1201"], 1, "一厂/R1201", 1, "气化炉", 1, "GASIFIER_TEMP", "炉温", "°C",
            "bound", 101, "TEMP01", Section: "unit-parameters", UsedSections: ["unit-parameters", "analysis"]),
        new("a2-t1-p2", ["T1301"], 2, "一厂/T1301", 1, "洗涤塔", 2, "SCRUBBER_LEVEL", "液位", "m",
            "unbound", null, null, Section: "analysis", UsedSections: ["analysis"]),
    ];

    [Fact]
    public void ExportShowsOnlyUsedSectionsAndOneEditableCellPerParameter()
    {
        using var book = OpenExport();
        Assert.Equal(["单元参数", "分析"], book.Worksheets
            .Where(sheet => sheet.Visibility == XLWorksheetVisibility.Visible).Select(sheet => sheet.Name));
        Assert.Equal(XLWorksheetVisibility.VeryHidden, book.Worksheet("Configuration").Visibility);
        Assert.Equal("2", book.Worksheet("Configuration").Cell(2, 1).GetString());

        var primary = book.Worksheet("单元参数");
        var analysis = book.Worksheet("分析");
        Assert.True(primary.Column(1).IsHidden);
        Assert.True(primary.IsProtected);
        Assert.Equal("TEMP01", primary.Cell(2, 9).GetString());
        Assert.Equal("", primary.Cell(2, 10).GetString());
        Assert.True(primary.Cell(2, 9).Style.Protection.Locked);
        Assert.False(primary.Cell(2, 10).Style.Protection.Locked);
        Assert.False(analysis.Cell(2, 10).Style.Protection.Locked);
        Assert.True(analysis.Cell(3, 10).Style.Protection.Locked);
        Assert.Contains("单元参数", analysis.Cell(3, 11).GetString());
        Assert.Equal("a1-t1-p1", analysis.Cell(3, 1).GetString());
        var (changes, issues) = Parse(book);
        Assert.Empty(changes);
        Assert.Empty(issues);
    }

    [Fact]
    public void ParseUsesSheetAndExcelRowForTargetEditsAndKeepsTheCurrentTag()
    {
        using var book = OpenExport();
        book.Worksheet("单元参数").Cell(2, 10).Value = "id:101";
        book.Worksheet("分析").Cell(2, 10).Value = "LEVEL02";
        var (changes, issues) = Parse(book);
        Assert.Empty(issues);
        var change = Assert.Single(changes);
        Assert.Equal(("分析", 2, "a2-t1-p2", "LEVEL02"),
            (change.Sheet, change.Row, change.Requirement.ReferenceKey, change.TagInput));
    }

    [Fact]
    public void ParseReportsChangesMadeToSharedReadOnlyCopy()
    {
        using var book = OpenExport();
        book.Worksheet("分析").Cell(3, 10).Value = "TEMP02";
        var (changes, issues) = Parse(book);
        Assert.Empty(changes);
        var issue = Assert.Single(issues);
        Assert.Equal(("分析", 3, "wrong_section"), (issue.Sheet, issue.Row, issue.IssueCode));
    }

    [Fact]
    public void ParseIdentifiesDuplicateEditsAndUnknownReferencesWithinASection()
    {
        using var book = OpenExport();
        var sheet = book.Worksheet("单元参数");
        sheet.Cell(2, 10).Value = "TEMP02";
        sheet.Range("A2:K2").CopyTo(sheet.Cell(3, 1));
        sheet.Range("A2:K2").CopyTo(sheet.Cell(4, 1));
        sheet.Cell(4, 1).Value = "retired";
        var (_, issues) = Parse(book);
        Assert.Collection(issues,
            issue => Assert.Equal(("单元参数", 3, "duplicate_reference"), (issue.Sheet, issue.Row, issue.IssueCode)),
            issue => Assert.Equal(("单元参数", 4, "unknown_or_stale_reference"), (issue.Sheet, issue.Row, issue.IssueCode)));
    }

    [Fact]
    public void ParseRejectsOldSchema()
    {
        using var book = OpenExport();
        book.Worksheet("Configuration").Cell(2, 1).Value = "1";
        Assert.Throws<EarlyWarningException>(() => Parse(book));
    }

    [Fact]
    public void ParseRejectsFormulaInputWithItsSheetAndRow()
    {
        using var book = OpenExport();
        book.Worksheet("分析").Cell(2, 10).FormulaA1 = "1+1";
        var error = Assert.Throws<EarlyWarningException>(() => Parse(book));
        Assert.Contains("分析, row 2", error.Message);
    }

    [Fact]
    public void ExportSubsetOfRequirementsActivatesNonEmptySheetAndRoundTripsThroughParse()
    {
        using var book = new XLWorkbook(new MemoryStream(workbook.Export(screen, template, "r1", [requirements[1]])));
        var unitSheet = book.Worksheet("单元参数");
        var analysisSheet = book.Worksheet("分析");
        Assert.Equal(1, unitSheet.LastRowUsed()?.RowNumber());
        Assert.Equal(2, analysisSheet.LastRowUsed()?.RowNumber());
        Assert.Equal("a2-t1-p2", analysisSheet.Cell(2, 1).GetString());
        Assert.True(analysisSheet.TabActive);

        analysisSheet.Cell(2, 10).Value = "LEVEL03";
        var (changes, issues) = Parse(book);
        Assert.Empty(issues);
        var change = Assert.Single(changes);
        Assert.Equal(("分析", 2, "a2-t1-p2", "LEVEL03"),
            (change.Sheet, change.Row, change.Requirement.ReferenceKey, change.TagInput));
    }

    private XLWorkbook OpenExport() =>
        new(new MemoryStream(workbook.Export(screen, template, "r1", requirements)));

    private (IReadOnlyList<WorkbookChange>, IReadOnlyList<BindingImportRow>) Parse(XLWorkbook book)
    {
        using var bytes = new MemoryStream();
        book.SaveAs(bytes);
        bytes.Position = 0;
        return workbook.Parse(bytes, screen, template, "r1", requirements);
    }
}
