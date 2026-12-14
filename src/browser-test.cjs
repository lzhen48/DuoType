const fs=require('fs'),assert=require('assert');
const js=fs.readFileSync('build/engine-web.js','utf8');
eval(js+'\n'+String.raw`
for (const k of 'shijian shi huiyi nihao nihaoo zhognwen zhognwne zongwen siji sijie zongguo sanban wenzi in ying dainying zhongwen xianzaiwoxiangyongzhongwen woyouyigewenti nibangwozuoyijianshi zhejianshi nh wzd ms wsm zhege henhao can you help me now i typing am english henhao think check function feature solution design hello important user ni world yiqi bug'.split(' ')){
 let v=decode(k);
 console.log(k,v.length,v.slice(0,4).join(' '),v.fixed||v.fuzzy||'');
}
prefs.name=true;console.log(decode('zhangwei').slice(0,4));prefs.name=false;
`);
