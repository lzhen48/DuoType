using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Markup;
using Microsoft.Win32;

partial class DuoType {
 const string Root=@"Software\DuoType";
 const string Store=Root+@"\Phrases";
 const string Contexts=Root+@"\Contexts";
 const string Sample="Now i am typing in english, xianzaiwoxiangyongzhongwen";
 const string Profile="0x0804:{D449F62A-0332-4D13-A197-2A2A6A921B73}{1482455C-C59B-4211-805D-F2204D956CD1}";
 static string folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"DuoType");
 static string path=Path.Combine(folder,"DuoTypeIME.dll");
 static Assembly self=Assembly.GetExecutingAssembly();
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern IntPtr LoadLibraryEx(string file,IntPtr unused,uint flags);
 [DllImport("kernel32.dll")] static extern bool FreeLibrary(IntPtr lib);
 [DllImport("kernel32.dll",ExactSpelling=true)]static extern IntPtr GetProcAddress(IntPtr h,string name);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern bool MoveFileEx(string from,string to,uint flags);
 [DllImport("ole32.dll")] static extern int CoInitializeEx(IntPtr p,uint flags);
 [DllImport("ole32.dll")] static extern void CoUninitialize();
 [UnmanagedFunctionPointer(CallingConvention.StdCall)]delegate int Register();
 [UnmanagedFunctionPointer(CallingConvention.StdCall,CharSet=CharSet.Unicode)]delegate bool Layout(string profile,uint flags);
 [UnmanagedFunctionPointer(CallingConvention.Cdecl)]delegate int Size();
 [UnmanagedFunctionPointer(CallingConvention.Cdecl,CharSet=CharSet.Unicode)]
 delegate int Plan(byte[] state,[Out]byte[] next,string input,int key,int shift,[Out]StringBuilder result,int memory);
 [UnmanagedFunctionPointer(CallingConvention.Cdecl,CharSet=CharSet.Unicode)]
 delegate int Choices(string input,[Out]byte[] output,int memory,int force);
 [UnmanagedFunctionPointer(CallingConvention.Cdecl,CharSet=CharSet.Unicode)]
 delegate int SelectChoice(byte[] state,[Out]byte[] next,string input,int index,[Out]StringBuilder result,int memory);
 [UnmanagedFunctionPointer(CallingConvention.Cdecl)]delegate void Commit(byte[] state,byte[] next,int key);
 static T Fn<T>(IntPtr h,string name) where T:class{
  IntPtr ptr=GetProcAddress(h,name);if(ptr==IntPtr.Zero)throw new InvalidOperationException("Missing "+name);
  return Marshal.GetDelegateForFunctionPointer(ptr,typeof(T)) as T;
 }
 static IntPtr Load(string file){IntPtr h=LoadLibraryEx(file,IntPtr.Zero,0x800);if(h==IntPtr.Zero)throw new Win32Exception();return h;}
 static bool Enable(bool enable){
  var h=Load(Path.Combine(Environment.SystemDirectory,"input.dll"));
  try{return Fn<Layout>(h,"InstallLayoutOrTip")(Profile,enable?0u:1u);}finally{FreeLibrary(h);}
 }
 static byte[] Bytes(){
  using(var s=self.GetManifestResourceStream("keyboard"))using(var m=new MemoryStream()){s.CopyTo(m);return m.ToArray();}
 }
 static void Install(bool add){
  int co=CoInitializeEx(IntPtr.Zero,2);Marshal.ThrowExceptionForHR(co);
  try{
   byte[] bytes=Bytes();
   Directory.CreateDirectory(folder);
   if((File.GetAttributes(folder)&FileAttributes.ReparsePoint)!=0)throw new IOException("Unexpected installation directory.");
   if(add){using(var f=new FileStream(path,FileMode.CreateNew,FileAccess.Write,FileShare.None))f.Write(bytes,0,bytes.Length);}
   try{
    using(var f=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read)){
     using(var hash=SHA256.Create())if(!hash.ComputeHash(f).SequenceEqual(hash.ComputeHash(bytes)))throw new IOException("The existing keyboard differs from this version.");
     IntPtr h=Load(path);
     try {Marshal.ThrowExceptionForHR(Fn<Register>(h,add?"DllRegisterServer":"DllUnregisterServer")());}
     finally{FreeLibrary(h);}
    }
   }catch{if(add)File.Delete(path);throw;}
   if(!add){
    try{File.Delete(path);}catch(IOException){if(!MoveFileEx(path,null,4))throw new Win32Exception();return;}
    if(!Directory.EnumerateFileSystemEntries(folder).Any())Directory.Delete(folder);
   }
  }finally{CoUninitialize();}
 }

 Window main;
 TextBox box,py,zh,search;
 ListBox words;
 TextBlock tip,status,shortcuts;
 Button expand,setup;
 Border deck;
 Grid surface;
 UniformGrid candidates;
 Plan plan; Commit commit; byte[] state;
 Choices list; SelectChoice choose;
 readonly List<string> options=new List<string>();
 readonly string[] modeNames={"English","Names","Code","Fuzzy","Short","Correct","Learning","LearnLines","AutoHot"};
 System.Windows.Threading.DispatcherTimer hotTimer;
 bool updatingHot,closing;
 readonly string[] keyNames={"ToggleKey","NameKey","CodeKey","ConfirmKey","ExpandKey","CompleteKey"};
 readonly string[] keyLabels={"纯英文","人名优先","代码模式","确认候选","展开候选","补全词句"};
 readonly int[] defaults={117,118,115,32,9,120};
 readonly int[] keys=new int[6];
 readonly ComboBox[] keyInputs=new ComboBox[6];
 bool expanded,dismissed,writing,testing,syncing,inToken;
 int active,page,tokenEnd;
 string pageName="Editor";
 List<Row> rows=new List<Row>();
 const int PerPage=9,Capacity=27,MaxRows=5000;
 bool NumpadOnly{get{return Find<ComboBox>("NumpadOnly").SelectedIndex==1;}}
 static bool ValidValue(string s){
  return !String.IsNullOrWhiteSpace(s)&&s.Length<=80&&s.All(c=>
   (c>=32&&c<=126&&c!='|')||(c>=0x3400&&c<=0x9fff)||"！？：，。、；…（）“”【】《》—·".IndexOf(c)>=0);
 }
 T Find<T>(string name) where T:class{return (T)main.FindName(name);}
 void Run(Action fn){try{fn();}catch(Exception ex){status.Text=ex.Message;}}
 void On(string name,Action fn){Find<ButtonBase>(name).Click+=(s,e)=>Run(fn);}
 [System.Runtime.Serialization.DataContract]
 class Row {
  [System.Runtime.Serialization.DataMember(Name="key")]public string Key{get;set;}
  [System.Runtime.Serialization.DataMember(Name="value")]public string Value{get;set;}
  [System.Runtime.Serialization.DataMember(Name="kind")]public string Kind{get;set;}
  [System.Runtime.Serialization.DataMember(Name="count",IsRequired=true)]public int Count{get;set;}
  public string Uses{get{return Count+" 次";}}
  public string Label{get{return Kind=="P"?"已固定":Kind=="C"?"手动选择":"自动学习";}}
  public string Raw{get{return Count+"|"+Kind+"|"+Value;}}
  public bool Valid{
   get{return Key!=null&&Regex.IsMatch(Key,@"\A[a-z]{1,40}\z")&&ValidValue(Value)&&
    Count>=0&&Count<=999999&&(Kind=="P"||Kind=="C"||Kind=="A");}
  }
 }
 static string KeyName(int k){
  if(k==9)return "Tab";
  if(k==32)return "空格";
  if(k==13)return "回车";
  if(k==45)return "Insert";
  return "F"+(k-111);
 }
 static bool Allowed(int i,int k){return k>=112&&k<=123||i>=3&&(k==9||k==32||k==13||k==45);}
 class BindingOption {
  public int Code{get;set;}
  public override string ToString(){return KeyName(Code);}
 }
 void MakeKeys(){
  var panel=Find<UniformGrid>("KeyBindings");
  for(int i=0;i<6;i++){
   int index=i;var stack=new StackPanel{Margin=new Thickness(0,4,12,6)};
   stack.Children.Add(new TextBlock{Text=keyLabels[i],Style=(Style)main.FindResource("Field")});
   ComboBox c=new ComboBox{SelectedValuePath="Code"};
   System.Windows.Automation.AutomationProperties.SetName(c,keyLabels[i]);
   foreach(int k in new[]{32,9,13,45}.Concat(Enumerable.Range(112,12)))if(Allowed(i,k))c.Items.Add(new BindingOption{Code=k});
   keyInputs[i]=c;
   // SelectedValue can still be the previous value during SelectionChanged.
   c.SelectionChanged+=(s,e)=>{
    if(syncing||e.AddedItems.Count!=1)return;
    BindingOption selected=e.AddedItems[0] as BindingOption;
    if(selected!=null)Run(()=>SetShortcut(index,selected.Code));
   };
   stack.Children.Add(c);panel.Children.Add(stack);
  }
 }
 void SetShortcut(int i,int code){
  int other=Array.IndexOf(keys,code);
  if(other==i)return;
  if(other>=0&&!Allowed(other,keys[i])){
   status.Text="这个键已用于「"+keyLabels[other]+"」。请先修改该快捷键。";SyncKeys();return;
  }
  if(other>=0)keys[other]=keys[i];
  keys[i]=code;SaveKeys();status.Text=other<0?"快捷键已更新。":"已交换「"+keyLabels[i]+"」和「"+keyLabels[other]+"」的快捷键。";
 }
 void SaveKeys(){
  if(!testing)using(var db=Registry.CurrentUser.CreateSubKey(Root))for(int i=0;i<6;i++)db.SetValue(keyNames[i],keys[i],RegistryValueKind.DWord);
  SyncKeys();Preview();
 }
 void SyncKeys(){
  bool old=syncing;syncing=true;
  try{for(int i=0;i<6;i++)keyInputs[i].SelectedValue=keys[i];}
  finally{syncing=old;}
  ModeLabel();
 }
 bool IsOn(string name){return Find<CheckBox>(name).IsChecked==true;}
 void ModeLabel(){
  string[] labels={"纯英文","人名优先","代码模式"};
  for(int i=0;i<3;i++)Find<CheckBox>(modeNames[i]).Content=labels[i]+"  "+KeyName(keys[i]);
  Find<TextBlock>("ModeLabel").Text=IsOn("Code")?"代码模式  ·  本地处理":IsOn("English")?"纯英文  ·  本地处理":IsOn("Names")?"人名优先  ·  本地处理":"中英混输  ·  本地语言模型";
 }
 int Number(RegistryKey db,string name,int fallback){
  object v=db==null?null:db.GetValue(name);
  return v is int?(int)v:fallback;
 }
 void LoadPrefs(){
  syncing=true;
  try{
   using(var db=testing?null:Registry.CurrentUser.OpenSubKey(Root)){
    int[] def={0,0,0,1,1,1,0,0,1};
    for(int i=0;i<modeNames.Length;i++){
     string name=modeNames[i];int val=Number(db,name=="Learning"?"Paused":name,def[i]);
     Find<CheckBox>(name).IsChecked=name=="Learning"?val==0:val!=0;
    }
    int p=Number(db,"Punctuation",0);
    Find<ComboBox>("Punctuation").SelectedIndex=p>=0&&p<=2?p:0;
    Find<ComboBox>("NumpadOnly").SelectedIndex=Number(db,"NumpadOnly",0)==1?1:0;
    for(int i=0;i<6;i++)keys[i]=Number(db,keyNames[i],defaults[i]);
    if(keys.Distinct().Count()!=6||keys.Where((key,i)=>!Allowed(i,key)).Any())defaults.CopyTo(keys,0);
    SyncKeys();
   }
  }finally{syncing=false;}
 }
 void SaveMode(string name){
  bool on=IsOn(name);int n=on?1:0;
  if(!testing)using(var db=Registry.CurrentUser.CreateSubKey(Root))db.SetValue(name=="Learning"?"Paused":name,name=="Learning"?1-n:n,RegistryValueKind.DWord);
  if(name=="AutoHot"){ScheduleHot();return;}
  ModeLabel();Preview();
  status.Text=(name=="Learning"?(on?"已开启选词学习。":"已暂停学习，已保存的词条仍可使用。"):
   name=="LearnLines"?(on?"已允许试打区学习混合句。请勿输入密码或私人信息。":"混合句学习已关闭。"):"设置已更新。");
 }
 void Navigate(string to){
  pageName=to;
  foreach(string p in new[]{"Editor","Memory","Settings"}){
   Find<Border>(p+"Page").Visibility=p==to?Visibility.Visible:Visibility.Collapsed;
   Find<Button>(p+"Tab").Tag=p==to?"selected":"";
  }
  if(to=="Editor"){box.Focus();Preview();status.Text="试打区 · 输入内容在本机处理。";}
  if(to=="Memory"){Refresh();status.Text="词库导出为明文 JSON 文件。上下文偏好仅保存在本机，不随词库导出。";}
  if(to=="Settings"){LoadPrefs();ScheduleHot();status.Text="设置自动保存。模式快捷键在试打区内使用。";}
 }
 void Filter(){
  string q=search.Text.Trim();
  var found=rows.Where(r=>r.Key.IndexOf(q,StringComparison.OrdinalIgnoreCase)>=0||r.Value.IndexOf(q,StringComparison.OrdinalIgnoreCase)>=0).OrderByDescending(r=>r.Count).ThenBy(r=>r.Key).ToArray();
  words.ItemsSource=found;
  Find<TextBlock>("MemoryTitle").Text="个人词库  ·  "+rows.Count;
  var empty=Find<TextBlock>("Empty");empty.Visibility=found.Length==0?Visibility.Visible:Visibility.Collapsed;
  empty.Text=q==""?"在试打区选词，或在下方添加常用词。":"没有匹配的词条。";
 }
 void Refresh(){
  if(!testing){
   rows.Clear();
   using(var db=Registry.CurrentUser.OpenSubKey(Store)){
    if(db!=null)foreach(var k in db.GetValueNames()){
     string s=db.GetValue(k,null,RegistryValueOptions.DoNotExpandEnvironmentNames) as string;if(s==null)continue;
     var a=s.Split('|');int count;
     if(a.Length!=3||!Int32.TryParse(a[0],out count))continue;
     var r=new Row{Key=k,Value=a[2],Count=count,Kind=a[1]};
     if(r.Valid)rows.Add(r);
    }
   }
  }
  Filter();setup.Content=!testing&&File.Exists(path)?"移除键盘":"安装键盘";
 }
 void StoreRow(Row r){
  if(!r.Valid)throw new ArgumentException("缩写须为 1–40 个英文字母。词句限 80 个字符，支持汉字、半角英文、数字及常用标点，不支持竖线。");
  if(rows.Count>=MaxRows&&!rows.Any(e=>e.Key==r.Key))throw new InvalidOperationException("词库已满 5000 条。请先删除部分词条。");
  if(!testing)using(var db=Registry.CurrentUser.CreateSubKey(Store)){
   if(db.ValueCount>=MaxRows&&db.GetValue(r.Key)==null)throw new InvalidOperationException("词库已满 5000 条。请先删除部分词条。");
   db.SetValue(r.Key,r.Raw);
  }
  rows.RemoveAll(e=>e.Key==r.Key);rows.Add(r);
 }
 void SaveRow(){
  string k=py.Text.Trim().ToLowerInvariant(),v=zh.Text.Trim();
  var old=rows.FirstOrDefault(r=>r.Key==k);
  if(old!=null&&old.Value!=v&&MessageBox.Show(main,"用新词句替换「"+old.Value+"」？","DuoType",MessageBoxButton.YesNo)!=MessageBoxResult.Yes)return;
  StoreRow(new Row{Key=k,Value=v,Kind="P",Count=old!=null&&old.Value==v?old.Count:0});
  Refresh();search.Clear();py.Clear();zh.Clear();status.Text="已保存  "+k+" → "+v;
 }
 void DeleteRow(){
  string k=py.Text.Trim().ToLowerInvariant();var row=rows.FirstOrDefault(r=>r.Key==k);
  if(row==null){status.Text="请先选择要删除的词条。";return;}
  if(MessageBox.Show(main,"删除「"+row.Value+"」及对应的上下文偏好？","DuoType",MessageBoxButton.YesNo)!=MessageBoxResult.Yes)return;
  using(var ctx=Registry.CurrentUser.OpenSubKey(Contexts,true))if(ctx!=null)ctx.DeleteValue(k,false);
  using(var db=Registry.CurrentUser.OpenSubKey(Store,true))if(db!=null)db.DeleteValue(k,false);
  Refresh();py.Clear();zh.Clear();status.Text="已删除 "+k;
 }
 static byte[] Serialize(IEnumerable<Row> data){
  var all=data.ToArray();
  if(all.Length>MaxRows||all.Any(r=>r==null||!r.Valid))throw new InvalidDataException("词库最多支持 5000 条有效词句。");
  var serializer=new System.Runtime.Serialization.Json.DataContractJsonSerializer(typeof(Row[]));
  using(var stream=new MemoryStream()){serializer.WriteObject(stream,all);return stream.ToArray();}
 }
 static Row[] Deserialize(byte[] bytes){
  if(bytes==null||bytes.Length>4*1024*1024)throw new InvalidDataException("请选择 4 MB 以内的词库。");
  int first=bytes.Length>=3&&bytes[0]==0xef&&bytes[1]==0xbb&&bytes[2]==0xbf?3:0;
  int last=bytes.Length-1;
  while(first<=last&&" \r\n\t".IndexOf((char)bytes[first])>=0)first++;
  while(last>=first&&" \r\n\t".IndexOf((char)bytes[last])>=0)last--;
  if(first>=last||bytes[first]!='['||bytes[last]!=']')throw new InvalidDataException("请选择 UTF-8 编码的 JSON 词条数组。");
  var serializer=new System.Runtime.Serialization.Json.DataContractJsonSerializer(typeof(Row[]));
  Row[] result;
  try{
   using(var stream=new MemoryStream(bytes,first,last-first+1,false))result=serializer.ReadObject(stream)as Row[];
  }catch(System.Runtime.Serialization.SerializationException ex){
   throw new InvalidDataException("词库格式有误。每条记录都需要 key、value、kind 和 count。",ex);
  }
  if(result==null||result.Length>MaxRows||result.Any(r=>r==null||!r.Valid)||result.Select(r=>r.Key).Distinct().Count()!=result.Length)throw new InvalidDataException("请检查词条格式、字符和重复缩写。最多支持 5000 条词句。");
  return result;
 }
 void Export(){
  Refresh();var d=new SaveFileDialog{Filter="DuoType 词库 (*.json)|*.json",DefaultExt=".json",FileName="DuoType-"+DateTime.Now.ToString("yyyyMMdd")+".json"};
  if(d.ShowDialog(main)!=true)return;
  File.WriteAllBytes(d.FileName,Serialize(rows));status.Text="已导出 "+rows.Count+" 条词句。";
 }
 void Import(){
  var d=new OpenFileDialog{Filter="DuoType 词库 (*.json)|*.json",CheckFileExists=true};
  if(d.ShowDialog(main)!=true)return;
  if(new FileInfo(d.FileName).Length>4*1024*1024)throw new IOException("请选择 4 MB 以内的词库。");
  var incoming=Deserialize(File.ReadAllBytes(d.FileName));Refresh();
  var used=rows.ToDictionary(r=>r.Key);
  var allKeys=new HashSet<string>(used.Keys,StringComparer.OrdinalIgnoreCase);
  using(var db=Registry.CurrentUser.OpenSubKey(Store))if(db!=null)allKeys.UnionWith(db.GetValueNames());
  allKeys.UnionWith(incoming.Select(r=>r.Key));
  if(allKeys.Count>MaxRows)throw new InvalidDataException("合并后超过 5000 条，未导入。请先减少词条数量。");
  int conflicts=incoming.Count(r=>used.ContainsKey(r.Key)&&used[r.Key].Value!=r.Value);
  bool overwrite=false;
  if(conflicts>0){
   var answer=MessageBox.Show(main,conflicts+" 个缩写与本机词条冲突。选「是」覆盖，选「否」保留本机词条，或取消导入。","导入词库",MessageBoxButton.YesNoCancel,MessageBoxImage.Question,MessageBoxResult.No);
   if(answer==MessageBoxResult.Cancel)return;overwrite=answer==MessageBoxResult.Yes;
  }
  int imported=0;
  foreach(Row r in incoming){
   Row old;
   if(used.TryGetValue(r.Key,out old)){
    if(old.Value!=r.Value&&!overwrite)continue;
    if(old.Value==r.Value){r.Count=Math.Max(r.Count,old.Count);if(old.Kind=="P")r.Kind="P";}
   }
   StoreRow(r);imported++;
  }
  Refresh();search.Clear();status.Text="已导入 "+imported+" 条，跳过 "+(incoming.Length-imported)+" 条。";
 }
 static readonly int[] pinyinStarts={-20319,-20284,-19776,-19219,-18711,-18527,-18240,-17923,-17418,-16475,-16213,-15641,-15166,-14923,-14915,-14631,-14150,-14091,-13319,-12839,-12557,-11848,-11056};
 static string Initials(string s){
  var result=new StringBuilder();bool latin=false;
  var gb=Encoding.GetEncoding(936);
  foreach(char ch in s){
   if(ch>='a'&&ch<='z'||ch>='A'&&ch<='Z'){if(!latin)result.Append(Char.ToLowerInvariant(ch));latin=true;continue;}
   latin=false;
   if(ch<'一'||ch>'鿿')continue;
   byte[] b=gb.GetBytes(ch.ToString());if(b.Length!=2)continue;
   int code=b[0]*256+b[1]-65536;
   if(code> -10247)continue;
   for(int i=pinyinStarts.Length-1;i>=0;i--)if(code>=pinyinStarts[i]){result.Append("abcdefghjklmnopqrstwxyz"[i]);break;}
  }
  string key=result.ToString();return key.Length>40?key.Substring(0,40):key;
 }
 string CurrentLine(){
  if(box.SelectionLength>0)return box.SelectedText.Trim();
  string s=box.Text;int pos=box.CaretIndex;
  int a=pos==0?0:s.LastIndexOf('\n',pos-1)+1,b=s.IndexOf('\n',pos);
  return s.Substring(a,(b<0?s.Length:b)-a).Trim();
 }
 void Remember(){
  string line=CurrentLine();
  if(!ValidValue(line)){status.Text="请输入 1–80 个字符的单行词句，仅支持汉字、半角英文、数字及常用标点。";return;}
  Navigate("Memory");search.Clear();words.SelectedIndex=-1;zh.Text=line;py.Text=Initials(line);py.Focus();py.SelectAll();
  status.Text="可以修改自动生成的缩写，点击「保存」后生效。";
 }
 void LearnLine(){
  if(!IsOn("LearnLines")||!IsOn("Learning")||IsOn("Code")||IsOn("English")||box.SelectionLength!=0)return;
  if(box.CaretIndex<box.Text.Length&&box.Text[box.CaretIndex]!='\r'&&box.Text[box.CaretIndex]!='\n')return;
  string line=CurrentLine();
  if(!ValidValue(line)||!Regex.IsMatch(line,"[一-鿿]")||!Regex.IsMatch(line,"[a-zA-Z]")||Regex.IsMatch(line,@"[|@\p{C}]|://|\d{6}|密码|password|token|api[_ -]?key",RegexOptions.IgnoreCase))return;
  string key=Initials(line);if(key.Length<2)return;
  Refresh();
  var prior=rows.FirstOrDefault(r=>r.Key==key);
  if(prior!=null&&prior.Value!=line){status.Text="缩写 "+key+" 已有其他词条。可用「记住本行」指定新缩写。";return;}
  if(prior==null&&rows.Count>=MaxRows)return;
  StoreRow(new Row{Key=key,Value=line,Count=prior==null?1:Math.Min(999999,prior.Count+1),Kind=prior==null?"A":prior.Kind});
  status.Text="已学习 "+key+" → "+line;
 }
 void ClearState(){Array.Clear(state,0,state.Length);}
 static bool PinyinChar(char c){return c>='a'&&c<='z'||c=='\'';}
 int End(){
  int p=box.CaretIndex;
  if(inToken&&box.SelectionLength==0){
   string text=box.Text;
   while(p<text.Length&&PinyinChar(text[p]))p++;
  }
  return p;
 }
 string Before(){int p=End();return box.Text.Substring(Math.Max(0,p-256),Math.Min(256,p));}
 bool Slide(int delta){
  if(box.SelectionLength!=0)return false;
  int p=box.CaretIndex;string text=box.Text;
  if(delta<0&&(p==0||!PinyinChar(text[p-1])))return false;
  if(delta>0&&(p>=text.Length||!PinyinChar(text[p])))return false;
  writing=true;try{box.CaretIndex=p+delta;inToken=true;}finally{writing=false;}
  Preview();return true;
 }
 void Position(){
  if(pageName!="Editor"||deck.Visibility!=Visibility.Visible||!main.IsLoaded||!box.IsKeyboardFocused)return;
  double w=surface.ActualWidth,h=surface.ActualHeight;
  if(w<40||h<40)return;
  Rect caret=box.GetRectFromCharacterIndex(Math.Min(box.Text.Length,box.CaretIndex));
  if(caret.IsEmpty||caret.Top>h||caret.Bottom<0){deck.Opacity=0;deck.IsHitTestVisible=false;return;}
  deck.Opacity=1;deck.IsHitTestVisible=true;
  int count=Math.Min(expanded?PerPage:3,options.Count-page*PerPage);
  int longest=options.Skip(page*PerPage).Take(count).Select(v=>v.Length).DefaultIfEmpty(1).Max();
  deck.Width=Math.Min(w-22,Math.Max(320,Math.Min(3,Math.Max(1,count))*Math.Max(112,Math.Min(270,18*longest+54))+16));
  deck.Measure(new System.Windows.Size(deck.Width,Double.PositiveInfinity));
  double height=deck.DesiredSize.Height;
  double x=Math.Max(6,Math.Min(caret.Left-3,w-deck.Width-17)),y=caret.Bottom+8;
  if(y+height>h-5&&caret.Top>h-caret.Bottom)y=caret.Top-height-8;
  Canvas.SetLeft(deck,Math.Round(x));Canvas.SetTop(deck,Math.Round(Math.Max(5,Math.Min(h-height-5,y))));
 }
 void RenderChoices(string message){
  candidates.Children.Clear();
  bool visible=options.Count>0;
  deck.Visibility=visible&&(testing||box.IsKeyboardFocused)&&pageName=="Editor"?Visibility.Visible:Visibility.Collapsed;
  expand.Content=!visible?"查词":expanded?"收起":"展开";
  expand.ToolTip=visible?"显示或收起候选词":"将光标前的英文按拼音查询";
  int pages=(options.Count+8)/9;
  Find<StackPanel>("Pages").Visibility=pages>1?Visibility.Visible:Visibility.Collapsed;
  Find<TextBlock>("PageCount").Text=(page+1)+" / "+pages;
  Find<Button>("Previous").IsEnabled=page>0;Find<Button>("Next").IsEnabled=page+1<pages;
  shortcuts.Text=!visible?"Shift + 空格保留原文      "+KeyName(keys[5])+" 补全      退格撤销转换":
    "方向键"+(expanded?"移动":"展开")+"      "+(NumpadOnly?"小键盘 ":"")+"1–9 选词      "+KeyName(keys[3])+"确认      − / + 翻页      Alt + ← / → 修改拼音      Esc 关闭";
  if(!visible){tip.Text=message;return;}
  tip.Text="当前候选   "+options[active];tip.ToolTip=tip.Text;
  Find<TextBlock>("Caption").Text=(expanded?"方向键移动":"方向键展开")+"   ·   "+(NumpadOnly?"小键盘 ":"")+"1–9 选词";
  int first=page*PerPage,total=Math.Min(expanded?PerPage:3,options.Count-first);
  candidates.Columns=Math.Min(3,total);
  for(int i=0;i<total;i++){
   int index=first+i;
   var button=new Button{Style=(Style)main.FindResource("Candidate"),Tag=index==active?"selected":"",ToolTip=options[index]};
   var content=new DockPanel();
   content.Children.Add(new TextBlock{Text=(i+1).ToString(),FontFamily=new System.Windows.Media.FontFamily("Segoe UI"),FontSize=13,Opacity=0.8,Margin=new Thickness(0,0,9,0),VerticalAlignment=VerticalAlignment.Center});
   content.Children.Add(new TextBlock{Text=options[index],FontSize=17,FontWeight=FontWeights.Normal,TextTrimming=TextTrimming.CharacterEllipsis,VerticalAlignment=VerticalAlignment.Center});
   button.Content=content;
   System.Windows.Automation.AutomationProperties.SetName(button,(i+1)+" "+options[index]);
   button.Click+=(s,e)=>Run(()=>{box.Focus();Pick(index);});
   candidates.Children.Add(button);
  }
  Position();
 }
 void CloseChoices(string message,bool cancel){
  options.Clear();expanded=false;dismissed=cancel;active=0;page=0;tip.ToolTip=null;RenderChoices(message);
 }
 void Preview(bool force=false){
  if(writing||pageName!="Editor")return;
  ClearState();options.Clear();active=page=0;expanded=force;dismissed=false;
  tokenEnd=End();
  bool suppress=IsOn("English")||IsOn("Code");
  if(box.SelectionLength==0&&!suppress){
   byte[] buffer=new byte[Capacity*100*2];
   int count=list(Before(),buffer,testing?0:1,force?1:0);
   for(int i=0;i<count&&i<Capacity;i++)options.Add(Encoding.Unicode.GetString(buffer,i*200,200).Split('\0')[0]);
  }
  tip.ToolTip=null;
  RenderChoices(suppress?"当前模式保留原文。":force?"没有匹配的拼音。":"输入 huiyi，按 2 选择「回忆」。");
 }
 bool Pick(int index){
  if(index<0||index>=options.Count||tokenEnd!=End())return false;
  return Apply(119,0,index);
 }
 bool Turn(int d){
  int next=page+d;if(next<0||next*PerPage>=options.Count)return false;
  expanded=true;page=next;active=page*PerPage;RenderChoices("");return true;
 }
 void ToggleDeck(){
  box.Focus();if(options.Count==0)Preview(true);
  else{expanded=!expanded;active=page=0;RenderChoices("");}
 }
 bool Handle(int k,bool shift){
  if(!shift)for(int i=0;i<3;i++)if(k==keys[i]){
    var c=Find<CheckBox>(modeNames[i]);c.IsChecked=!(c.IsChecked==true);
    SaveMode(modeNames[i]);return true;
  }
  if(IsOn("Code")||IsOn("English"))return false;
  if(!shift&&k==keys[5]&&!dismissed&&Apply(120,0))return true;
  if(options.Count>0){
   if(k==187||!shift&&(k==34||k==107||k==189||k==33||k==109)){
    if(options.Count>9){Turn(k==189||k==33||k==109?-1:1);return true;}
   }
   if(!shift){
    if(k==27){CloseChoices("已保留原文",true);return true;}
    if(k==keys[4]){ToggleDeck();return true;}
    if(k>=37&&k<=40){
     if(!expanded)expanded=true;
     else{
      int delta=k==37?-1:k==39?1:k==38?-3:3;
      int next=active+delta;
      if(next>=page*PerPage&&next<Math.Min((page+1)*PerPage,options.Count))active=next;
     }
     RenderChoices("");return true;
    }
    if((!NumpadOnly&&k>=49&&k<=57)||(k>=97&&k<=105))return Pick(page*PerPage+(k>=97?k-97:k-49));
    if(k==keys[3]){
     if(!expanded&&active==0)return Apply(32,0);
     return Pick(active);
    }
    if(k==13&&keys[5]!=13&&keys[4]!=13)return Pick(active);
   }
  }
  if(k==13&&!shift){LearnLine();return false;}
  if(dismissed)return false;
  if(k==32&&!shift&&options.Count==0)return Apply(32,0);
  if(k==8||k==49&&shift||k==188||k==190||k==186||k==191||k==222)
   return Apply(k,shift?1:0);
  return false;
 }
 bool Apply(int key,int shift,int choice=-1){
  if(box.SelectionLength!=0)return false;
  var next=new byte[state.Length];var text=new StringBuilder(320);
  string before=Before();
  int n=choice<0?plan(state,next,before,key,shift,text,testing?0:1):choose(state,next,before,choice,text,testing?0:1);
  // A newly downloaded term can change the ranking while the list is open.
  if(choice>=0&&(n<=0||choice>=options.Count||options[choice]!=text.ToString())){
   Preview();return true;
  }
  if(n<=0||n>before.Length)return false;
  int start=End()-n;
  writing=true;
  try{
   box.Select(start,n);box.SelectedText=text.ToString();box.Select(start+text.Length,0);
   if(!testing)commit(state,next,key);
   state=next;inToken=false;
  }finally{writing=false;}
  if(key==8)Preview();else CloseChoices("已输入「"+text.ToString()+"」    退格撤销",false);
  return true;
 }
 void Replace(string s){
  writing=true;inToken=false;
  try{box.Text=s;box.Focus();box.CaretIndex=s.Length;}finally{writing=false;}
  Preview();
 }
 void Setup(){
  bool add=!File.Exists(path);
  string msg=add?"将 DuoType 加入 Windows + 空格键盘列表？这是未签名的 64 位实验输入法，现有键盘会保留。":"请先切换到其他键盘。确定移除 DuoType 输入法？个人词库会保留。";
  if(MessageBox.Show(main,msg,"DuoType",MessageBoxButton.YesNo,MessageBoxImage.Question)!=MessageBoxResult.Yes)return;
  var p=Process.Start(new ProcessStartInfo(self.Location,add?"--register":"--remove"){Verb="runas",UseShellExecute=true});
  p.WaitForExit();if(p.ExitCode!=0){status.Text="Windows 未能完成操作。";Refresh();return;}
  bool updated=Enable(add);Refresh();
  status.Text=add?(updated?"按 Windows + 空格，选择 DuoType 中英。":"已注册，请在 Windows 简体中文键盘选项中添加 DuoType。"):
   (File.Exists(path)?"已移除。重启 Windows 后将释放键盘文件。":"键盘已移除。");
 }
 void ScheduleHot(){
  if(testing||closing||hotTimer==null)return;
  if(IsOn("AutoHot")){
   if(hotTimer.IsEnabled)return;
   hotTimer.Start();CheckHot(false);
  }else{
   hotTimer.Stop();CheckHot(false);
  }
 }
 async void CheckHot(bool manual){
  if(testing||closing||updatingHot||!main.IsLoaded)return;
  bool check=IsOn("AutoHot");
  updatingHot=true;
  var button=Find<Button>("Update");
  var result=Find<TextBlock>("HotResult");
  var info=Find<TextBlock>("HotStatus");
  button.IsEnabled=false;
  button.Content=manual?"更新中…":check?"检查中…":"更新热词";
  try{
   string message=await System.Threading.Tasks.Task.Run(()=>
      manual?CloudTerms.Update():check?CloudTerms.UpdateIfDue():null);
   if(closing)return;
   string detail=await System.Threading.Tasks.Task.Run(()=>CloudTerms.Status());
   if(closing)return;
   info.Text=String.IsNullOrWhiteSpace(detail)?"内置词库可用":detail;
   if(!String.IsNullOrWhiteSpace(message)){
    result.Text=message;result.Visibility=message==info.Text?Visibility.Collapsed:Visibility.Visible;
   }
  }catch(Exception){
   if(!closing){result.Text="暂时无法检查热词更新，仍可使用离线词库。";result.Visibility=Visibility.Visible;}
  }finally{
   updatingHot=false;
   if(!closing){button.IsEnabled=true;button.Content="更新热词";}
  }
 }
 void Bind(IntPtr h,bool test){
  testing=test;plan=Fn<Plan>(h,"PlanEdit");commit=Fn<Commit>(h,"CommitEdit");state=new byte[Fn<Size>(h,"StateBytes")()];
  list=Fn<Choices>(h,"ListChoices");choose=Fn<SelectChoice>(h,"PlanChoice");
  using(var s=self.GetManifestResourceStream("ui"))main=(Window)XamlReader.Load(s);
  box=Find<TextBox>("Editor");py=Find<TextBox>("Pinyin");zh=Find<TextBox>("Hanzi");search=Find<TextBox>("Search");
  words=Find<ListBox>("Words");status=Find<TextBlock>("Status");tip=Find<TextBlock>("Tip");setup=Find<Button>("Setup");
  candidates=Find<UniformGrid>("Candidates");expand=Find<Button>("Expand");shortcuts=Find<TextBlock>("Shortcuts");deck=Find<Border>("Deck");surface=Find<Grid>("Surface");
  MakeKeys();LoadPrefs();
  foreach(string name in modeNames){string item=name;On(item,()=>SaveMode(item));}
  foreach(string p in new[]{"Editor","Memory","Settings"}){string name=p;On(name+"Tab",()=>Navigate(name));}
  var numberMode=Find<ComboBox>("NumpadOnly");
  numberMode.SelectionChanged+=(s,e)=>{if(!syncing&&!testing)Run(()=>{
   using(var db=Registry.CurrentUser.CreateSubKey(Root))db.SetValue("NumpadOnly",NumpadOnly?1:0,RegistryValueKind.DWord);
   status.Text="数字选词方式已更新。";
  });};
  On("ResetKeys",()=>{defaults.CopyTo(keys,0);numberMode.SelectedIndex=0;SaveKeys();status.Text="已恢复默认快捷键。";});
  var punct=Find<ComboBox>("Punctuation");
  punct.SelectionChanged+=(s,e)=>{if(!syncing&&!testing)Run(()=>{
   using(var db=Registry.CurrentUser.CreateSubKey(Root))db.SetValue("Punctuation",punct.SelectedIndex,RegistryValueKind.DWord);
   status.Text="标点模式已更新。";
  });};
  box.PreviewKeyDown+=(s,e)=>{
   Key key=e.Key==Key.System?e.SystemKey:e.Key;
   if(key==Key.LeftShift||key==Key.RightShift||key==Key.LeftAlt||key==Key.RightAlt)return;
   if(Keyboard.Modifiers==ModifierKeys.Alt&&(key==Key.Left||key==Key.Right)){e.Handled=Slide(key==Key.Left?-1:1);return;}
   if((Keyboard.Modifiers&~ModifierKeys.Shift)!=0){inToken=false;ClearState();return;}
   int k=KeyInterop.VirtualKeyFromKey(key);
   if(e.IsRepeat&&(k==keys[0]||k==keys[1]||k==keys[2])){e.Handled=true;return;}
   Run(()=>e.Handled=Handle(k,Keyboard.Modifiers==ModifierKeys.Shift));
   if(!e.Handled){ClearState();if(k==32||k>=35&&k<=40||k==13||k==9)inToken=false;}
  };
  box.PreviewMouseDown+=(s,e)=>{inToken=false;};
  box.SelectionChanged+=(s,e)=>Preview();box.TextChanged+=(s,e)=>Preview();
  box.GotKeyboardFocus+=(s,e)=>{if(options.Count>0)RenderChoices("");};
  box.LostKeyboardFocus+=(s,e)=>deck.Visibility=Visibility.Collapsed;
  surface.SizeChanged+=(s,e)=>Position();
  box.AddHandler(ScrollViewer.ScrollChangedEvent,new ScrollChangedEventHandler((s,e)=>Position()));
  On("Expand",ToggleDeck);On("Previous",()=>Turn(-1));On("Next",()=>Turn(1));
  On("Clear",()=>Replace(""));On("Example",()=>Replace(Sample));
  foreach(string name in new[]{"Example2","Example3","Example4","Example5"}){var button=Find<Button>(name);On(name,()=>Replace(button.Content.ToString()));}
  On("Copy",()=>{if(box.Text.Length>0){Clipboard.SetText(box.Text);status.Text="已复制。";}});On("Setup",Setup);
  On("Remember",Remember);On("Save",SaveRow);On("Delete",DeleteRow);On("Import",Import);On("Export",Export);
  On("Update",()=>CheckHot(true));
  search.TextChanged+=(s,e)=>Filter();
  words.SelectionChanged+=(s,e)=>{var r=words.SelectedItem as Row;if(r!=null){py.Text=r.Key;zh.Text=r.Value;}};
  On("Forget",()=>{
   if(MessageBox.Show(main,"永久删除所有学习记录、上下文偏好与手动保存的词条？","清空个人词库",MessageBoxButton.YesNo,MessageBoxImage.Warning,MessageBoxResult.No)!=MessageBoxResult.Yes)return;
   Registry.CurrentUser.DeleteSubKeyTree(Contexts,false);
   Registry.CurrentUser.DeleteSubKeyTree(Store,false);Refresh();py.Clear();zh.Clear();status.Text="个人词库已清空。";
  });
  main.Activated+=(s,e)=>{if(pageName=="Memory")Run(Refresh);};
  main.Loaded+=(s,e)=>{
   Replace(Sample);if(File.Exists(path))status.Text="按 Windows + 空格，选择 DuoType 中英。";
   if(testing||hotTimer!=null)return;
   hotTimer=new System.Windows.Threading.DispatcherTimer(System.Windows.Threading.DispatcherPriority.Background);
   hotTimer.Interval=TimeSpan.FromHours(1);
   hotTimer.Tick+=(sender,args)=>CheckHot(false);
   ScheduleHot();
  };
  main.Closed+=(s,e)=>{closing=true;if(hotTimer!=null)hotTimer.Stop();};
  Refresh();
 }
 [STAThread] static int Main(string[] args){
  bool test=args.Length==1&&args[0]=="--test";
  try{
   if(args.Length==1&&(args[0]=="--register"||args[0]=="--remove")){
    if(!new System.Security.Principal.WindowsPrincipal(System.Security.Principal.WindowsIdentity.GetCurrent()).IsInRole(System.Security.Principal.WindowsBuiltInRole.Administrator))return 1;
    Install(args[0]=="--register");return 0;
   }
   string dir=Path.Combine(Path.GetTempPath(),"DuoType-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(dir);
   string file=Path.Combine(dir,"DuoType.dll");File.WriteAllBytes(file,Bytes());
   IntPtr h=Load(file);
   try{
    var app=new Application();var duo=new DuoType();duo.Bind(h,test);
    if(test){
     duo.Replace(Sample);
     if(!duo.Apply(32,0)||duo.box.Text!="Now i am typing in english, 现在我想用中文")throw new Exception("Conversion failed: "+duo.box.Text);
     if(!duo.Apply(8,0)||duo.box.Text!=Sample)throw new Exception("Undo failed");
     duo.Replace("nihaoo");if(!duo.Apply(32,0)||duo.box.Text!="你好")throw new Exception("Typo failed");
     duo.Replace("huiyi");
     if(duo.candidates.Children.Count!=3||!duo.Handle(50,false)||duo.box.Text!="回忆")throw new Exception("Direct selection failed");
     if(!duo.Handle(8,false)||duo.box.Text!="huiyi"||duo.options.Count<2)throw new Exception("Selection undo failed");
     if(!duo.Handle(40,false)||!duo.expanded||duo.active!=0||!duo.Handle(39,false)||duo.active!=1||!duo.Handle(13,false)||duo.box.Text!="回忆")throw new Exception("Keyboard navigation failed");
     duo.Replace("shi");
     if(!duo.Handle(39,false)||duo.candidates.Children.Count!=9)throw new Exception("Expanded list failed");
     duo.main.Measure(new System.Windows.Size(778,680));duo.main.Arrange(new Rect(0,0,778,680));
     string ninth=duo.options[8];
     if(!duo.Handle(57,false)||duo.box.Text!=ninth)throw new Exception("Ninth choice failed");
     duo.Replace("shi");
     if(!duo.Handle(40,false)||!duo.Handle(40,false)||duo.active!=3||!duo.Handle(38,false)||duo.active!=0||!duo.Handle(39,false)||!duo.Handle(37,false)||duo.active!=0)throw new Exception("Grid movement failed");
     if(!duo.Handle(27,false)||duo.Handle(49,false)||duo.Handle(32,false)||duo.box.Text!="shi")throw new Exception("Escape failed");
     duo.Replace("hello");
     if(duo.Handle(40,false)||duo.Handle(49,false)||duo.Handle(32,false))throw new Exception("English key handling failed");
     duo.Replace("Can you help me");
     if(duo.Handle(32,false)||duo.box.Text!="Can you help me")throw new Exception("English phrase changed");
     const string joined="let's confirmshijian";
     duo.Replace(joined);
     if(!duo.Handle(32,false)||duo.box.Text!="let's confirm时间")throw new Exception("Joined English and Pinyin failed: "+duo.box.Text);
     if(!duo.Handle(8,false)||duo.box.Text!=joined||duo.options.Count<2)throw new Exception("Joined input undo failed");
     string second=duo.options[1];
     string secondOutput="let's "+(second.StartsWith("confirm",StringComparison.Ordinal)?second:"confirm"+second);
     if(!duo.Handle(50,false)||duo.box.Text!=secondOutput)throw new Exception("Joined input second candidate failed: "+duo.box.Text);
     if(!duo.Handle(8,false)||duo.box.Text!=joined)throw new Exception("Joined input selection undo failed");
     string longInput=String.Concat(Enumerable.Repeat("woyouyigewenti",12));
     string longOutput=String.Concat(Enumerable.Repeat("我有一个问题",12));
     duo.Replace(longInput);
     if(!duo.Handle(32,false)||duo.box.Text!=longOutput)throw new Exception("Long Pinyin conversion failed: "+duo.box.Text);
     if(!duo.Handle(8,false)||duo.box.Text!=longInput)throw new Exception("Long Pinyin undo failed");
     duo.Replace("帮我check");
     if(!duo.Handle(32,false)||duo.box.Text!="帮我 check ")throw new Exception("English boundary spacing failed: "+duo.box.Text);
     duo.Find<ComboBox>("NumpadOnly").SelectedIndex=1;
     duo.Replace("huiyi");
     if(duo.Handle(50,false)||!duo.Handle(98,false)||duo.box.Text!="回忆")throw new Exception("Numpad-only selection failed");
     duo.Find<ComboBox>("NumpadOnly").SelectedIndex=0;
     if(ValidValue("🧪")||ValidValue("a|b")||!ValidValue("你好，hello!"))throw new Exception("Dictionary character validation failed");
     duo.Replace("I think zhege");
     if(!duo.Handle(32,false)||duo.box.Text!="I think 这个 ")throw new Exception("Mixed spacing failed: "+duo.box.Text);
     duo.Replace(duo.box.Text+"solution henhao");
     if(!duo.Handle(32,false)||duo.box.Text!="I think 这个 solution 很好 ")throw new Exception("Mixed phrase failed: "+duo.box.Text);
     duo.Replace("你好");if(!duo.Handle(188,false)||duo.box.Text!="你好，")throw new Exception("Automatic punctuation failed");
     if(!duo.Handle(8,false)||duo.box.Text!="你好")throw new Exception("Punctuation undo failed");
     duo.Replace("nihao");
     if(!duo.Slide(-1)||duo.box.CaretIndex!=4||duo.Before()!="nihao"||!duo.Handle(32,false)||duo.box.Text!="你好")throw new Exception("Full token replacement failed");
     duo.Replace("shi");
     if(!duo.Handle(9,false)||!duo.expanded||!duo.Handle(9,false)||duo.expanded)throw new Exception("Expand toggle failed");
     if(duo.options.Count>9){
      string tenth=duo.options[9];
      if(!duo.Handle(187,true)||duo.page!=1||duo.active!=9||!duo.Handle(189,false)||duo.page!=0 ||
         !duo.Handle(34,false)||!duo.Handle(33,false)||!duo.Handle(34,false)||!duo.Handle(49,false)||duo.box.Text!=tenth)
       throw new Exception("Candidate paging failed");
     }
     duo.Replace("nihao");duo.SetShortcut(3,9);
     if(duo.keys[3]!=9||duo.keys[4]!=32||!duo.Handle(9,false)||duo.box.Text!="你好")throw new Exception("Remapped confirmation failed");
     duo.SetShortcut(3,32);duo.SetShortcut(0,123);
     if(!duo.Handle(123,false)||!duo.IsOn("English"))throw new Exception("Mode shortcut failed");
     duo.Replace("nihao");if(duo.Handle(32,false)||duo.options.Count>0)throw new Exception("Mode bypass failed");
     duo.Handle(123,false);duo.Navigate("Settings");duo.Navigate("Editor");
     duo.Replace("帮我 check 一下");duo.LearnLine();
     if(duo.rows.Count!=0)throw new Exception("Mixed-line memory is not opt-in");
     duo.Find<CheckBox>("LearnLines").IsChecked=true;
     duo.LearnLine();duo.LearnLine();
     if(duo.rows.Count!=1||duo.rows[0].Count!=2||duo.rows[0].Key!="bwcyx")throw new Exception("Mixed-line learning failed: "+Initials(duo.box.Text));
     duo.StoreRow(new Row{Key="zgf",Value="这个 feature 很重要",Kind="P",Count=4});
     Row[] copy=Deserialize(Serialize(duo.rows));
     if(copy.Length!=2||copy[0].Value!="帮我 check 一下"||copy[1].Count!=4||copy[1].Value!="这个 feature 很重要")throw new Exception("JSON round trip failed");
     duo.Navigate("Memory");duo.search.Text="feature";
     if(duo.words.Items.Count!=1)throw new Exception("Memory filter failed");
     duo.DesktopChecks();
     return 0;
    }
    return app.Run(duo.main);
   }finally{FreeLibrary(h);try{File.Delete(file);Directory.Delete(dir);}catch(IOException){}}
  }catch(Exception ex){
   if(test)File.WriteAllText(Path.Combine(Path.GetDirectoryName(self.Location),"test-error.txt"),ex.ToString());
   else MessageBox.Show(ex.Message,"DuoType",MessageBoxButton.OK,MessageBoxImage.Error);
   return 1;
  }
 }
}


