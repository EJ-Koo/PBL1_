import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import * as otp from '../src/lib/signup-otp.ts';
import * as groupInvite from '../src/lib/group-invite.ts';
const jsx=(type,props)=>({type,props});
function load(file,require,extra={}) {
  const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(new URL(file,import.meta.url),'utf8'),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX},
  }).outputText,{exports,require,...extra});return exports;
}
function render(state,platform='web') {
  const {SignupOtpForm}=load('../src/components/signup-otp-form.tsx',name=>{
    if(name==='react/jsx-runtime')return {jsx,jsxs:jsx};
    if(name==='react-native')return {Platform:{OS:platform},StyleSheet:{create:x=>x}};
    if(name==='@/components/app-text')return {Text:'Text',TextInput:'Input'};
    if(name==='@/components/ui-themed')return {UIThemePressable:'Button',UIThemeView:'View'};
    if(name==='@/lib/signup-otp')return otp;
    throw Error(name);
  });
  const nodes=[];function walk(n){if(!n||typeof n!=='object')return;if(Array.isArray(n)){n.forEach(walk);return;}nodes.push(n);walk(n.props?.children);}
  walk(SignupOtpForm({state,onCode(){},onEmail(){},onVerify(){},onResend(){},onResume(){},onChangeEmail(){},onLogin(){}}));
  return id=>nodes.find(n=>n.props?.testID===id)?.props;
}
const initial={email:'test@example.com',expiresAt:601000,resendAt:61000,code:'123456',phase:'code',restoring:false,busy:null,error:'',notice:'',now:1000};
test('OTP form enforces numeric 6-char input and uses platform autofill hints',()=>{
  for(const platform of ['web','android','ios']) {
    const input=render(initial,platform)('signup-otp');
    assert.equal(input.maxLength,6);assert.equal(input.keyboardType,'number-pad');assert.equal(input.inputMode,'numeric');
    assert.equal(input.textContentType,'oneTimeCode');assert.equal(input.autoComplete,platform==='android'?'email-otp':'one-time-code');
  }
});
test('complete OTP enables verify; incomplete/expired/busy disables it and resend honors cooldown',()=>{
  assert.equal(render(initial)('verify-signup').disabled,false);
  for(const update of [{code:'12345'},{code:'1234567'},{code:'12a456'},{busy:'verify'},{restoring:true},{now:601000}]) {
    assert.equal(render({...initial,...update})('verify-signup').disabled,true);
  }
  assert.equal(render(initial)('resend-signup').disabled,true);
  assert.equal(render({...initial,now:61000})('resend-signup').disabled,false);
});
function apiFixture(response,error) {
  const calls=[];
  const api=load('../src/lib/api.ts',name=>{
    if(name==='./auth-session')return {apiFetch:async(...args)=>{calls.push(args);if(error)throw error;return response;}};
    if(name==='./api-config')return {API_BASE_URL:'https://api.example.test'};
    if(name==='react-native')return {Platform:{OS:'web'}};
    throw Error(name);
  },{Headers,FormData,fetch});return {api,calls};
}
test('OTP API uses POST with no Authorization and validates the token response',async()=>{
  const f=apiFixture({ok:true,json:async()=>({access_token:'a',refresh_token:'r',user_id:'u'})});
  assert.equal((await f.api.apiVerifySignup('test@example.com','012345')).user_id,'u');
  assert.equal(f.calls[0][0],'https://api.example.test/auth/verify-signup');
  assert.equal(f.calls[0][1].method,'POST');assert.equal(f.calls[0][1].headers.Authorization,undefined);
  assert.deepEqual(JSON.parse(f.calls[0][1].body),{email:'test@example.com',token:'012345'});
  await assert.rejects(f.api.apiVerifySignup('test@example.com','12345'),/6자리/);
  assert.equal(f.calls.length,1);
  const malformed=apiFixture({ok:true,json:async()=>({})});await assert.rejects(malformed.api.apiVerifySignup('test@example.com','123456'),/다시 로그인/);
});
test('OTP network errors, validation failures and upstream rate limits use Korean safe messages',async()=>{
  const offline=apiFixture(null,Error('secret network URL'));await assert.rejects(offline.api.apiResendSignup('test@example.com'),/네트워크/);
  const limited=apiFixture({ok:false,status:429,json:async()=>({detail:'SECRET'})});
  await assert.rejects(limited.api.apiResendSignup('test@example.com'),e=>e.status===429 && e.retryAfter===60 && !e.message.includes('SECRET'));
  const invalid=apiFixture({ok:false,status:422,json:async()=>({detail:[{input:'SECRET'}]})});
  await assert.rejects(invalid.api.apiResendSignup('test@example.com'),/6자리/);
});

