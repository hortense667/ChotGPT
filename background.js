chrome.action.onClicked.addListener(() => chrome.tabs.create({url: "index.html"}));
chrome.runtime.onInstalled.addListener(async () => {
  await chrome.contextMenus.removeAll();
  for (const [id,title] of Object.entries({proof:"理由つき校正",draft:"原稿について相談",mail:"メールを整理・作成",memo:"会議メモを整理・作成",translate:"翻訳"})) {
    chrome.contextMenus.create({id,title,contexts:["selection"]});
  }
});
chrome.contextMenus.onClicked.addListener(async info => {
  const key = "selection-" + crypto.randomUUID();
  await chrome.storage.session.set({[key]: {mode:info.menuItemId,text:info.selectionText}});
  await chrome.tabs.create({url:"index.html#" + key});
});
