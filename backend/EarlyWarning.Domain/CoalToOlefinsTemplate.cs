namespace EarlyWarning.Domain;

public static class CoalToOlefinsTemplate
{
    public const string Key = "coal-to-olefins";

    public static IReadOnlyList<string> SceneKeys { get; } = Array.AsReadOnly(new[]
    {
        "factory", "gasification", "purification", "synthesis", "sulfur", "air",
        "coal", "slurry", "gas", "flash", "water", "shift",
        "P1-铁路装卸", "P1-球罐区", "P1-大甲醇罐区", "P1-污水",
        "P2-PP", "P2-PE", "P2-MTO分离", "P2-小甲醇罐区", "P2-硫回收",
        "P3-卸煤站", "P3-煤", "P3-气化装置", "P3-净化T1", "P3-净化T2", "P3-甲醇合成",
        "P3-精馏", "P3-PSA", "P3-火炬",
        "P4-水池空冷", "P4-锅炉", "P4-空分", "P4-CCR", "P4-化验", "P4-变电站", "P4-消防",
        "R1201", "T1301", "X1301", "V1207A", "V1207B", "V-01", "V1303", "V1305", "V1403",
        "V1309", "V1210", "M-01", "R-02", "R-03"
    });

}
