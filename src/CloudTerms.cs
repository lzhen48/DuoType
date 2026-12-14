using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Cache;
using System.Text;
using System.Threading;
using Microsoft.Win32;

internal static class CloudTerms
{
    // Desktop-only, polled by the open editor. Only the public Rime file is
    // fetched. No typing data, phrases, request parameters or credentials.
    const string Source = "https://raw.githubusercontent.com/alswl/rime-selected/master/selected.wangluoliuxingxinci.dict.yaml";
    const string Root = @"Software\DuoType";
    const int MaxBytes = 512 * 1024;
    const int MaxKeys = 16000;
    const string Unchanged = "原有词库未更改。";

    // Read only the version string and two-column UTF-8 data after the header.
    internal static Dictionary<string,string> Parse(string data, out string version)
    {
        version = "";
        var result = new Dictionary<string,string>(StringComparer.Ordinal);
        if (String.IsNullOrEmpty(data) || data.Length > MaxBytes ||
            Encoding.UTF8.GetByteCount(data) > MaxBytes) throw new InvalidDataException();
        bool body = false;
        using (var reader = new StringReader(data))
        {
            string line;
            while ((line = reader.ReadLine()) != null)
            {
                if (!body)
                {
                    line = line.Trim().TrimStart('\uFEFF');
                    if (line == "...") body = true;
                    if (line.StartsWith("version:", StringComparison.Ordinal))
                    {
                        string v = line.Substring(8).Trim().Trim('"', '\'');
                        DateTime date;
                        if (DateTime.TryParseExact(v, "yyyy.MM.dd", CultureInfo.InvariantCulture,
                            DateTimeStyles.None, out date)) version = v;
                    }
                    continue;
                }
                if (line.Length < 6 || line.Length > 92) continue;
                int tab = line.IndexOf('\t');
                if (tab < 2 || tab > 14 || line.LastIndexOf('\t') != tab) continue;
                string word = line.Substring(0, tab);
                bool valid = true;
                foreach (char c in word) if (c < '\u3400' || c > '\u9fff') valid = false;
                if (!valid) continue;
                string[] syllables = line.Substring(tab + 1).Split(' ');
                if (syllables.Length != word.Length) continue;
                foreach (string syllable in syllables)
                {
                    if (syllable.Length < 1 || syllable.Length > 6) valid = false;
                    foreach (char c in syllable) if (c < 'a' || c > 'z') valid = false;
                }
                if (!valid) continue;
                string key = String.Concat(syllables);
                if (key.Length > 64) continue;
                string existing;
                if (result.TryGetValue(key, out existing))
                {
                    string[] words = existing.Split(' ');
                    if (words.Length < 6 && Array.IndexOf(words, word) < 0)
                        result[key] = existing + " " + word;
                }
                else
                {
                    if (result.Count >= MaxKeys) throw new InvalidDataException();
                    result.Add(key, word);
                }
            }
        }
        return result;
    }

    // Keep policy independent of network and profile I/O for the offline tests.
    internal static bool IsDue(bool enabled, DateTime previous, DateTime now)
    {
        return enabled && (previous > now || now - previous >= TimeSpan.FromDays(1));
    }

    internal static Dictionary<string,string> Validate(string data, string oldVersion, int previousCount, out string version)
    {
        if (String.IsNullOrEmpty(data) || data.Length > MaxBytes || Encoding.UTF8.GetByteCount(data) > MaxBytes)
            throw new InvalidDataException();
        data = data.TrimStart('\uFEFF').Replace("\r\n", "\n");
        int end = data.IndexOf("\n...\n", StringComparison.Ordinal);
        if (end < 0 || end != data.LastIndexOf("\n...\n", StringComparison.Ordinal) ||
            data.Contains("\r") || data.Contains("\0") || !data.EndsWith("\n\t\n", StringComparison.Ordinal))
            throw new InvalidDataException();
        bool start = false, name = false;
        string value = null;
        foreach (string line in data.Substring(0, end).Split('\n'))
        {
            if (String.IsNullOrWhiteSpace(line) || line.StartsWith("#", StringComparison.Ordinal)) continue;
            if (!start)
            {
                if (line != "---") throw new InvalidDataException();
                start = true;
            }
            else if (line == "---") throw new InvalidDataException();
            else if (line.StartsWith("name:", StringComparison.Ordinal))
            {
                if (name || line != "name: selected.wangluoliuxingxinci") throw new InvalidDataException();
                name = true;
            }
            else if (line.StartsWith("version:", StringComparison.Ordinal))
            {
                if (value != null) throw new InvalidDataException();
                value = line.Substring(8).Trim(' ', '\t');
                if (value.Length == 12 && (value[0] == '"' || value[0] == '\'') && value[11] == value[0])
                    value = value.Substring(1, 10);
            }
        }
        var entries = Parse(data, out version);
        if (!name || version.Length == 0 || value != version || entries.Count < 3000 ||
            entries.Count * 4 < (long)previousCount * 3) throw new InvalidDataException();
        if (String.CompareOrdinal(version, oldVersion) < 0) throw new InvalidOperationException();
        return entries;
    }

