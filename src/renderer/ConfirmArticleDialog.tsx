import React, { useEffect, useRef } from 'react';

export function ConfirmArticleDialog({ title, detail, action, actionHelp = 'confirm-action', cancelHelp = 'confirm-cancel', onConfirm, onCancel }: {
 title: string;
 detail: string;
 action: string;
 actionHelp?: string;
 cancelHelp?: string;
 onConfirm: () => void;
 onCancel: () => void;
}) {
 const dialog = useRef<HTMLDialogElement>(null);
 useEffect(() => {
  const element = dialog.current!;
  element.showModal();
  return () => element.close();
 }, []);
 return <dialog ref={dialog} className="save-as-dialog" aria-labelledby="confirm-article-title"
  onCancel={event => { event.preventDefault(); onCancel(); }}>
  <h2 id="confirm-article-title">{title}</h2>
  <p>{detail}</p>
  <div className="actions">
   <button type="button" autoFocus data-help={cancelHelp} onClick={onCancel}>Avbryt</button>
   <button type="button" className="new" data-help={actionHelp} onClick={onConfirm}>{action}</button>
  </div>
 </dialog>;
}
