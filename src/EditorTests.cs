// In-process integration checks for --test. Bind(...,true) keeps memory in the
// fixture, bypasses registry settings and disables CloudTerms and learning writes.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.Serialization;
using System.Text;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;

partial class DuoType {
 readonly List<string> editorReport=new List<string>();
 int editorChecks,editorFailures;

 void Check(bool passed,string label){
  editorChecks++;
  if(!passed){editorFailures++;editorReport.Add("  FAIL "+label);}
 }
 void Reject<T>(Action action,string description) where T:Exception{
  try{action();Check(false,description+" was accepted");}
  catch(T){Check(true,description);}
 }
 void TestSection(string title,Action tests){
  int ok=editorChecks,fail=editorFailures;
  try{
   rows.Clear();search.Clear();LoadPrefs();Navigate("Editor");Replace("");
   tests();
  }catch(Exception ex){Check(false,title+" threw "+ex.ToString());}
  editorReport.Add(String.Format("{0}: {1} assertions, {2} failures",title,editorChecks-ok,editorFailures-fail));
 }
 void DesktopChecks(){
  if(!testing)throw new InvalidOperationException("Requires isolated testing mode.");
  editorReport.Add("Existing WPF smoke tests passed. Additional isolated interaction checks follow.");
  TestSection("Candidate pages",CheckPages);
  TestSection("Caret editing and undo",CheckCaret);
  TestSection("Keyboard preferences",CheckPreferences);
  TestSection("Personal phrase memory",CheckLearning);
  TestSection("JSON limits and validation",CheckJson);
  TestSection("Mixed text and punctuation",CheckMixed);
  TestSection("Boundaries",CheckBoundaries);
  editorReport.Add(String.Format("Total {0}; passed {1}; failed {2}",editorChecks,editorChecks-editorFailures,editorFailures));
  File.WriteAllLines(Path.Combine(Path.GetDirectoryName(self.Location),"editor-tests.txt"),editorReport,Encoding.UTF8);
  if(editorFailures>0)throw new Exception(editorFailures+" editor assertions failed. See editor-tests.txt.");
 }
 void CheckPages(){
  Replace("shi");int total=options.Count;
  Check(total==Capacity,"shi fills all 27 slots");
  string visible=options[0];
  options[0]="模拟词库变化";
  Check(Pick(0)&&box.Text=="shi"&&options[0]==visible,"refresh stale selection without inserting another word");
  for(int i=0;i<total;i++){
   Replace("shi");
   for(int j=0;j<i/9;j++)Handle(34,false);
   string expected=options[i];
   int k=(i%2==0?49:97)+i%9;
   Check(Handle(k,false)&&box.Text==expected,"global option "+(i+1)+" via page-relative digit");
   Check(Handle(8,false)&&box.Text=="shi"&&page==0&&active==0&&!expanded,"page "+(i/9+1)+" undo "+i);
  }
  Check(!Turn(-1)&&page==0,"page underflow");
  Check(Turn(1)&&Turn(1)&&!Turn(1)&&page==2,"page overflow");
  string click=options[22];
  ((Button)candidates.Children[4]).RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
  Check(box.Text==click&&deck.Visibility==Visibility.Collapsed,"mouse on page three");
  string partial=null;
  foreach(var key in new[]{"cha","nv","qiong","nve","o","en","fo","seng","diu","guang","zeng","dun","qiang","zuan","gei","tie","woaini","nh","wsm","ms","wzd","zhua","dou","niu","shei","liang","kui","hui","tian","fei","huai","weng","yao","xia","suai","fang","chuang","zui","jue","kuang","nun","pou","juan","qiu","bing"}){
   Replace(key);if(options.Count>9&&options.Count%9!=0){partial=key;break;}
  }
  Check(partial!=null,"dictionary includes a partial final page");
  if(partial!=null){
   int last=(options.Count-1)/9,remainder=options.Count%9;
   editorReport.Add("  Partial-page fixture "+partial+" has "+options.Count+" choices");
   for(int i=0;i<last;i++)Turn(1);
   Check(candidates.Children.Count==remainder&&!Find<Button>("Next").IsEnabled,"partial result count and disabled next");
   Check(!Handle(57,false)&&box.Text==partial,"empty ninth slot passes digit through");
   for(int i=0;i<10;i++)Handle(39,false);
   Check(active==options.Count-1,"right edge clamps to final result");
   string expected=options.Last();
   Check(Handle(13,false)&&box.Text==expected,"partial final Enter");
   Handle(8,false);Turn(1);
   TypeOverSelection("a");
   Check(page==0&&active==0&&!expanded,"text mutation resets expanded list and page");
  }
 }
 // The SelectedText setter leaves the replacement selected. WPF's ordinary
 // typing command collapses it at the end, so reproduce both operations.
 void TypeOverSelection(string value){
  int start=box.SelectionStart;
  box.SelectedText=value;
  box.Select(start+value.Length,0);
 }
 void CheckCaret(){
  Replace("niho");Slide(-1);TypeOverSelection("a");
  Check(box.Text=="nihao"&&Before()=="nihao"&&box.CaretIndex==4,"insert missing letter in middle");
  Check(Handle(32,false)&&box.Text=="你好","accept after insertion without leaving suffix");
  Check(Handle(8,false)&&box.Text=="nihao"&&box.CaretIndex==5,"undo restores corrected spelling and caret");
  Check(!Handle(8,false),"second Backspace is a normal editor deletion");
  Replace("测试，nihaoo。后文");box.CaretIndex=9;
  Slide(-1);box.Select(7,1);TypeOverSelection("");
  Check(box.Text=="测试，nihao。后文"&&Before()=="测试，nihao","remove accidental letter before suffix");
  Check(Handle(49,false)&&box.Text=="测试，你好。后文","selection preserves both sides");
  Check(Handle(8,false)&&box.Text=="测试，nihao。后文"&&box.CaretIndex==8,"undo preserves both sides");
  Replace("今天，nixao");Slide(-1);Slide(-1);box.Select(5,1);TypeOverSelection("h");
  Check(Before()=="今天，nihao"&&Handle(32,false)&&box.Text=="今天，你好","replacement inside a token");
  Replace("let's confirmshijan");Slide(-1);Slide(-1);TypeOverSelection("i");
  Check(box.Text=="let's confirmshijian"&&Handle(32,false)&&box.Text=="let's confirm时间","glued English prefix after caret correction");
  Check(Handle(8,false)&&box.Text=="let's confirmshijian","undo after caret correction");
  Replace("nihao");box.Select(1,3);
  Check(!Slide(-1)&&!Apply(32,0)&&!Pick(0)&&box.SelectedText=="iha","non-empty selection protected");
  Replace("nihao");Slide(-1);Slide(-1);
  Check(Slide(1)&&Slide(1)&&!Slide(1)&&box.CaretIndex==5,"movement stops at token end");
  Replace("nihao");Handle(32,false);TypeOverSelection("x");
  Check(!Handle(8,false)&&box.Text=="你好x","typing after commit invalidates one-step undo");
  const string source="woyouyigewenti";
  for(int i=0;i<source.Length;i++){
   Replace("开头，"+source.Remove(i,1)+"。结尾");
   box.CaretIndex=3+source.Length-1;
   int steps=source.Length-i-1;
   for(int step=0;step<steps;step++)Slide(-1);
   TypeOverSelection(source.Substring(i,1));
   // At the last position the cursor is already at the end of the spelling.
   Check(box.Text=="开头，"+source+"。结尾"&&Before()=="开头，"+source,"insert missing letter at "+i);
   Check(Handle(32,false)&&box.Text=="开头，我有一个问题。结尾","commit corrected token from position "+i);
   Check(Handle(8,false)&&box.Text=="开头，"+source+"。结尾","restore corrected token from position "+i);
  }
 }
 void CheckPreferences(){
  Check(hotTimer==null&&!updatingHot&&IsOn("AutoHot"),"tests do not schedule network activity");
  Check(keys.SequenceEqual(defaults),"fresh preferences");
  for(int i=0;i<keys.Length;i++){
   int index=i;
   var choices=keyInputs[i].Items.Cast<BindingOption>().Select(e=>e.Code).ToArray();
   Check(choices.Distinct().Count()==choices.Length&&choices.All(k=>Allowed(index,k))&&choices.Contains(defaults[i]),"valid unique shortcut choices "+i);
  }
  keyInputs[0].SelectedItem=keyInputs[0].Items.Cast<BindingOption>().First(v=>v.Code==defaults[1]);
  Check(keys[0]==defaults[1]&&keys[1]==defaults[0]&&keys.Distinct().Count()==6,"mode assignment swaps duplicate key");
  int[] prior=keys.ToArray();
  keyInputs[3].SelectedItem=keyInputs[3].Items.Cast<BindingOption>().First(v=>v.Code==keys[1]);
  Check(keys.SequenceEqual(prior)&&(int)keyInputs[3].SelectedValue==prior[3],"invalid cross-group swap restores visible key");
  keyInputs[4].SelectedItem=keyInputs[4].Items.Cast<BindingOption>().First(v=>v.Code==13);Replace("huiyi");
  Check(Handle(13,false)&&expanded&&box.Text=="huiyi","Enter can expand without confirming");
  Find<Button>("ResetKeys").RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
  Check(keys.SequenceEqual(defaults)&&!NumpadOnly,"default restoration");
  keyInputs[3].SelectedValue=9;
  Check(keys[3]==9&&keys[4]==32&&(int)keyInputs[4].SelectedValue==32,"SelectedValue must swap shortcuts consistently");
  keyInputs[0].SelectedValue=123;
  Check(keys[0]==123,"SelectedValue direct assignment must not lag by one change");
  Find<Button>("ResetKeys").RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
  Replace("nihao");Handle(keys[2],false);
  Check(options.Count==0&&!Handle(32,false)&&box.Text=="nihao","code mode preserves source");
  Check(Handle(keys[2],false)&&options.Count>0,"leaving code mode restores candidates");
  Replace("huiyi");Find<ComboBox>("NumpadOnly").SelectedIndex=1;
  Check(!Handle(49,false)&&!Handle(50,false)&&Handle(98,false)&&box.Text=="回忆","numpad isolation");
  Check(Handle(8,false)&&Handle(27,false)&&!Handle(98,false),"Escape dismisses numpad input too");
 }
 void CheckLearning(){
  Find<CheckBox>("LearnLines").IsChecked=true;
  Replace("请 check 一下");Find<CheckBox>("Learning").IsChecked=false;LearnLine();
  Check(rows.Count==0,"pause disables mixed learning");
  Find<CheckBox>("Learning").IsChecked=true;
  foreach(var line in new[]{"just English","全中文","混合 api_key=abc","请联系 example@example.test","请访问 https://example.test","混合密码 test","混合 123456 abc","混合 token xyz","混合\ttab","混合🚀x"}){
   Replace(line);LearnLine();Check(rows.Count==0,"skip unsafe or non-mixed line "+line);
  }
  Replace("前文\r\n这个 feature 很重要");
  Check(CurrentLine()=="这个 feature 很重要","only active line is read");
  box.CaretIndex--;LearnLine();
  Check(rows.Count==0,"partial line not learned");
  box.CaretIndex=box.Text.Length;LearnLine();LearnLine();
  Check(rows.Count==1&&rows[0].Count==2&&rows[0].Value=="这个 feature 很重要","repeated active line only");
  Replace("这个 file 很重要");LearnLine();
  Check(rows.Count==1&&rows[0].Value=="这个 feature 很重要"&&rows[0].Count==2,"new line with same initials cannot replace old one");
  Replace("请看，帮我 check 一下。");box.Select(3,11);
  string selected=box.SelectedText.Trim();
  Remember();
  Check(zh.Text==selected&&py.Text==Initials(selected)&&pageName=="Memory","manual save uses only selected content");
  py.Text="BWC";zh.Text="帮我 check 一下";SaveRow();
  Check(rows.Any(r=>r.Key=="bwc"&&r.Kind=="P"&&r.Value=="帮我 check 一下"),"normalize user-defined abbreviation");
  search.Text="CHECK";Check(words.Items.Count==1,"case-insensitive search");
 }
 static string FixtureKey(int i){
  return new string(new[]{(char)('a'+i/676),(char)('a'+i/26%26),(char)('a'+i%26)});
 }
 static byte[] FixtureJson(Row[] data){
  using(var m=new MemoryStream()){
   new System.Runtime.Serialization.Json.DataContractJsonSerializer(typeof(Row[])).WriteObject(m,data);
   return m.ToArray();
  }
 }
 void CheckJson(){
  var all=Enumerable.Range(0,MaxRows).Select(i=>new Row{Key=FixtureKey(i),Value="混合 "+i.ToString()+" English，测试！",Count=i,Kind=i%2==0?"C":"P"}).ToArray();
  var copy=Deserialize(Serialize(all));
  Check(copy.Length==MaxRows&&copy.Zip(all,(a,b)=>a.Key==b.Key&&a.Raw==b.Raw).All(x=>x),"5000 exact Unicode records round trip");
  rows.AddRange(copy);
  var extra=new Row{Key="outside",Value="不同",Count=1,Kind="A"};
  Reject<InvalidOperationException>(()=>StoreRow(extra),"manual 5001st entry");
  var replacement=new Row{Key=FixtureKey(1),Value="新词",Count=1,Kind="P"};
  StoreRow(replacement);
  Check(rows.Count==MaxRows&&rows.Last()==replacement,"allow replacement at capacity");
  var tooMany=all.Concat(new[]{extra}).ToArray();
  Reject<InvalidDataException>(()=>Serialize(tooMany),"export over capacity");
  Reject<InvalidDataException>(()=>Deserialize(FixtureJson(tooMany)),"import over capacity");
  Reject<InvalidDataException>(()=>Deserialize(FixtureJson(new[]{all[1],replacement})),"duplicate keys");
  Reject<InvalidDataException>(()=>Deserialize(FixtureJson(new Row[]{null})),"null row");
  Reject<InvalidDataException>(()=>Deserialize(FixtureJson(null)),"null document");
  Reject<InvalidDataException>(()=>Deserialize(new byte[4*1024*1024+1]),"input size limit");
  Reject<InvalidDataException>(()=>Deserialize(null),"missing input bytes");
  Check(Deserialize(Encoding.UTF8.GetBytes("\t\r\n   [] \n ")).Length==0,"surrounding JSON whitespace");
  foreach(var bad in new[]{"","[","[{ ","not JSON","[{\"key\":}]","[{\"key\":\"a\", \"value\":\"hi\"}]", "[null]","{}","[]junk","[] []","[{},]","[{\"key\":\"x\",\"value\":\"测试\",\"kind\":\"C\"}]","[{\"key\":\"x\",\"value\":\"测试\",\"kind\":\"P\",\"count\":4.2}]"}){
   bool rejected=false;
   try{Deserialize(Encoding.UTF8.GetBytes(bad));}
   catch(SerializationException){rejected=true;}
   catch(InvalidDataException){rejected=true;}
   Check(rejected,"reject malformed document "+bad);
  }
  foreach(var invalid in new[]{"",null,"ABC","xia1","abc\n","中文","a-b",new string('a',41)}){
   var r=new Row{Key=invalid,Count=0,Kind="P",Value="你好"};
   Reject<InvalidDataException>(()=>Deserialize(FixtureJson(new[]{r})),"invalid shortcut");
  }
  foreach(var invalid in new[]{"",null,"  ","ab|cd","\u0000abc","😀","test\r\nabc","ab\u007f",new string('好',81)}){
   var r=new Row{Key="a",Count=0,Kind="A",Value=invalid};
   Reject<InvalidDataException>(()=>Deserialize(FixtureJson(new[]{r})),"invalid phrase");
  }
  foreach(int count in new[]{-1,1000000}){
   var r=new Row{Key="a",Count=count,Kind="P",Value="短语"};
   Reject<InvalidDataException>(()=>Deserialize(FixtureJson(new[]{r})),"invalid count "+count);
  }
  var edge=new Row{Key=new string('z',40),Value=new string('文',80),Kind="C",Count=999999};
  Check(Deserialize(Serialize(new[]{edge}))[0].Raw==edge.Raw,"maximum valid lengths and count");
  edge.Kind="X";Reject<InvalidDataException>(()=>Deserialize(FixtureJson(new[]{edge})),"invalid row kind");
  Check(Deserialize(Serialize(new Row[0])).Length==0,"empty dictionary");
  byte[] bom=new UTF8Encoding(true).GetPreamble();
  var one=Deserialize(bom.Concat(Serialize(new[]{all[0]})).ToArray());
  Check(one.Length==1&&one[0].Raw==all[0].Raw,"UTF-8 BOM import");
 }
 void CheckMixed(){
  int[] key={188,190,49,191,186,186};bool[] shift={false,false,true,true,false,true};string marks="，。！？；：";
  for(int i=0;i<key.Length;i++){
   Replace("nihao");
   Check(Handle(key[i],shift[i])&&box.Text=="你好"+marks[i],"Pinyin plus "+marks[i]);
   Check(Handle(8,false)&&box.Text=="nihao","undo conversion and "+marks[i]);
   Replace("汉字");
   Check(Handle(key[i],shift[i])&&box.Text=="汉字"+marks[i],"punctuation alone "+marks[i]);
   Check(Handle(8,false)&&box.Text=="汉字","undo punctuation alone "+marks[i]);
   Replace("hello");
   Check(!Handle(key[i],shift[i])&&box.Text=="hello","preserve normal English punctuation "+marks[i]);
  }
  Replace("I think zhege");Handle(32,false);TypeOverSelection("solution henhao");Handle(32,false);
  Check(box.Text=="I think 这个 solution 很好 ","continuous mixed typing");
  Check(Handle(8,false)&&box.Text=="I think 这个 solution henhao","undo final mixed token only");
  Replace("今天，nihao");Check(!Handle(32,true)&&box.Text=="今天，nihao","Shift+Space keeps Latin text");
  Replace("帮我check");Handle(32,false);
  Check(Handle(8,false)&&box.Text=="帮我check","undo automatic English spacing");
  Replace("先说，nibangwozuoyijianshi");Handle(188,false);TypeOverSelection("zhejianshi");Handle(32,false);TypeOverSelection(" very important");
  Check(box.Text=="先说，你帮我做一件事，这件事 very important","bilingual punctuation sequence");
 }
 void CheckBoundaries(){
  Replace("");
  Check(!Slide(-1)&&!Slide(1)&&!Handle(8,false)&&!Handle(32,false)&&!Handle(13,false),"empty input untouched");
  Replace("😀");
  Check(!Handle(188,false)&&box.Text=="😀","punctuation beside surrogate pair");
  string prefix="😀"+new string('前',270)+"，";
  Replace(prefix+"nihao");
  Check(Before().Length==256&&Handle(32,false)&&box.Text==prefix+"你好","bounded cursor context preserves long prefix");
  Check(Handle(8,false)&&box.Text==prefix+"nihao","bounded context undo");
  Replace(new string('x',280));Check(!Handle(32,false)&&box.Text.Length==280,"oversized unrecognized token untouched");
  Replace("你好\r\nlet's confirmshijian");Handle(32,false);
  Check(box.Text=="你好\r\nlet's confirm时间"&&Handle(8,false)&&box.Text=="你好\r\nlet's confirmshijian","CRLF mixed suffix and undo");
 }
}