    static string Download()
    {
        // HttpWebRequest captures the TLS configuration when it is created.
        SecurityProtocolType previous = ServicePointManager.SecurityProtocol;
        try
        {
            ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072;
            var request = (HttpWebRequest)WebRequest.Create(Source);
            request.Method = "GET";
            request.AllowAutoRedirect = false;
            request.UseDefaultCredentials = false;
            request.Credentials = null;
            request.CookieContainer = null;
            request.CachePolicy = new RequestCachePolicy(RequestCacheLevel.NoCacheNoStore);
            request.Timeout = 10000;
            request.ReadWriteTimeout = 5000;
            request.KeepAlive = false;
            using (var deadline = new Timer(delegate(object _) { request.Abort(); }, null, 15000, Timeout.Infinite))
            using (var response = (HttpWebResponse)request.GetResponse())
            {
                if (response.StatusCode != HttpStatusCode.OK || response.ResponseUri.AbsoluteUri != Source)
                    throw new WebException();
                if (response.ContentLength > MaxBytes) throw new InvalidDataException();
                using (var stream = response.GetResponseStream())
                using (var bytes = new MemoryStream())
                {
                    byte[] buffer = new byte[8192];
                    int n;
                    while ((n = stream.Read(buffer, 0, buffer.Length)) > 0)
                    {
                        if (bytes.Length + n > MaxBytes) throw new InvalidDataException();
                        bytes.Write(buffer, 0, n);
                    }
                    if (response.ContentLength >= 0 && response.ContentLength != bytes.Length)
                        throw new InvalidDataException();
                    return new UTF8Encoding(false, true).GetString(bytes.ToArray());
                }
            }
        }
        finally { ServicePointManager.SecurityProtocol = previous; }
    }

    static bool Enabled(RegistryKey root)
    {
        return root == null || Object.Equals(root.GetValue("AutoHot", 1), 1);
    }

    static DateTime Stamp(RegistryKey root, string key)
    {
        object v = root == null ? null : root.GetValue(key);
        long ticks = v is long ? (long)v : 0;
        return ticks > 0 && ticks <= DateTime.MaxValue.Ticks
            ? new DateTime(ticks, DateTimeKind.Utc) : DateTime.MinValue;
    }

    static int Active(RegistryKey root)
    {
        object value = root == null ? 0 : root.GetValue("HotSlot", 0);
        if (!(value is int) || (int)value < 0 || (int)value > 2) throw new InvalidDataException();
        return (int)value;
    }

    static string SlotName(int slot)
    {
        return slot == 1 ? "HotA" : "HotB";
    }

    static string CurrentVersion(RegistryKey root, int active)
    {
        if (active == 0) return "";
        string value = root.GetValue(SlotName(active) + "Version", root.GetValue("HotVersion", ""),
            RegistryValueOptions.DoNotExpandEnvironmentNames) as string;
        DateTime parsed;
        return DateTime.TryParseExact(value, "yyyy.MM.dd", CultureInfo.InvariantCulture,
            DateTimeStyles.None, out parsed) ? value : "";
    }

    public static string Status()
    {
        try
        {
            using (var root = Registry.CurrentUser.OpenSubKey(Root))
            {
                string mode = Enabled(root) ? "每天自动检查" : "已关闭自动更新";
                int active = Active(root);
                string version = CurrentVersion(root, active);
                string list = version != "" ? version : active != 0 ? "已缓存热词" : "尚未下载";
                if (root == null) return mode + " · " + list;
                string last = root.GetValue("HotLastStatus", "", RegistryValueOptions.DoNotExpandEnvironmentNames) as string;
                DateTime success = Stamp(root, "HotSuccessUtc");
                if (last == "checking") return mode + " · " + list +
                    (Stamp(root, "HotAttemptUtc") > DateTime.UtcNow.AddMinutes(-1) ? " · 正在检查" : " · 上次检查中断");
                if (last != null && last.Length > 0 && last != "ok" && last.Length <= 30)
                    return mode + " · " + list + " · " + last;
                if (success == DateTime.MinValue) return mode + " · " + list;
                return mode + " · " + list + " · 上次成功 " +
                    success.ToLocalTime().ToString("MM/dd HH:mm", CultureInfo.InvariantCulture);
            }
        }
        catch { return "暂时无法读取热词状态。"; }
    }

