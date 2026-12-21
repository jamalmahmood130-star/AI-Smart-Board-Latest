import { useRef, useState } from "react";
import { useValue, type Editor } from "tldraw";
import { placeImage } from "../lib/board-media";

function fillRegion(ctx:CanvasRenderingContext2D, x:number, y:number, color:string) {
  const {width,height}=ctx.canvas;
  const pixels=ctx.getImageData(0,0,width,height);
  const data=pixels.data;
  const origin=y*width+x;
  const [r,g,b]=data.slice(origin*4,origin*4+3);
  const rgb=parseInt(color.slice(1),16);
  const queue=new Int32Array(width*height);
  const seen=new Uint8Array(queue.length);
  let count=0;
  function add(i:number) {
    if(seen[i]) return;
    seen[i]=1;
    const offset=i*4;
    if(Math.max(Math.abs(data[offset]-r),Math.abs(data[offset+1]-g),Math.abs(data[offset+2]-b))>32) return;
    queue[count++]=i;
  }
  add(origin);
  for(let n=0;n<count;n++) {
    const i=queue[n];
    data.set([rgb>>16,(rgb>>8)&255,rgb&255,255],i*4);
    if(i%width) add(i-1);
    if(i%width<width-1) add(i+1);
    if(i>=width) add(i-width);
    if(i<queue.length-width) add(i+width);
  }
  ctx.putImageData(pixels,0,0);
}

export function DiagramPaint({editor}:{editor:Editor}) {
  const modal=useRef<HTMLDialogElement>(null);
  const canvas=useRef<HTMLCanvasElement>(null);
  const [color,setColor]=useState("#54c7aa");
  const [status,setStatus]=useState("");
  const [history,setHistory]=useState<ImageData[]>([]);
  const selected=useValue("paint selection",()=>editor.getSelectedShapeIds(),[editor]);
  async function open() {
    modal.current?.showModal();
    setHistory([]);
    if(!selected.length) {setStatus("Select a diagram or pen strokes, then choose Paint.");return;}
    setStatus("Preparing diagram…");
    try {
      const bounds=editor.getShapesPageBounds(selected);
      if(!bounds) throw new Error();
      const scale=Math.min(3,1600/(Math.max(bounds.w,bounds.h)+32));
      const {blob}=await editor.toImage(selected,{format:"png",background:true,darkMode:false,padding:12,scale,pixelRatio:1});
      const bitmap=await createImageBitmap(blob);
      const target=canvas.current;
      if(target) {
        target.width=bitmap.width;
        target.height=bitmap.height;
        target.getContext("2d")!.drawImage(bitmap,0,0);
      }
      bitmap.close();
      setStatus("");
    } catch {setStatus("Could not open this diagram. Try a smaller selection.");}
  }
  return <>
    <button onClick={open}>Paint</button>
    <dialog className="paint-dialog" ref={modal} aria-label="Paint diagram">
      <button className="secondary" onClick={()=>modal.current?.close()}>Close</button>
      {status && <p role="status">{status}</p>}
      <div hidden={!!status}>
        <label>Fill colour<input type="color" value={color} onChange={e=>setColor(e.target.value)}/></label>
        <p>Click a region to fill connected areas of similar colour.</p>
        <canvas ref={canvas} onPointerDown={e=>{
          const target=e.currentTarget;
          const box=target.getBoundingClientRect();
          const ctx=target.getContext("2d")!;
          const previous=ctx.getImageData(0,0,target.width,target.height);
          setHistory(old=>[...old.slice(-4),previous]);
          fillRegion(ctx,Math.floor((e.clientX-box.left)*target.width/box.width),
            Math.floor((e.clientY-box.top)*target.height/box.height),color);
        }}/>
        <button className="secondary" disabled={!history.length} onClick={()=>{
          canvas.current?.getContext("2d")?.putImageData(history[history.length-1],0,0);
          setHistory(history.slice(0,-1));
        }}>Undo fill</button>
        <button className="primary" onClick={()=>{
          const target=canvas.current!;
          placeImage(editor,{name:"Painted diagram",src:target.toDataURL(),type:"image/png",width:target.width,height:target.height});
          modal.current?.close();
        }}>Insert painted copy</button>
      </div>
    </dialog>
  </>;
}
