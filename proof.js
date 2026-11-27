'use strict';
const proofSchema = {
  type: 'object',
  properties: {
    edits: {type:'array',items:{
      type:'object',properties:{
        before:{type:'string'},after:{type:'string'},reason:{type:'string'}
      },required:['before','after','reason']
    }},
    questions:{type:'array',items:{type:'string'}}
  },
  required:['edits','questions']
};

function prepareProof(source, result) {
  if (!Array.isArray(result.edits) || !Array.isArray(result.questions)) throw Error('校正結果を読み取れませんでした。再送してください。');
  const edits = [];
  const questions = result.questions.filter(q => typeof q === 'string' && q.trim());
  for (const {before,after,reason} of result.edits) {
    if (typeof before !== 'string' || !before || typeof after !== 'string' || !reason || before === after) continue;
    const start = source.indexOf(before);
    const end = start + before.length;
    if (start < 0 || source.indexOf(before,start+1) >= 0 || edits.some(e => start < e.end && e.start < end)) {
      questions.push('位置を特定できないため保留：'+before+' → '+after+'（'+reason+'）');
      continue;
    }
    edits.push({start,end,before,after,reason,enabled:true});
  }
  return {source,edits:edits.sort((a,b)=>a.start-b.start),questions};
}

function corrected(proof) {
  let start = 0, result = '';
  for (const edit of proof.edits) {
    result += proof.source.slice(start,edit.start) + (edit.enabled ? edit.after : edit.before);
    start = edit.end;
  }
  return result + proof.source.slice(start);
}

function proofText(proof) {
  const notes = proof.edits.map(e=>(e.enabled?'':'［原文を採用］')+e.before+' → '+e.after+'（'+e.reason+'）');
  return [corrected(proof), ...notes, ...proof.questions].join('\n\n');
}

function showProof(body, message, index, chatId) {
  const proof = message.proof;
  body.replaceChildren(make('strong','','校正後の全文'),make('div','proof-copy',corrected(proof)));
  body.append(make('strong','','変更点と理由'));
  if (!proof.edits.length) body.append(make('div','','反映した修正はありません。'));
  proof.edits.forEach((edit,i) => {
    const row = make('div','proof-edit','');
    const diff = make('div','',edit.before+' → '+(edit.after||'（削除）'));
    const toggle = make('button','',edit.enabled?'この修正を戻す':'修正を再反映');
    toggle.onclick = async () => {
      if (controller) return;
      toggle.disabled = true;
      try {
        await navigator.locks.request('save-'+chatId,async()=>{
          const key = 'chat-'+chatId;
          const chat = (await chrome.storage.local.get(key))[key];
          const saved = chat?.messages[index];
          if (!saved?.proof) throw Error('履歴を読み直してください。');
          saved.proof.edits[i].enabled = !edit.enabled;
          saved.text = proofText(saved.proof);
          chat.updated = Date.now();
          await chrome.storage.local.set({[key]:chat});
          chats[chatId]=chat;
          if(current===chatId){
            displayed=chat;
            showProof(body,saved,index,chatId);
            historyList();
          }
        });
      } catch(e){el('notice').textContent='変更を保存できませんでした。'+e.message;}
      finally {toggle.disabled=false;}
    };
    row.append(diff,make('div','reason',edit.reason),toggle);body.append(row);
  });
  if(proof.questions.length) body.append(make('strong','','著者に確認'),make('div','',proof.questions.join('\n')));
}
