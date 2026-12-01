import { errorText } from '../shared/error-text';
import React,{useEffect,useRef,useState} from 'react';
import type {DeepLUsage} from '../shared/types';
const placeholder='./help/deepl/placeholder.svg';
export const deepLGuideSteps:{title:string;body:string;image:string;alt:string}[]=[
 {title:'Velg gratisplanen for API',body:'Trykk «Åpne DeepL i nettleseren». På siden «Find your perfect plan» velger du fanen «API». Under planen «Developer» trykker du «Sign up for free». Planen er gratis og gir deg 1 million tegn å oversette.',image:'./help/deepl/step-1.png',alt:'DeepLs planside med fanen API og knappen «Sign up for free» markert'},
 {title:'Opprett en konto',body:'Skriv inn e-postadressen din og et passord på minst 8 tegn, og trykk «Sign up». Du kan også bruke Google eller Apple. Bekreft e-postadressen hvis DeepL sender deg en e-post. Har du allerede en konto, trykker du «Log in».',image:'./help/deepl/step-2.png',alt:'Skjemaet «Sign up» hos DeepL med knappen markert'},
 {title:'Fyll inn navn og adresse',body:'Velg land og fyll inn navn og adresse. Developer-planen er helt gratis, og du trenger ikke betalingskort. Trykk «Start building for free».',image:'./help/deepl/step-3.png',alt:'Skjemaet «Your plan details» med knappen «Start building for free» markert'},
 {title:'Kopier nøkkelen',body:'Nå kommer du til startsiden hos DeepL. Under «Target language» velger du «Norwegian (NB)», slik at DeepL oversetter til norsk bokmål. Trykk så «Copy key» for å kopiere API-nøkkelen din. Nøkkelen slutter på «:fx».',image:'./help/deepl/step-4.png',alt:'Startsiden hos DeepL med knappen «Copy key» markert'},
 {title:'Finn nøkkelen senere',body:'Trenger du nøkkelen igjen? Logg inn hos DeepL, åpne «Account» og fanen «API Keys & Limits». Trykk kopiknappen ved siden av nøkkelen.',image:'./help/deepl/step-5.png',alt:'Fanen «API Keys & Limits» med kopiknappen markert'},
 {title:'Se forbruket (valgfritt)',body:'I fanen «API Usage» ser du hvor mange tegn du har brukt. Solside viser også forbruket øverst i vinduet når DeepL er koblet til.',image:'./help/deepl/step-6.png',alt:'Fanen «API Usage» hos DeepL markert'},
 {title:'Lim inn nøkkelen i Solside',body:'Lim inn nøkkelen i feltet under (Ctrl+V) og trykk «Test og lagre». Solside sjekker at nøkkelen virker før den lagres. Senere finner du denne veiledningen og forbruket ditt under Innstillinger → DeepL, som på bildet.',image:'./help/deepl/step-7.png',alt:'Innstillinger i Solside med DeepL-delen markert'}
];
const usageText=(usage:DeepLUsage)=>usage.limit?`Tilkoblet! ${usage.count.toLocaleString('nb-NO')} av ${usage.limit.toLocaleString('nb-NO')} tegn brukt`:`Tilkoblet! ${usage.count.toLocaleString('nb-NO')} tegn brukt`;
export function DeepLGuide({onClose,onConnected}:{onClose:()=>void;onConnected:(usage:DeepLUsage)=>void}) {
 const dialog=useRef<HTMLDialogElement>(null);const [step,setStep]=useState(0);const [key,setKey]=useState('');const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');const [problem,setProblem]=useState<'rejected'|'network'|'other'|''>('');const [failed,setFailed]=useState<Record<number,boolean>>({});
 useEffect(()=>{const element=dialog.current!;element.showModal();return ()=>element.close();},[]);
 const current=deepLGuideSteps[step];const last=step===deepLGuideSteps.length-1;const trimmed=key.trim();
 const check=async()=>{if(busy||!trimmed||!window.desktop?.verifyAndSaveDeepLKey)return;setBusy(true);setMessage('');setProblem('');
  try{const result=await window.desktop.verifyAndSaveDeepLKey(trimmed);
   if(result.ok){setMessage(usageText(result.usage));onConnected(result.usage);}
   else if(result.kind==='rejected'){setProblem('rejected');setMessage('DeepL avviste nøkkelen. Sjekk at du kopierte hele nøkkelen.');}
   else{setProblem(result.kind==='network'?'network':'other');setMessage(result.message);}
  }catch(error){setProblem('other');setMessage(errorText(error));}finally{setBusy(false);}};
 const saveAnyway=async()=>{if(busy||!trimmed||!window.desktop?.saveDeepLKeyUnverified)return;setBusy(true);
  try{await window.desktop.saveDeepLKeyUnverified(trimmed);setProblem('');setMessage('Nøkkelen er lagret, men ikke testet.');}catch(error){setMessage(errorText(error));}finally{setBusy(false);}};
 return <dialog ref={dialog} className="save-as-dialog deepl-guide" aria-labelledby="deepl-guide-title" onCancel={event=>{event.preventDefault();onClose();}}>
  <h2 id="deepl-guide-title">Slik kobler du til DeepL</h2>
  <p className="deepl-guide-count" aria-live="polite">Steg {step+1} av {deepLGuideSteps.length}</p>
  <div className="deepl-guide-step">
   <img src={failed[step]?placeholder:current.image} alt={current.alt} onError={()=>setFailed(old=>old[step]?old:{...old,[step]:true})}/>
   <div className="deepl-guide-text"><h3>{current.title}</h3><p>{current.body}</p>
    {step===0&&<button type="button" data-help="deepl-guide-open-site" onClick={()=>void window.desktop?.openDeepLPage?.('https://www.deepl.com/pro#api')}>Åpne DeepL i nettleseren</button>}
    {last&&<div className="deepl-guide-key"><label htmlFor="deepl-guide-key">DeepL-nøkkel</label><input id="deepl-guide-key" type="password" autoComplete="off" spellCheck={false} data-help="deepl-guide-key" value={key} disabled={busy} onChange={event=>{setKey(event.target.value);setMessage('');setProblem('');}} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();void check();}}}/>
     <div className="actions"><button type="button" className="new" data-help="deepl-guide-test" disabled={busy||!trimmed} onClick={()=>void check()}>{busy?'Tester …':'Test og lagre'}</button>{problem==='network'&&<button type="button" data-help="deepl-guide-save-anyway" disabled={busy} onClick={()=>void saveAnyway()}>Lagre likevel</button>}</div>
     {message&&<p role={problem?'alert':'status'} className={problem?'save-dialog-error':'deepl-guide-ok'}>{message}</p>}</div>}
   </div>
  </div>
  <div className="actions deepl-guide-nav"><button type="button" data-help="deepl-guide-close" onClick={onClose}>Lukk</button><span className="deepl-guide-spacer"/><button type="button" data-help="deepl-guide-nav" disabled={step===0} onClick={()=>setStep(step-1)}>Forrige</button>{last?<button type="button" className="new" data-help="deepl-guide-done" onClick={onClose}>Ferdig</button>:<button type="button" className="new" data-help="deepl-guide-nav" onClick={()=>setStep(step+1)}>Neste</button>}</div>
 </dialog>;
}
