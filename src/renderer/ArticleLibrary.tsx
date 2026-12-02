import React,{useEffect,useState} from 'react';
import type {Project} from '../shared/types';
import {TrashIcon} from './DeleteArticleDialog';
import {displayTitle} from '../shared/project';
export function ArticleLibrary({articles,activeId,draft,query,busy,onOpen,onDelete}:{articles:Project[];activeId:string;draft?:Project;query:string;busy:boolean;onOpen:(p:Project)=>void;onDelete:(p:Project[])=>void}) {
 const [selected,setSelected]=useState<Set<string>>(new Set());const [anchor,setAnchor]=useState<string>();
 const [selectMode,setSelectMode]=useState(false);
 function clearSelection(){setSelected(new Set());setAnchor(undefined);setSelectMode(false);}
 const visible=articles.filter(p=>p.title.toLowerCase().includes(query.toLowerCase())).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)||a.id.localeCompare(b.id));
 // Selection is scoped to the visible library; hidden/deleted rows cannot be
 // silently included in a later destructive action.
 useEffect(()=>{const ids=new Set(visible.map(p=>p.id));if(selected.size && ![...selected].some(id=>ids.has(id)))setSelectMode(false);setSelected(old=>new Set([...old].filter(id=>ids.has(id))));if(anchor&&!ids.has(anchor))setAnchor(undefined);},[articles,query]);
 function select(id:string,range:boolean){setSelected(old=>{if(range&&anchor){const a=visible.findIndex(p=>p.id===anchor),b=visible.findIndex(p=>p.id===id);if(a>=0&&b>=0)return new Set(visible.slice(Math.min(a,b),Math.max(a,b)+1).map(p=>p.id));}const next=new Set(old);next.has(id)?next.delete(id):next.add(id);return next;});if(!range||!anchor)setAnchor(id);}
 const chosen=visible.filter(p=>selected.has(p.id));
 return <div className="library" role="region" aria-label="Artikkelbibliotek" tabIndex={0} onKeyDown={event=>{
  if(event.key==='Escape'){clearSelection();event.preventDefault();}
  if(event.ctrlKey&&event.key.toLowerCase()==='a'){event.preventDefault();setSelected(new Set(visible.map(p=>p.id)));}
 }}>{visible.length>1&&!selectMode&&!chosen.length&&<button type="button" className="library-select-mode" data-help="library-select" onClick={()=>setSelectMode(true)}>Velg flere</button>}{(selectMode||chosen.length>0)&&<div className="library-selection-bar"><strong>{chosen.length} valgt</strong><button data-help="library-delete-selected" disabled={busy||!chosen.length} onClick={()=>onDelete(chosen)}>Slett valgte</button><button data-help="library-clear-selection" aria-label="Fjern valget" onClick={clearSelection}>Avslutt valg</button></div>}{draft&&<div className="selected article library-draft" aria-current="true"><strong>{displayTitle(draft.title)}</strong><small>Ulagret utkast</small></div>}{visible.map(p=><div className={'library-item'+(selected.has(p.id)?' multi-selected':'')} key={p.id}><button aria-pressed={selectMode||chosen.length>0 ? selected.has(p.id) : undefined} data-help="library-article" className={p.id===activeId?'selected article':'article'} aria-current={p.id===activeId?'true':undefined} onClick={event=>{if(selectMode||event.ctrlKey||event.shiftKey){select(p.id,event.shiftKey);return;}setSelected(new Set());setAnchor(p.id);onOpen(p);}}><strong>{displayTitle(p.title)}</strong><small className="article-meta">
   {p.id===activeId && <span className="open-indicator">Åpen</span>}
   {selected.has(p.id) && <span className="selection-indicator">✓ Valgt</span>}
   {new Date(p.updatedAt).toLocaleDateString('nb-NO')}
  </small></button><button className="delete-action" data-help="library-delete" aria-label={'Slett '+displayTitle(p.title)} title={'Slett '+displayTitle(p.title)} disabled={busy} onClick={()=>onDelete([p])}><TrashIcon/></button></div>) }{!articles.length&&<p className="empty">Lagrede artikler vises her.<br/>Lagre den første artikkelen din for å komme i gang.</p>}</div>;
}
