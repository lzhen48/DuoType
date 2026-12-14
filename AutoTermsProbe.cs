// Compile x64 beside build\DuoType.dll. Run from work with the release EXE as argument.
// This test makes three live public-dictionary requests, only in an isolated registry.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32;

class AutoTermsProbe
{
    static readonly IntPtr HKCU = new IntPtr(unchecked((int)0x80000001));
    [DllImport("advapi32.dll")] static extern int RegOverridePredefKey(IntPtr key, IntPtr replacement);
    [DllImport("DuoType.dll", CallingConvention=CallingConvention.Cdecl, ExactSpelling=true, CharSet=CharSet.Unicode)]
    static extern int ListChoices(string text, [Out] byte[] result, int memory, int force);
    [DllImport("DuoType.dll", CallingConvention=CallingConvention.Cdecl)] static extern int StateBytes();
    [DllImport("DuoType.dll", CallingConvention=CallingConvention.Cdecl, ExactSpelling=true, CharSet=CharSet.Unicode)]
    static extern int PlanChoice(byte[] old, [Out] byte[] next, string text, int index, [Out] StringBuilder output, int memory);

    static void Check(bool ok, string reason) { if (!ok) throw new InvalidOperationException(reason); }
    static string[] Lookup(string key)
    {
        byte[] buffer = new byte[27 * 200];
        int n = ListChoices(key, buffer, 1, 0);
        Check(n >= 0 && n <= 27, "Invalid candidate count");
        return Enumerable.Range(0,n).Select(i => Encoding.Unicode.GetString(buffer,i*200,200).TrimEnd('\0')).ToArray();
    }
    static SortedDictionary<string,string> Snapshot(RegistryKey settings, string slot)
    {
        var rows = new SortedDictionary<string,string>(StringComparer.Ordinal);
        using (var cache = settings.OpenSubKey(slot))
        {
            Check(cache != null && cache.ValueCount >= 3000, "Missing or short cache " + slot);
            foreach (string k in cache.GetValueNames()) rows.Add(k,(string)cache.GetValue(k));
        }
        return rows;
    }
    static void Candidates(RegistryKey settings, SortedDictionary<string,string> rows)
    {
        var curated = new HashSet<string>(File.ReadLines(@"src\slang.tsv",Encoding.UTF8)
            .Where(s => s.Length > 0 && !s.StartsWith("#")).Select(s => s.Split('\t')[0]));
        var examples = new Dictionary<string,string> {
            {"neijuan","内卷"}, {"tangping","躺平"}, {"pofang","破防"}, {"xianyanbao","显眼包"}
        };
        // Spread the sample across the downloaded dictionary, excluding all curated keys.
        string[] pool = rows.Keys.Where(k => k.Length >= 5 && !curated.Contains(k)).ToArray();
        Check(pool.Length >= 150, "Too few non-curated keys");
        var sample = Enumerable.Range(0,150).Select(i => pool[i * pool.Length / 150]).ToArray();
        var keys = sample.Concat(examples.Keys).Distinct().ToArray();
        int active = (int)settings.GetValue("HotSlot");
        Dictionary<string,string[]> before;
        settings.SetValue("HotSlot",0,RegistryValueKind.DWord);
        try { before = keys.ToDictionary(k => k,k => Lookup(k)); }
        finally { settings.SetValue("HotSlot",active,RegistryValueKind.DWord); }
        var after = keys.ToDictionary(k => k,k => Lookup(k));
        foreach (var x in examples)
        {
            int b = Array.IndexOf(before[x.Key],x.Value)+1, a = Array.IndexOf(after[x.Key],x.Value)+1;
            Console.WriteLine("Curated {0} {1} rank {2} -> {3}",x.Key,x.Value,b,a);
            Check(b > 0 && a > 0,"Curated case missing: " + x.Key);
        }
        var added = sample.Select(k => new {
            Key = k, Word = rows[k].Split(' ').FirstOrDefault(w =>
                !before[k].Contains(w) && after[k].Take(9).Contains(w))
        }).Where(x => x.Word != null).ToArray();
        Console.WriteLine("New first-page words for {0}/{1} non-curated keys",added.Length,sample.Length);
        Check(added.Length >= 3,"No meaningful first-page gain from the downloaded cache");
        foreach (var x in added.Take(3))
        {
            int i = Array.IndexOf(after[x.Key],x.Word);
            var output = new StringBuilder(160);
            int n = PlanChoice(new byte[StateBytes()],new byte[StateBytes()],x.Key,i,output,1);
            Check(n == x.Key.Length && output.ToString() == x.Word,"Wrong native selection for " + x.Key);
            Console.WriteLine("Downloaded {0} {1} absent -> #{2}; first 3 [{3}] -> [{4}]",
                x.Key,x.Word,i+1,String.Join("/",before[x.Key].Take(3)),String.Join("/",after[x.Key].Take(3)));
        }
    }
    static void Run(Type cloud, RegistryKey settings)
    {
        Func<string,string> call = name => (string)cloud.GetMethod(name,BindingFlags.Public | BindingFlags.Static).Invoke(null,null);
        Func<string,long> ticks = key => (long)settings.GetValue(key,0L);
        settings.SetValue("AutoHot",0,RegistryValueKind.DWord);
        Check(call("UpdateIfDue") == null && ticks("HotAttemptUtc") == 0 && settings.GetValue("HotSlot") == null,
            "Disabled mode made an attempt");
        Console.WriteLine("Disabled OK: " + call("Status"));

        settings.SetValue("AutoHot",1,RegistryValueKind.DWord);
        Console.WriteLine("Automatic: " + call("UpdateIfDue"));
        long attempt = ticks("HotAttemptUtc");
        Check(attempt > 0 && ticks("HotSuccessUtc") >= attempt && (int)settings.GetValue("HotSlot",0) == 1,
            "First automatic fetch did not publish HotA");
        Check(call("UpdateIfDue") == null && ticks("HotAttemptUtc") == attempt &&
            (int)settings.GetValue("HotSlot",0) == 1,"Immediate second call was not throttled");
        Console.WriteLine("Throttle OK: " + call("Status"));

        Console.WriteLine("Manual: " + call("Update"));
        Check((int)settings.GetValue("HotSlot",0) == 2 && ticks("HotAttemptUtc") > attempt &&
            (string)settings.GetValue("HotLastStatus") == "ok","Manual refresh failed to publish HotB");
        var saved = Snapshot(settings,"HotB");
        long success = ticks("HotSuccessUtc");
        const string future = "9999.12.31";
        settings.SetValue("HotBVersion",future);
        settings.SetValue("HotVersion",future);
        string rejected = call("Update");
        Console.WriteLine("Stale: " + rejected);
        Check(rejected != null && rejected.Contains("较旧") && (int)settings.GetValue("HotSlot",0) == 2 &&
            ticks("HotSuccessUtc") == success && (string)settings.GetValue("HotBVersion") == future &&
            (string)settings.GetValue("HotVersion") == future && saved.SequenceEqual(Snapshot(settings,"HotB")),
            "Stale response was not correctly rejected or the active cache changed");
        Candidates(settings,saved);
    }
    static int Main(string[] args)
    {
        Console.OutputEncoding = new UTF8Encoding(false);
        try
        {
            Check(args.Length == 1 && IntPtr.Size == 8,"Use an x64 probe and supply one EXE path");
            var binary = Assembly.LoadFrom(args[0]);
            using (var stream = binary.GetManifestResourceStream("keyboard"))
            using (var bytes = new MemoryStream())
            {
                stream.CopyTo(bytes);
                string dll = Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"DuoType.dll");
                Check(bytes.ToArray().SequenceEqual(File.ReadAllBytes(dll)),"Native DLL does not match release");
            }
            string name = "DuoTypeProbe_" + Guid.NewGuid().ToString("N");
            using (var software = Registry.CurrentUser.OpenSubKey("Software",true))
            {
                try
                {
                    using (var isolated = software.CreateSubKey(name))
                    {
                        isolated.SetValue("ProbeId",name);
                        Check(RegOverridePredefKey(HKCU,isolated.Handle.DangerousGetHandle()) == 0,"Redirect failed");
                        try
                        {
                            Check((string)Registry.CurrentUser.GetValue("ProbeId") == name,"Isolation failed");
                            using (var settings = Registry.CurrentUser.CreateSubKey(@"Software\DuoType"))
                                Run(binary.GetType("CloudTerms",true),settings);
                        }
                        finally { Check(RegOverridePredefKey(HKCU,IntPtr.Zero) == 0,"Restore failed"); }
                    }
                }
                finally
                {
                    // This handle predates HKCU redirection. Only the unique probe tree is removed.
                    software.DeleteSubKeyTree(name,false);
                    using (var left = software.OpenSubKey(name)) Check(left == null,"Cleanup failed");
                    Console.WriteLine("Temporary registry removed");
                }
            }
            Console.WriteLine("PASS");
            return 0;
        }
        catch (Exception ex) { Console.Error.WriteLine(ex.ToString()); return 1; }
    }
}
