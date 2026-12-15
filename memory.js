'use strict';
const LS_DATA='goldy.notepad.v1';
const LS_LANG='goldy.notepad.lang';

const I18N={
  zh:{
    editor:'写备忘', noteLabel:'内容', placeholder:'记下今天的想法、待办和提醒…',
    save:'保存备忘', cancel:'取消', update:'更新备忘', list:'我的备忘',
    empty:'还没有备忘，写下第一条吧。', deleteConfirm:'删除这条备忘？', edit:'编辑', del:'删除',
    allDates:'显示全部日期', noDateNotes:'这个时段没有备忘。', mainNav:'主菜单', localNotice:'备忘仅保存在本机。'
  },
  en:{
    editor:'New Note', noteLabel:'Content', placeholder:'Write ideas, to-dos and reminders…',
    save:'Save Note', cancel:'Cancel', update:'Update Note', list:'My Notes',
    empty:'No notes yet. Write your first one.', deleteConfirm:'Delete this note?', edit:'Edit', del:'Delete',
    allDates:'Show all dates', noDateNotes:'No notes in this period.', mainNav:'Main menu', localNotice:'Notes are stored on this device.'
  }
};

let lang = localStorage.getItem(LS_LANG) || 'zh';
if(!I18N[lang]) lang='zh';
let notes = load();
let editingId = null;
let selectedTime = GoldyTime.local(new Date());
let period = 'day';
let restrictDates = false;
const timeHost = document.getElementById('memory-time');
const mainNav = document.getElementById('memory-nav');

function drawTime(){
  timeHost.innerHTML = GoldyTime.markup({value:selectedTime,period,lang,theme:'gold'});
}

function showPage(page){
  document.getElementById('editorPanel').hidden = page !== 'editor';
  document.getElementById('listPanel').hidden = page !== 'list';
  for(const button of mainNav.querySelectorAll('[data-page]')){
    if(button.dataset.page === page) button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  }
}

function load(){
  try{
    const raw=localStorage.getItem(LS_DATA);
    const arr=raw?JSON.parse(raw):[];
    return Array.isArray(arr)?arr.filter(n=>n&&typeof n.text==='string'):[];
  }catch(e){return []}
}
function persist(){
  try{localStorage.setItem(LS_DATA,JSON.stringify(notes))}catch(e){}
}
function t(key){return I18N[lang][key]||I18N.zh[key]||''}
function uid(){return (crypto.randomUUID&&crypto.randomUUID())||Date.now().toString(36)+Math.random().toString(36).slice(2)}

function fmtTime(ts){
  const d=new Date(ts);
  const p=n=>String(n).padStart(2,'0');
  return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function applyLang(){
  document.documentElement.lang = lang==='en'?'en':'zh-CN';
  mainNav.setAttribute('aria-label',t('mainNav'));
  document.getElementById('noteLabel').textContent=t('noteLabel');
  document.getElementById('noteInput').placeholder=t('placeholder');
  document.getElementById('cancelBtn').hidden = !editingId;
  document.querySelectorAll('[data-i18n]').forEach(el=>{el.textContent=t(el.dataset.i18n)});
  document.getElementById('saveBtn').textContent = editingId ? t('update') : t('save');
}

function render(){
  const list=document.getElementById('noteList');
  const empty=document.getElementById('emptyState');
  list.replaceChildren();
  const [from,to] = GoldyTime.range(GoldyTime.parse(selectedTime),period);
  const visible = restrictDates ? notes.filter(note=>note.created>=from&&note.created<to) : notes.slice();
  document.getElementById('clearDate').hidden = !restrictDates;
  document.getElementById('emptyMessage').textContent = t(restrictDates?'noDateNotes':'empty');
  empty.hidden = visible.length>0;
  visible.sort((a,b)=>b.created-a.created).forEach(n=>{
    const card=document.createElement('article');
    card.className='note';

    const text=document.createElement('p');
    text.className='note-text';
    text.textContent=n.text;

    const meta=document.createElement('div');
    meta.className='note-meta';
    const time=document.createElement('span');
    time.className='note-time';
    time.textContent=fmtTime(n.created);
    const ops=document.createElement('div');
    ops.className='note-ops';

    const editBtn=document.createElement('button');
    editBtn.type='button'; editBtn.className='edit';
    editBtn.setAttribute('aria-label',t('edit'));
    editBtn.title=t('edit');
    editBtn.innerHTML='✏️';
    editBtn.addEventListener('click',()=>startEdit(n.id));

    const delBtn=document.createElement('button');
    delBtn.type='button'; delBtn.className='del';
    delBtn.setAttribute('aria-label',t('del'));
    delBtn.title=t('del');
    delBtn.innerHTML='🗑';
    delBtn.addEventListener('click',()=>removeNote(n.id));

    ops.append(editBtn,delBtn);
    meta.append(time,ops);
    card.append(text,meta);
    list.append(card);
  });
}

function startEdit(id){
  const n=notes.find(x=>x.id===id);
  if(!n)return;
  editingId=id;
  document.getElementById('noteInput').value=n.text;
  applyLang();
  showPage('editor');
  document.getElementById('noteInput').focus();
}

function removeNote(id){
  if(!confirm(t('deleteConfirm')))return;
  notes=notes.filter(x=>x.id!==id);
  if(editingId===id)clearEditor();
  persist(); render();
}

function clearEditor(){
  editingId=null;
  document.getElementById('noteInput').value='';
  applyLang();
}

function saveNote(){
  const input=document.getElementById('noteInput');
  const text=input.value.trim();
  if(!text)return;
  if(editingId){
    const n=notes.find(x=>x.id===editingId);
    if(n){n.text=text;n.updated=Date.now()}
  }else{
    notes.push({id:uid(),text,created:Date.now(),updated:Date.now()});
  }
  persist(); clearEditor();
  restrictDates=false;
  render();
  showPage('list');
}

document.getElementById('saveBtn').addEventListener('click',saveNote);
document.getElementById('cancelBtn').addEventListener('click',clearEditor);
mainNav.addEventListener('click',event=>{
  const button=event.target.closest('[data-page]');
  if(button)showPage(button.dataset.page);
});
timeHost.addEventListener('goldy:timechange',event=>{
  ({value:selectedTime,period}=event.detail);
  restrictDates=true;
  showPage('list');
  drawTime();
  render();
});
document.getElementById('clearDate').addEventListener('click',()=>{
  restrictDates=false;
  render();
});

function updateLanguage(value){
  lang=value;
  applyLang();
  drawTime();
  render();
}
window.GoldyOnboardingAdapter={
  themePalette:{gold:['gold','月光暖金','Moonlight Gold','#E4AC53','#805216','#D7B579','#FFF5DD','#F0CF8A']},
  openSettings(){window.GoldyOnboarding?.openTheme?.()},
  set(value){localStorage.setItem(LS_LANG,value)},
  afterSet:updateLanguage,
  restore:updateLanguage
};
updateLanguage(lang);
