"use client";

import { useRef, useState } from "react";
import type { Editor } from "tldraw";
import { placeImage } from "../lib/board-media";

const plates = [
  ["Full body · Organ systems I","102_Organ_Systems_of_Body(Page1)"],
  ["Full body · Organ systems II","102_Organ_Systems_of_Body(Page2)"],
  ["Full body · Axial skeleton","701_Axial_Skeleton-01"],
  ["Animal cell and organelles","0312_Animal_Cell_and_Components"],
  ["Heart chambers and vessels","2008_Internal_Anatomy_of_the_HeartN"],
  ["Digestive system","2401_Components_of_the_Digestive_System"],
  ["Lungs and airways","2312_Gross_Anatomy_of_the_Lungs"],
];

export function Anatomy({editor}:{editor:Editor}) {
  const [index,setIndex]=useState(0);
  const [zoom,setZoom]=useState(100);
  const [ready,setReady]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const image=useRef<HTMLImageElement>(null);
  const [name,file]=plates[index];
  const src="/anatomy/"+file+".jpg";
  function viewer(expanded:boolean) {
    return <>
      <label>Biology diagrams<select value={index} onChange={event=>{
        setReady(false);
        setIndex(Number(event.target.value));
        setZoom(100);
      }}>{plates.map(([title],i)=><option value={i} key={title}>{title}</option>)}</select></label>
      <div className="atlas-controls">
        <button disabled={zoom<=25} onClick={()=>setZoom(zoom-25)} aria-label="Zoom out">−</button>
        <button onClick={()=>setZoom(100)} title="Reset zoom">{zoom}%</button>
        <button disabled={zoom>=600} onClick={()=>setZoom(zoom+25)} aria-label="Zoom in">+</button>
        <button onClick={()=>expanded?dialog.current?.close():dialog.current?.showModal()}>{expanded?"Close":"Expand"}</button>
      </div>
      <div className="atlas-view" key={file} tabIndex={0}>
        <img ref={expanded?undefined:image} src={src} alt={name} onLoad={()=>{if(!expanded)setReady(true);}}
          style={{width:zoom+"%",maxWidth:"none",height:"auto"}}/>
      </div>
      <small><a href="https://github.com/openstax/osbooks-anatomy-physiology" target="_blank" rel="noreferrer">OpenStax · Anatomy and Physiology 2e</a> · <a href="/anatomy/LICENSE.txt" target="_blank">CC BY-NC-SA</a></small>
    </>;
  }
  return <section className="model-card">{viewer(false)}
    <button disabled={!ready} className="primary" onClick={()=>{
      const img=image.current;
      if(img?.naturalWidth) placeImage(editor,{name:name+" · OpenStax Anatomy and Physiology 2e · CC BY-NC-SA",src,type:"image/jpeg",width:img.naturalWidth,height:img.naturalHeight});
    }}>Insert diagram</button>
    <dialog ref={dialog} className="atlas-dialog" aria-label="Expanded anatomy diagram">{viewer(true)}</dialog>
  </section>;
}
