// Optional network smoke test. Do not publish a cache or access the personal dictionary.
using System;
using System.Reflection;
using System.IO;
class TermsTest {
    public static int Main(string[] args){
        try {
        string raw = args.Length==1 ? File.ReadAllText(args[0]) :
            (string)typeof(CloudTerms).GetMethod("Download",BindingFlags.NonPublic|BindingFlags.Static).Invoke(null,null);
        string version;
        var rows=CloudTerms.Parse(raw,out version);
        Console.WriteLine("Hot terms version {0}, pinyin keys {1}",version,rows.Count);
        return version.Length>0 && rows.Count>=300 ? 0 : 1;
        } catch(Exception ex) {
            Console.Error.WriteLine(ex.GetBaseException().Message);return 1;
        }
    }
}
