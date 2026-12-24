import './style.css'
import { parse, write } from 'ids-input'
import { composerPreview, drawingSvg } from '@han-compose/composer'

const COMPOSER_BASES={
  sans:'https://composer.glyphatlas.org/c66fb03ecbf9-sans-compose-layout-v4-f7+siblings/',
  serif:'https://composer.glyphatlas.org/bdfd736a5724-serif-compose-layout-v4-serif-f7+siblings/',
  fangsong:'https://composer.glyphatlas.org/bb670569f8ae-fangsong-compose-layout-v4-fangsong-f7/',
  regular:'https://composer.glyphatlas.org/bb670569f8ae-regular-compose-layout-v4-regular-f7/'
}
const $=s=>document.querySelector(s),rawPanel=$('#raw-panel'),renderPanel=$('#render-panel'),rawInput=$('#raw-input'),renderInput=$('#render-input'),preview=$('#preview'),status=$('#status'),rawMode=$('#raw-mode'),renderMode=$('#render-mode'),fontSelect=$('#font'),sizeInput=$('#font-size')
let mode='render',sequence=new URLSearchParams(location.search).get('ids')||'',fontStyle='sans',fontSize=128,renderer=null,revision=0,lastSvg='',composing=false
function syncAddress(){const url=new URL(location.href);if(sequence)url.searchParams.set('ids',sequence);else url.searchParams.delete('ids');history.replaceState(null,'',url)}
function setSequence(value,render=true){sequence=value;rawInput.value=value;if(renderInput.textContent!==value)renderInput.textContent=value;syncAddress();if(render)scheduleRender()}
function setMode(next){mode=next;const raw=next==='raw';rawPanel.hidden=!raw;renderPanel.hidden=raw;rawMode.setAttribute('aria-pressed',String(raw));renderMode.setAttribute('aria-pressed',String(!raw));if(raw){rawInput.value=sequence;rawInput.focus();rawInput.setSelectionRange(sequence.length,sequence.length)}else{renderInput.focus();scheduleRender()}}
function setStatus(message){status.textContent=message}
function getRenderer(){if(!renderer)renderer=composerPreview({base:COMPOSER_BASES[fontStyle],fontStyle,separate:false});return renderer}
async function scheduleRender(){
 const current=++revision;preview.replaceChildren();lastSvg=''
 if(!sequence.trim()){setStatus('输入 IDS 序列以生成字形');return}
 let parsed;try{parsed=parse(sequence)}catch(error){setStatus('IDS 解析失败：'+(error?.message||String(error)));return}
 if(parsed.problem||!parsed.tree){setStatus('IDS 序列不完整或格式无效');return}
 setStatus('正在组合字形…')
 try{const drawing=await getRenderer()(sequence);if(current!==revision)return
  const svg=drawingSvg(drawing,{size:fontSize,ink:'#111111',background:null});lastSvg=svg
  const doc=new DOMParser().parseFromString(svg,'image/svg+xml'),node=document.importNode(doc.documentElement,true)
  node.classList.add('glyph');node.style.setProperty('--glyph-size',fontSize+'px');node.setAttribute('width',String(fontSize));node.setAttribute('height',String(fontSize));preview.append(node)
  setStatus(drawing.missing?.length?'已渲染，部分部件缺少字形数据':'已完成')
 }catch(error){if(current===revision)setStatus('渲染失败：'+(error?.message||String(error)))}
}
function removeLastLeaf(part){
 if(part==null||typeof part==='string')return{value:'',changed:Boolean(part)}
 if(!Array.isArray(part.parts))return{value:'',changed:false}
 const parts=part.parts.map(item=>item)
 for(let i=parts.length-1;i>=0;i--){const result=removeLastLeaf(parts[i]);if(result.changed){if(result.value==='')parts.splice(i,1);else parts[i]=result.value;return{value:parts.length?{...part,parts}:'',changed:true}}}
 return{value:'',changed:false}
}
function handleRenderKeydown(event){
 if(event.key==='Backspace'&&!event.shiftKey&&!event.ctrlKey&&!event.metaKey){event.preventDefault();const parsed=parse(sequence,{open:true});if(!parsed.tree)return;const result=removeLastLeaf(parsed.tree);setSequence(result.changed?(typeof result.value==='string'?result.value:write(result.value)):'')}
 if(event.key==='Enter'){event.preventDefault();setSequence(sequence+'\n')}
}
rawInput.addEventListener('input',()=>setSequence(rawInput.value,false))
renderInput.addEventListener('input',()=>{if(!composing)setSequence(renderInput.textContent||'')})
renderInput.addEventListener('compositionstart',()=>{composing=true})
renderInput.addEventListener('compositionend',()=>{composing=false;setSequence(renderInput.textContent||'')})
renderInput.addEventListener('keydown',handleRenderKeydown)
rawMode.addEventListener('click',()=>setMode('raw'));renderMode.addEventListener('click',()=>setMode('render'))
fontSelect.addEventListener('change',()=>{fontStyle=fontSelect.value;renderer=null;scheduleRender()})
sizeInput.addEventListener('change',()=>{fontSize=Math.max(16,Math.min(512,Number(sizeInput.value)||128));sizeInput.value=String(fontSize);scheduleRender()})
$('#download').addEventListener('click',()=>{
 if(!lastSvg){setStatus('当前没有可下载的渲染图');return}
 const url=URL.createObjectURL(new Blob([lastSvg],{type:'image/svg+xml;charset=utf-8'})),image=new Image()
 image.onload=()=>{const canvas=document.createElement('canvas');canvas.width=fontSize*2;canvas.height=fontSize*2;const context=canvas.getContext('2d');context.clearRect(0,0,canvas.width,canvas.height);context.drawImage(image,0,0,canvas.width,canvas.height);URL.revokeObjectURL(url);canvas.toBlob(png=>{if(!png){setStatus('PNG 导出失败');return}const fileUrl=URL.createObjectURL(png),link=document.createElement('a');link.href=fileUrl;link.download='hanify-glyph.png';link.click();URL.revokeObjectURL(fileUrl);setStatus('PNG 已生成')},'image/png')}
 image.onerror=()=>{URL.revokeObjectURL(url);setStatus('PNG 导出失败')};image.src=url
})
setSequence(sequence,false);setMode('render');if(sequence)scheduleRender()
