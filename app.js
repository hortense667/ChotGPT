'use strict';
const el = id => document.getElementById(id);
const modes = {
  chat:['チャット','メッセージを入力してください','質問に答えてください。','…'],
  proof:['理由つき校正','校正する原稿を貼り付けてください。','原稿の誤字・脱字・助詞を校正。文体、語尾、改行を尊重。変更ごとにbefore（原文に一度だけ現れる正確な引用。必要なら前後も含める）、after（対応する修正文）、reason（日本語の具体的な理由）をeditsに返す。変更なしは空配列。意味が曖昧なら書き換えずquestionsに確認事項を記す。','✓'],
  draft:['原稿についてチャット','原稿と、相談したいことを貼り付けてください。','編集者として原稿について相談に乗ってください。書き手の文体を尊重してください。','✎'],
  mail:['メールを整理・作成','メール本文、または宛先と伝えたい要点を入力してください。','依頼に応じてメールを整理、または件名と本文を下書きしてください。','✉'],
  memo:['会議メモを整理・作成','走り書きや、議題・決定事項を貼り付けてください。','会議メモを議題、決定事項、次のアクションに整理してください。担当・期限は明示されたものだけ記入してください。','≡'],
  translate:['翻訳する','訳したい文章を貼り付けてください。','原文の意味と段落を保ち、訳文だけを返してください。','文'],
  audio:['録音を文字起こし','録音ファイルを選択。表記の希望も入力できます。','録音を書き起こし、聞き取れない箇所を［不明］と記してください。','♬'],
  image:['写真からキャプション','写真を選択。掲載媒体や字数も指定できます。','写真に見える事実から簡潔な日本語のキャプションを作ってください。','▧']
};
let displayed = null;
let chats = {}, current = null, controller = null, statusCheck = 0;
const mode = el('mode'), input = el('input'), file = el('file');
const title = chat => chat.messages[0].text.split('\n')[0].slice(0,48);
const make = (tag, cls, text) => Object.assign(document.createElement(tag),{className:cls,textContent:text});
function options() {
  const inputs = [{type:'text',languages:['ja','en']}];
  if (['audio','image'].includes(mode.value)) inputs.push({type:mode.value});
  return {expectedInputs:inputs,expectedOutputs:[{type:'text',languages:[mode.value==='translate'?el('lang').value:'ja']}]};
}
async function status() {
  const check = ++statusCheck;
  let state;
  try {state = await globalThis.LanguageModel?.availability(options());} catch {}
  if (check !== statusCheck) return;
  el('status').textContent = ({available:'● 端末内AI 準備完了',downloadable:'初回ダウンロードが必要',downloading:'モデル取得中'})[state] || 'この構成ではAIを利用できません';
}
function choose(key, focus=false) {
  mode.value=key;
  file.value='';
  el('lang').hidden=key!=='translate';
  el('attach').hidden=!['audio','image'].includes(key);
  file.accept=key==='audio'?'audio/*,.m4a,.mp3,.wav,.aac':'image/*';
  el('filelabel').textContent=key==='audio'?'＋ 録音を選ぶ':'＋ 写真を選ぶ';
  input.placeholder=modes[key][1];
  el('notice').textContent='';
  status();
  if (focus) input.focus();
}
for (const [key,[label,,,icon]] of Object.entries(modes)) {
  mode.add(new Option(label,key));
  if (key==='chat') continue;
  const button=make('button','','');
  button.append(make('b','',icon),label);
  button.onclick=()=>{choose(key,true);if (['audio','image'].includes(key)) file.click();};
  el('cards').append(button);
}
function historyList() {
  const query=el('search').value.trim().toLocaleLowerCase();
  const list=el('history'); list.replaceChildren();
  for (const chat of Object.values(chats).sort((a,b)=>b.updated-a.updated)) {
    if (!chat.messages.some(m=>m.text.toLocaleLowerCase().includes(query))) continue;
    const b=make('button',current===chat.id?'active':'',title(chat));
    b.title=title(chat); b.disabled=!!controller; b.onclick=()=>openChat(chat.id);list.append(b);
  }
  if (query&&!list.childElementCount) list.append(make('small','','一致する会話はありません'));
}
function bubble(role,text) {
  const node=make('div','message '+role,'');
  const body=make('div','',text);node.append(body);el('thread').append(node);
  return body;
}
function bottom(){el('scroll').scrollTop=el('scroll').scrollHeight;}
function openChat(id) {
  current=id;input.value='';choose('chat');el('thread').replaceChildren();
  const chat=chats[id];displayed=chat;el('welcome').hidden=!!chat;el('heading').textContent=chat?title(chat):'';
  for (const [index,m] of (chat?.messages??[]).entries()) {
    const body = bubble(m.role,m.text);
    if(m.proof) showProof(body,m,index,id);
  }
  historyList();document.body.classList.remove('open');bottom();
}
function busy(active) {
  for (const node of [input,mode,file,el('lang'),el('new'),...el('cards').children]) node.disabled=active;
  el('send').textContent=active?'■':'↑';el('send').ariaLabel=active?'停止':'送信';historyList();
}
async function send() {
  if (controller) {controller.abort();return;}
  const key=mode.value, attachment=file.files[0], media=['audio','image'].includes(key);
  const typed=key==='proof'?input.value:input.value.trim();
  if (media&&!attachment) {file.click();return;}
  if (!typed.trim()&&!attachment) {input.focus();return;}
  const prev=displayed, config=options();
  const instruction=modes[key][2]+(key==='translate'?(el('lang').value==='ja'?' 日本語に翻訳。':' 英語に翻訳。'):'');
  const shown=[typed,attachment?'添付：'+attachment.name:''].filter(Boolean).join('\n');
  const note=el('notice');let session;
  const signal=(controller=new AbortController()).signal;
  busy(true);el('welcome').hidden=true;bubble('user',shown);
  const reply=bubble('assistant','');bottom();note.textContent='端末内AIを確認中…';
  let answer='';
  try {
    const api=globalThis.LanguageModel;
    if (!api||await api.availability(config)==='unavailable') throw Error('この端末では選択した入力を利用できません。Chrome の chrome://on-device-internals を確認してください。');
    session=await api.create({...config,signal,monitor(m){m.addEventListener('downloadprogress',e=>note.textContent='モデルを準備中 '+Math.round(e.loaded*100)+'%');},
      initialPrompts:[{role:'system',content:'日本語の編集アシスタントです。ユーザーの指定を優先してください。'},...(prev?.messages??[]).map(m=>({role:m.role,content:m.context??m.text}))]});
    const content=[{type:'text',value:instruction+'\n\n'+typed}];
    if (media) content.push({type:key,value:attachment});
    note.textContent='回答を生成中…';
    let proof;
    if (key==='proof') {
      const result=await session.prompt([{role:'user',content}],{signal,responseConstraint:proofSchema});
      proof=prepareProof(typed,JSON.parse(result));
      answer=proofText(proof);
    } else {
      const stream=await session.promptStreaming([{role:'user',content}],{signal});
      for await (const chunk of stream) {answer+=chunk;reply.textContent=answer;bottom();}
    }
    if (!answer.trim()) throw Error('回答が空でした。入力を短くして再送してください。');
    const id=current??crypto.randomUUID();
    const item={id,updated:Date.now(),messages:[...(prev?.messages??[]),{role:'user',text:shown,context:instruction+'\n'+shown},{role:'assistant',text:answer,...(proof?{proof}:{})}]};
    await navigator.locks.request('save-'+id,async()=>{
      const name='chat-'+id;
      const saved=(await chrome.storage.local.get(name))[name];
      if ((saved?.updated??0)!==(prev?.updated??0)) {item.id=crypto.randomUUID();}
      await chrome.storage.local.set({['chat-'+item.id]:item});
    });
    chats[item.id]=item;openChat(item.id);note.textContent='この端末に保存しました';
  } catch(e) {
    el('thread').lastChild?.remove();el('thread').lastChild?.remove();
    el('welcome').hidden=!!prev;
    note.textContent=signal.aborted?'停止しました。入力を編集して再送できます。':('処理できませんでした。'+(e.name==='QuotaExceededError'?'入力または録音を短くするか、新しいチャットで試してください。':e.message));
    if(answer.trim()&&!signal.aborted){bubble('assistant','未保存の回答\n'+answer);}
  } finally {session?.destroy();controller=null;busy(false);}
}
el('send').onclick=send;mode.onchange=()=>choose(mode.value,true);el('lang').onchange=status;
file.onchange=()=>{if(file.files[0])el('filelabel').textContent=file.files[0].name;};
el('new').onclick=()=>openChat(null);el('menu').onclick=()=>{
  const narrow=window.matchMedia('(max-width: 730px)').matches;
  document.body.classList.toggle(narrow?'open':'collapsed');
};
el('search').oninput=historyList;
let composing=false;
input.oncompositionstart=()=>{composing=true;};
input.oncompositionend=()=>{composing=false;};
input.onkeydown=e=>{
  if (e.key!=='Enter'||e.shiftKey||e.altKey||composing||e.isComposing||e.keyCode===229) return;
  e.preventDefault();
  if (!e.repeat&&!controller) return send();
};
async function init(){
  const data=await chrome.storage.local.get(null);
  for (const [k,v] of Object.entries(data)) if(k.startsWith('chat-'))chats[v.id]=v;
  openChat(null);
  const token=location.hash.slice(1);
  if(token.startsWith('selection-')){
    const payload=(await chrome.storage.session.get(token))[token];
    if(payload&&modes[payload.mode]){choose(payload.mode,true);input.value=payload.text;await chrome.storage.session.remove(token);}
    history.replaceState(null,'',location.pathname);
  }
}
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area!=='local')return;
  for(const [key,v] of Object.entries(changes))if(key.startsWith('chat-')&&v.newValue)chats[v.newValue.id]=v.newValue;
  if(!controller&&current&&changes['chat-'+current]&&!input.value)openChat(current);
  else historyList();
});
init();
