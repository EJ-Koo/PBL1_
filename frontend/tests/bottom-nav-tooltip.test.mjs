import assert from 'node:assert/strict';import test from 'node:test';import {readFileSync} from 'node:fs';import vm from 'node:vm';import ts from 'typescript';
import {getResponsiveLayout} from '../src/lib/responsive-layout.ts';
const jsx=(type,props)=>({type,props:props??{}});
function nodes(node){if(!node||typeof node!=='object')return [];if(Array.isArray(node))return node.flatMap(nodes);return [node,...nodes(node.props?.children)];}
function fixture(platform,width=1440){
 let cursor=0;const state=[],presses=[];const exports={};
 vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../src/components/ui/universe-bottom-nav.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,require:name=>{
  if(name==='react')return {useState:value=>{const i=cursor++;if(!(i in state))state[i]=value;return [state[i],next=>state[i]=next];}};
  if(name==='react/jsx-runtime')return {jsx,jsxs:jsx};
  if(name==='react-native')return {Platform:{OS:platform},StyleSheet:{create:x=>x}};
  if(name==='@/components/ui-themed')return {UIThemeView:'View',UIThemePressable:'Pressable'};
  if(name==='@/components/app-text')return {Text:'Text'};
  if(name==='@/lib/language')return {useLanguage:()=>({t:x=>x})};
  if(name==='@/hooks/use-font-scale')return {useFontScale:()=>1};
  if(name==='@/hooks/use-responsive-layout')return {useResponsiveLayout:()=>getResponsiveLayout(width,900,{top:0,left:0,right:0,bottom:0})};
  if(name==='./design-decoration')return {BottomNavFrame:'BottomNavFrame'};
  throw Error(name);
 }});
 const render=()=>{cursor=0;return nodes(exports.UniverseBottomNav({activeScreen:'home',onDiary:()=>presses.push('diary'),onHome:()=>presses.push('home'),onGroup:()=>presses.push('group')}));};
 const button=label=>render().find(node=>node.props.accessibilityLabel===label);
 const tooltip=()=>render().find(node=>node.props.testID==='bottom-nav-tooltip');
 return {render,button,tooltip,presses};
}
for(const width of [320,1440])test(`hover descriptions appear only while hovered and never activate navigation at ${width}px`,()=>{
 const f=fixture('web',width);assert.equal(f.tooltip(),undefined);
 f.button('일기 작성').props.onHoverIn();let tip=f.tooltip();assert.equal(tip.props.children.props.children,'일기 작성');assert.equal(tip.props.pointerEvents,'none');
 const geometry=tip.props.style[1];assert.ok(geometry.left>=0&&geometry.left+geometry.width<=width);
 assert.deepEqual(f.presses,[]);f.button('일기 작성').props.onHoverOut();assert.equal(f.tooltip(),undefined);
 f.button('그룹 우주').props.onPress();assert.deepEqual(f.presses,['group']);
});
test('keyboard focus gets the same explanation and touch-only app UI remains unchanged',()=>{
 const f=fixture('web');f.button('나의 우주').props.onFocus();assert.equal(f.tooltip().props.children.props.children,'나의 우주');
 f.button('그룹 우주').props.onHoverIn();assert.equal(f.tooltip().props.children.props.children,'그룹 우주');
 f.button('그룹 우주').props.onHoverOut();assert.equal(f.tooltip().props.children.props.children,'나의 우주');
 f.button('나의 우주').props.onBlur();assert.equal(f.tooltip(),undefined);
 const app=fixture('android');app.button('일기 작성').props.onHoverIn();assert.equal(app.tooltip(),undefined);
});


for(const width of [320,390,768,1440])test(`small hints keep their original horizontal anchor and clear both visible controls at ${width}px`,()=>{
 const f=fixture('web',width),layout=getResponsiveLayout(width,900,{top:0,left:0,right:0,bottom:0});
 for(const label of ['일기 작성','나의 우주','그룹 우주']){
  f.button(label).props.onHoverIn();const tip=f.tooltip().props.style[1];
  assert.ok(tip.top>=-12*layout.scale+1);
  assert.ok(tip.top+tip.height<layout.navLayout.artworkTop+45.5*layout.navLayout.scale);
  assert.ok(tip.left>=0&&tip.left+tip.width<=width);assert.equal(tip.width,88);assert.equal(tip.height,18);
  f.button(label).props.onHoverOut();
 }
});
