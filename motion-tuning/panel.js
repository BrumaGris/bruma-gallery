import { defaults, deviceProfile, fresh, groups, initial, readPreset, footerTiming } from './config.js';

const $ = id => document.getElementById(id);
const storageKey = 'bruma-motion-tuning-v1';
let preset = fresh(), reference = false, profile = deviceProfile(), navigate;
try {
  const saved = localStorage.getItem(storageKey);
  if (saved) preset = readPreset(JSON.parse(saved));
} catch { $('status').value = 'Использованы исходные значения.'; }
let active;
function refresh() { active = reference ? defaults(profile) : preset.profiles[profile]; }
function save() {
  refresh();
  try { localStorage.setItem(storageKey,JSON.stringify(preset)); }
  catch { $('status').value='Сохранение недоступно. Используйте Export JSON.'; }
}
const names = {cube:'01 / Cube Motion',scroll:'02 / Gallery — Scroll Motion',footer:'03 / Gallery ↔ Footer'};
const rows = [];
for(const [group,specs] of Object.entries(groups)){
  const details=document.createElement('details');
  const summary=document.createElement('summary');summary.textContent=names[group];details.append(summary);
  const fields=document.createElement('fieldset');
  for(const spec of specs){
    const row=document.createElement('div');row.className='row';
    const label=document.createElement('label');label.htmlFor=spec.key;label.textContent=spec.label;
    const input=document.createElement(spec.options?'select':'input');input.id=spec.key;
    const unit=document.createElement('span');unit.className='unit';unit.textContent=spec.unit??'';
    row.append(label,input,unit);fields.append(row);
    let slider;
    if(spec.options){
      for(const value of spec.options)input.add(new Option(value,value));
    }else{
      slider=document.createElement('input');slider.type='range';input.type='number';
      for(const control of [input,slider]){control.min=spec.min;control.max=spec.max;control.step=spec.step;}
      slider.setAttribute('aria-label',spec.label);fields.append(slider);
    }
    const readout=document.createElement('small');if(spec.ms)fields.append(readout);
    const paint=()=>{
      input.value=active[spec.key];if(slider)slider.value=input.value;
      if(spec.ms)readout.textContent=spec.ms+' → '+Math.round(spec.ms*active[spec.key])+' ms';
      fields.disabled=reference;
    };
    function change(control){
      const value=spec.options?control.value:control.valueAsNumber;
      if(!spec.options && (!Number.isFinite(value)||value<spec.min||value>spec.max)){paint();return;}
      preset.profiles[profile][spec.key]=value;save();paint();
    }
    input.onchange=()=>change(input);if(slider)slider.oninput=()=>change(slider);
    rows.push(paint);
  }
  const reset=document.createElement('button');reset.textContent='Reset группы';
  reset.onclick=()=>{for(const spec of specs)preset.profiles[profile][spec.key]=initial(profile,spec);save();render();};
  fields.append(reset);details.append(fields);$('groups').append(details);
}
function render(){
  refresh();$('profile').value=profile;
  $('compare').setAttribute('aria-pressed',String(reference));
  $('compare').textContent=reference?'Исходный · вернуть эксперимент':'Эксперимент · сравнить с исходным';
  rows.forEach(fn=>fn());
}
function updateProfile() {
  const next = deviceProfile();
  if (next !== profile) { profile = next; render(); }
}
window.addEventListener('resize', updateProfile);
for (const query of ['(pointer: coarse)', '(orientation: portrait)']) {
  matchMedia(query).addEventListener('change', updateProfile);
}
$('compare').onclick=()=>{reference=!reference;render();};
$('reset').onclick=()=>{preset=fresh();reference=false;save();render();$('status').value='Сброшены все профили.';};
$('export').onclick=()=>{
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(preset,null,2)],{type:'application/json'}));
  a.download='bruma-motion-tuning.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
$('import').onclick=()=>$('file').click();
$('file').onchange=async()=>{
  try{const imported=readPreset(JSON.parse(await $('file').files[0].text()));preset=imported;reference=false;save();render();$('status').value='Пресет загружен.';}
  catch(e){$('status').value='Ошибка пресета: '+e.message;}finally{$('file').value='';}
};
$('collapse').onclick=()=>{const body=$('body');body.hidden=!body.hidden;$('collapse').setAttribute('aria-expanded',String(!body.hidden));$('collapse').textContent=body.hidden?'Открыть':'Свернуть';};
const panel=document.querySelector('aside');
$('hide').onclick=()=>{panel.hidden=true;$('site').focus();};
function shortcut(e){if(e.altKey && e.code==='KeyM'){e.preventDefault();e.stopImmediatePropagation();panel.hidden=!panel.hidden;if(!panel.hidden)$('collapse').focus();}}
window.addEventListener('keydown',shortcut,true);
const destinations={opening:'Opening',dream:'DREAM',prompt:'PROMPT',0:'Перед PROMPT → CONTROL',1:'ControlNet',2:'Inpainting',5:'Перед CONTROL → PRECISION',6:'Typography',7:'Style Reference',8:'Character Reference',product:'PRODUCT',start:'Gallery · начало',end:'Gallery · конец',footer:'Footer'};
for(const [key,name] of Object.entries(destinations))$('jump').add(new Option(name,key));
$('jump').onchange=async()=>{
  const key=$('jump').value;if(!key)return;
  $('jump').disabled=true;
  try {const ok=await navigate(key);$('status').value=ok?'':'Завершите текущий переход.';}
  catch(e){$('status').value=e.message;}finally{$('jump').value='';$('jump').disabled=false;}
};
render();
window.motionLab={
  get values(){return active;}, footerTiming:(...args)=>footerTiming(active,...args),
  connect(fn){navigate=fn;$('jump').disabled=false;}, shortcut,
};
$('site').src='/?motion-session=1';