function signupFixture(signupResult={ok:true,emailConfirmationRequired:true}, params={}) {
  const slots=[], notices=[], sent=[], routes=[];
  let cursor=0, otpState={...initial,code:'',phase:'email',email:''};
  const react={useState(initial){const i=cursor++;if(!(i in slots))slots[i]=initial;return [slots[i],value=>{slots[i]=typeof value==='function'?value(slots[i]):value;}];},useRef(initial){const i=cursor++;return slots[i]??(slots[i]={current:initial});}};
  const {default:Signup}=load('../src/app/signup.tsx',name=>{
    if(name==='react')return react;
    if(name==='react/jsx-runtime')return {jsx,jsxs:jsx};
    if(name==='expo-router')return {router:{replace:route=>routes.push(route),setParams(){}},useLocalSearchParams:()=>params};
    if(name==='react-native')return {Image:'Image',KeyboardAvoidingView:'KeyboardAvoidingView',Platform:{OS:'web'},StyleSheet:{create:x=>x,absoluteFill:{}}};
    if(name==='react-native-safe-area-context')return {useSafeAreaInsets:()=>({top:0,bottom:0})};
    if(name==='react-native-svg')return {__esModule:true,default:'Svg',Path:'Path'};
    if(name==='@/components/ui-themed')return {UIThemePressable:'Button',UIThemeView:'View'};
    if(name==='@/components/app-text')return {Text:'Text',TextInput:'Input'};
    if(name==='@/components/app-scroll-view')return {ScrollView:'ScrollView'};
    if(name==='@/components/legal-document-page')return {LegalLinks:'LegalLinks'};
    if(name==='@/components/apple-auth-button')return {AppleAuthButton:'AppleAuthButton'};
    if(name==='@/components/google-auth-button')return {GoogleAuthButton:'GoogleAuthButton'};
    if(name==='@/components/ui/auth-decoration')return {AuthIcon:'AuthIcon'};
    if(name==='@/components/ui/login-focus-reset')return {LoginFocusReset:'LoginFocusReset'};
    if(name==='@/components/ui/space-dialog')return {SpaceDialogFrame:'SpaceDialogFrame'};
    if(name==='@/components/signup-otp-form')return {SignupOtpForm:'SignupOtpForm'};
    if(name==='@/hooks/use-signup-otp')return {useSignupOtp:()=>({state:otpState,controller:{async sent(email){sent.push(email);otpState={...otpState,email,phase:'code'};}}})};
    if(name==='@/lib/notice')return {showNotice:(...args)=>notices.push(args)};
    if(name==='@/lib/group-invite')return groupInvite;
    if(name==='@/store/diary-context')return {useDiary:()=>({signup:async()=>signupResult})};
    if(name.endsWith('login-space-v1.png'))return {};
    throw Error(name);
  });
  return {slots,notices,sent,routes,render(){cursor=0;const nodes=[];function walk(n){if(!n||typeof n!=='object')return;if(Array.isArray(n)){n.forEach(walk);return;}nodes.push(n);walk(n.props?.children);}walk(Signup());return nodes;}};
}
test('email signup hides the Apple option, opens verification and clears passwords',async()=>{
  const f=signupFixture();let nodes=f.render();
  assert.ok(!nodes.some(n=>n.type==='AppleAuthButton'));
  for(const [id,value] of [['signup-email','test@example.com'],['signup-password','example-pass'],['signup-confirm','example-pass']])nodes.find(n=>n.props?.testID===id).props.onChangeText(value);
  nodes=f.render();await nodes.find(n=>n.props?.accessibilityLabel==='회원가입').props.onPress();nodes=f.render();
  assert.deepEqual(f.sent,['test@example.com']);assert.equal(nodes.find(n=>n.type==='SignupOtpForm').props.state.phase,'code');
  assert.ok(!nodes.some(n=>n.type==='AppleAuthButton'||n.type==='GoogleAuthButton'));assert.ok(!f.slots.includes('example-pass'));assert.deepEqual(f.routes,[]);
});
test('signup with immediate session keeps existing automatic-login path',async()=>{
  const f=signupFixture({ok:true,emailConfirmationRequired:false});let nodes=f.render();
  for(const [id,value] of [['signup-email','test@example.com'],['signup-password','example-pass'],['signup-confirm','example-pass']])nodes.find(n=>n.props?.testID===id).props.onChangeText(value);
  await f.render().find(n=>n.props?.accessibilityLabel==='회원가입').props.onPress();assert.deepEqual(f.routes,['/']);assert.deepEqual(f.sent,[]);
});

test('signup preserves the group invite when it opens a session',async()=>{
  const f=signupFixture({ok:true,emailConfirmationRequired:false},{invite:'ABCD2345'});
  const nodes=f.render();
  for(const [id,value] of [['signup-email','test@example.com'],['signup-password','example-pass'],['signup-confirm','example-pass']])nodes.find(n=>n.props?.testID===id).props.onChangeText(value);
  await f.render().find(n=>n.props?.accessibilityLabel==='회원가입').props.onPress();
  assert.deepEqual(f.routes,[{pathname:'/',params:{tab:'group',invite:'ABCD2345'}}]);
});

