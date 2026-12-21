"use client";

import { useEffect, useRef, useState } from "react";
import type { Editor } from "tldraw";
import type { Subject } from "../lib/lectures";
import { placeImage } from "../lib/board-media";

type Point = [number, number, number];
type Model = { title: string; paths: Point[][]; atoms?: Point[]; caption: string };
function modelFor(subject: Subject): Model {
  const paths: Point[][] = [];
  if (subject === "Maths") {
    for (let i=-4;i<=4;i++) {
      const row: Point[] = [], column: Point[] = [];
      for (let j=-4;j<=4;j++) {
        const height=(i*i-j*j)/12;
        row.push([i/2,height,j/2]); column.push([j/2,-height,i/2]);
      }
      paths.push(row,column);
    }
    return {title:"Saddle surface",paths,caption:"Height increases along x and decreases along z."};
  }
  if (subject === "Physics") {
    const orbit: Point[] = [];
    for(let i=0;i<=180;i++) {
      const t=i*Math.PI/30;
      orbit.push([Math.cos(t),i/50-1.8,Math.sin(t)]);
    }
    return {title:"Charged particle in a magnetic field",paths:[orbit,[[0,-2,0],[0,2,0]]],caption:"The axial velocity stays constant as the transverse velocity rotates."};
  }
  if(subject === "Chemistry") {
    const atoms: Point[]=[[1,1,1],[1,-1,-1],[-1,1,-1],[-1,-1,1]];
    return {title:"Tetrahedral methane",paths:atoms.map(p=>[[0,0,0],p]),atoms:[[0,0,0],...atoms],caption:"Four C–H bonds point toward tetrahedron vertices, about 109.5° apart."};
  }
  const strands: Point[][]=[[],[]];
  for(let i=0;i<=80;i++) {
    const a=i*Math.PI/20, y=i/22-1.8;
    const p: Point=[Math.cos(a),y,Math.sin(a)], q: Point=[-p[0],y,-p[2]];
    strands[0].push(p); strands[1].push(q);
    if(i%4===0) paths.push([p,q]);
  }
  return {title:"DNA double helix",paths:[...strands,...paths],caption:"The two backbones wind around paired bases. Dimensions are schematic."};
}

export function SubjectModel({subject,editor}:{subject:Subject;editor:Editor}) {
  const canvas=useRef<HTMLCanvasElement>(null);
  const [flat,setFlat]=useState(false);
  const [angle,setAngle]=useState(30);
  const title=modelFor(subject).title;
  useEffect(()=>{
    const ctx=canvas.current?.getContext("2d");
    if(!ctx) return;
    const model=modelFor(subject);
    const yaw=flat?0:angle*Math.PI/180, tilt=flat?0:0.34;
    function project([x,y,z]:Point) {
      const depth=x*Math.sin(yaw)+z*Math.cos(yaw);
      return [320+85*(x*Math.cos(yaw)-z*Math.sin(yaw)),224-85*(y*Math.cos(tilt)-depth*Math.sin(tilt))];
    }
    ctx.fillStyle="#f0f8f5";ctx.fillRect(0,0,640,460);
    model.paths.forEach((path,index)=>{
      ctx.beginPath();ctx.strokeStyle=index%2?"#19778a":"#21634f";ctx.lineWidth=3;
      path.forEach((p,i)=>{const [x,y]=project(p);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});ctx.stroke();
    });
    model.atoms?.forEach((p,i)=>{const [x,y]=project(p);ctx.beginPath();ctx.arc(x,y,i?9:16,0,2*Math.PI);ctx.fillStyle=i?"#ce7634":"#184c48";ctx.fill();});
    ctx.fillStyle="#163d35";ctx.font="600 20px system-ui";ctx.fillText(model.title,18,436);
  },[subject,flat,angle]);
  return <section className="model-card"><h3>{title}</h3>
    <label>Diagram view<select value={flat?"2":"3"} onChange={e=>setFlat(e.target.value==="2")}><option value="3">3D model</option><option value="2">2D front projection</option></select></label>
    <canvas ref={canvas} width={640} height={460} aria-label={title} role="img"/>
    {!flat && <label>Rotation · {angle}°<input type="range" min="0" max="360" value={angle} onChange={e=>setAngle(Number(e.target.value))}/></label>}
    <p>{modelFor(subject).caption}</p><button className="secondary" onClick={()=>{if(canvas.current)placeImage(editor,{name:title,src:canvas.current.toDataURL(),type:"image/png",width:640,height:460});}}>Insert this view</button>
  </section>;
}