    static void Publish(RegistryKey root, int active, Dictionary<string,string> entries, string version)
    {
        int slot = active == 1 ? 2 : 1;
        string name = SlotName(slot);
        using (var cache = root.CreateSubKey(name))
        {
            foreach (string key in cache.GetValueNames())
                if (!entries.ContainsKey(key)) cache.DeleteValue(key, false);
            foreach (var pair in entries)
                cache.SetValue(pair.Key, pair.Value, RegistryValueKind.String);
            if (cache.ValueCount != entries.Count) throw new IOException();
            cache.Flush();
        }
        // The version belongs to the staged slot. A crash before the switch
        // cannot cause an incomplete download to displace the active cache.
        root.SetValue(name + "Version", version, RegistryValueKind.String);
        root.SetValue("HotSlot", slot, RegistryValueKind.DWord);
    }

    static string Failure(RegistryKey root, string message)
    {
        try { root.SetValue("HotLastStatus", message, RegistryValueKind.String); } catch { }
        return message + "。" + Unchanged;
    }

    static string Refresh(RegistryKey root, bool automatic)
    {
        bool saving = false;
        try
        {
            DateTime now = DateTime.UtcNow;
            DateTime previous = Stamp(root, "HotAttemptUtc");
            if (automatic && !IsDue(Enabled(root), previous, now)) return null;
            int active = Active(root);
            string oldVersion = CurrentVersion(root, active);
            int previousCount = 0;
            if (active != 0)
                using (var cache = root.OpenSubKey(SlotName(active)))
                    if (cache != null) previousCount = cache.ValueCount;

            // Record attempts before I/O, so offline starts do not retry on
            // every timer tick or app restart. The manual button always works.
            root.SetValue("HotAttemptUtc", now.Ticks, RegistryValueKind.QWord);
            root.SetValue("HotLastStatus", "checking", RegistryValueKind.String);
            string data = Download();
            string version;
            Dictionary<string,string> entries;
            try { entries = Validate(data, oldVersion, previousCount, out version); }
            catch (InvalidDataException) { return Failure(root, "热词文件不完整或格式已变"); }
            catch (InvalidOperationException) { return Failure(root, "已跳过较旧版本"); }
            if (automatic && !Enabled(root)) return Failure(root, "自动检查已取消");
            saving = true;
            Publish(root, active, entries, version);
            try
            {
                root.SetValue("HotVersion", version, RegistryValueKind.String);
                root.SetValue("HotSuccessUtc", DateTime.UtcNow.Ticks, RegistryValueKind.QWord);
                root.SetValue("HotLastStatus", "ok", RegistryValueKind.String);
            }
            catch { return "热词已更新 · " + version + " · 未能保存检查时间"; }
            return "热词已更新 · " + version + " · " + entries.Count + " 组拼音";
        }
        catch (InvalidDataException) { return Failure(root, "词库格式或大小不符合要求"); }
        catch (DecoderFallbackException) { return Failure(root, "词库编码无效"); }
        catch (WebException ex)
        {
            if (ex.Response != null) ex.Response.Close();
            if (ex.Status == WebExceptionStatus.Timeout || ex.Status == WebExceptionStatus.RequestCanceled)
                return Failure(root, "热词下载超时");
            return Failure(root, "下载失败，请检查网络");
        }
        catch (Exception) { return Failure(root, saving ? "无法保存热词" : "热词检查失败"); }
    }

    public static string Update() { return Run(false); }
    public static string UpdateIfDue() { return Run(true); }

    static string Run(bool automatic)
    {
        try
        {
            using (var mutex = new Mutex(false, @"Local\DuoType-HotTerms-Update"))
            {
                bool acquired;
                try { acquired = mutex.WaitOne(0); }
                catch (AbandonedMutexException) { acquired = true; }
                if (!acquired) return automatic ? null : "热词正在更新，请稍候。";
                try
                {
                    using (var root = Registry.CurrentUser.CreateSubKey(Root))
                        return Refresh(root, automatic);
                }
                finally { mutex.ReleaseMutex(); }
            }
        }
        catch (Exception) { return "无法读取热词设置，请稍后重试。"; }
    }
}
