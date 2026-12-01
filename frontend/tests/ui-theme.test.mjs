import test from 'node:test';
import assert from 'node:assert/strict';
import { equippedUITheme, uiThemeColor, uiThemeStyle } from '../src/lib/ui-theme.ts';
test('equipment selects the blue theme and removing it restores original UI',()=>{
  assert.equal(equippedUITheme([]),'original');
  assert.equal(equippedUITheme([{type:'background',tint:'#0B2A6B'}]),'blue');
  assert.equal(equippedUITheme([{type:'background',tint:'#000000'}]),'black');
});
test('blue theme transforms neutral frames, surfaces, and original opacity',()=>{
  assert.notEqual(uiThemeColor('#fff','blue'),'#fff');
  assert.equal(uiThemeColor('rgba(217,217,217,0.3)','blue'),'rgba(185,222,255,0.3)');
  const style={backgroundColor:'#000',borderColor:'#ddd',width:100,opacity:.5};
  assert.deepEqual(uiThemeStyle(style,'original'),style);
  assert.deepEqual(uiThemeStyle(style,'blue'),{...style,backgroundColor:'#061b36',borderColor:'#b9deff'});
});
test('theme never changes emotion colors or transparent fills',()=>{
  for(const color of ['#FFC93C','#3157E6','#FF9CC2','transparent','none'])assert.equal(uiThemeColor(color,'blue'),color);
});

// Exercise the adapter used by the actual shared panels, including pressed styles and SVGs.
test('shared panel adapters follow equipment changes and restore original colors', async()=>{
  const {readFileSync}=await import('node:fs');
  const vm=await import('node:vm');
  const {default:ts}=await import('typescript');
  let theme='original';
  const jsx=(type,props)=>({type,props});
  const exported={};
  const flatten=value=>Array.isArray(value)?Object.assign({},...value.map(flatten)):value;
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../src/components/ui-themed.tsx',import.meta.url),'utf8'),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX},
  }).outputText,{exports:exported,require:name=>{
    if(name==='react')return {createContext:()=>({Provider:'Provider'}),forwardRef:fn=>fn,useContext:()=>theme};
    if(name==='react/jsx-runtime')return {jsx,jsxs:jsx};
    if(name==='react-native')return {Animated:{View:'AnimatedView'},View:'View',Pressable:'Pressable',TouchableOpacity:'TouchableOpacity',StyleSheet:{flatten}};
    if(name==='react-native-svg')return {Path:'Path',Rect:'Rect',Circle:'Circle',G:'G'};
    if(name==='@/lib/ui-theme')return {equippedUITheme,uiThemeColor,uiThemeStyle};
    if(name==='@/store/shop-context')return {useShop:()=>({activeEffects:theme==='blue'?[{type:'background',tint:'#0B2A6B'}]:[]})};
    throw Error(name);
  }});
  const style=[{backgroundColor:'#333',borderColor:'#fff',width:100},{opacity:.3}];
  const render=()=>exported.UIThemeView({style},null).props.style;
  assert.equal(render().backgroundColor,'#333');
  theme='blue';
  assert.equal(exported.UIThemeProvider({children:'panel'}).props.value,'blue');
  assert.equal(render().backgroundColor,'#061b36');
  assert.equal(render().opacity,.3);
  assert.equal(exported.useUIThemeStyle({backgroundColor:'#333'}).backgroundColor,'#061b36');
  assert.equal(exported.UIThemeAnimatedView({style:{backgroundColor:'#333',opacity:.2}},null).props.style.opacity,.2);
  const button=exported.UIThemePressable({style:({pressed})=>[style,{opacity:pressed?.5:1}]},null);
  assert.equal(button.props.style({pressed:true}).opacity,.5);
  assert.equal(button.props.style({pressed:true}).borderColor,'#b9deff');
  assert.equal(exported.UIThemePath({fill:'#fff',stroke:'#FFC93C'}).props.fill,'#b9deff');
  assert.equal(exported.UIThemePath({fill:'#fff',stroke:'#FFC93C'}).props.stroke,'#FFC93C');
  theme='original';
  assert.equal(render().backgroundColor,'#333');
});
