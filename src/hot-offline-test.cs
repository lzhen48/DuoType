// Compile with CloudTerms.cs. Pure tests only: no HKCU, network, or timers.
using System;
using System.IO;
using System.Text;

class HotOfflineTest
{
    const string Header = "# Rime dictionary\n---\nname: selected.wangluoliuxingxinci\nversion: \"2026.10.04\"\n...\n";
    static int checks;
    static void Check(bool ok, string label)
    {
        if (!ok) throw new Exception(label);
        checks++;
    }
    static string Sample(int count, string extra = "")
    {
        var text = new StringBuilder(Header);
        for (int i=0; i<count; i++)
            text.Append("测试\t").Append((char)('a'+i/676)).Append((char)('a'+i/26%26))
                .Append((char)('a'+i%26)).Append(" ce\n");
        return text.Append(extra).Append("\t\n").ToString();
    }
    static void Reject(string data, string label, int previous = 0)
    {
        string version;
        try { CloudTerms.Validate(data, "", previous, out version); }
        catch (InvalidDataException) { checks++; return; }
        throw new Exception("Accepted " + label);
    }
    static void Main(string[] args)
    {
        string version;
        string raw = Sample(3000);
        Check(CloudTerms.Validate(raw, "2026.10.04", 4000, out version).Count == 3000, "minimum");
        Check(version == "2026.10.04", "date");
        Check(CloudTerms.Validate("\uFEFF"+raw.Replace("\n","\r\n"), "", 0, out version).Count == 3000, "BOM CRLF");
        Check(CloudTerms.Validate(Sample(16000), "", 0, out version).Count == 16000, "maximum");
        Reject(null, "null"); Reject("", "empty"); Reject(Sample(2999), "short");
        Reject(Sample(16001), "many"); Reject(raw, "shrink", 4001);
        Reject(new string('x', 524289), "oversize");
        Reject(Sample(3000,new string('大',170000)+"\n"), "UTF8 size");
        foreach (int cut in new []{1,2,3,40,200,raw.Length/2}) Reject(raw.Substring(0,raw.Length-cut), "truncated");
        foreach (string value in new []{"", "0000.01.01","2026.02.29","2026.10.32","2026.15.01","2026.1.1","2026-10-04"})
            Reject(raw.Replace("2026.10.04",value), "date "+value);
        foreach (string field in new []{"---","...","name:", "selected.", "version:", "\"2026", "04\""})
            Reject(raw.Replace(field,""), "missing "+field);
        foreach (string extra in new []{"---","...","name: other","version: 2026.01.01","\0","\r!"})
            Reject(raw.Replace("...\n",extra+"\n...\n"), "bad header");
        try { CloudTerms.Validate(raw, "2026.10.05", 0, out version); throw new Exception("downgrade"); }
        catch (InvalidOperationException) { checks++; }
        var rows = CloudTerms.Validate(Sample(3000, "时间\tshi jian\n时间\tshi jian\n事件\tshi jian\n实践\tshi jian\n" +
            "世间\tshi jian\n十件\tshi jian\n试剑\tshi jian\n石剑\tshi jian\n" +
            "A站\ta zhan\n你好\tni\n你好\tNI hao\n你好\tni  hao\n你\tni\n你好\tni hao\t1\n你好\tni haooooo\n"),
            "", 0, out version);
        Check(rows.Count==3001, "bad rows");
        Check(rows["shijian"]=="时间 事件 实践 世间 十件 试剑", "deduplicate and cap");
        DateTime now = new DateTime(2026,10,5,0,0,0,DateTimeKind.Utc);
        Check(!CloudTerms.IsDue(false, DateTime.MinValue, now), "disabled");
        Check(CloudTerms.IsDue(true, DateTime.MinValue, now), "first");
        Check(!CloudTerms.IsDue(true, now.AddDays(-1).AddTicks(1), now), "under day");
        Check(CloudTerms.IsDue(true, now.AddDays(-1), now), "one day");
        Check(CloudTerms.IsDue(true, now.AddSeconds(1), now), "clock rollback");
        if (args.Length == 1) Check(CloudTerms.Validate(File.ReadAllText(args[0]), "", 0, out version).Count>=3000,"fixture");
        Console.WriteLine("Desktop offline: {0} passed", checks);
    }
}
