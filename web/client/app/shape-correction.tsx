import { createShapeId, getPointsFromDrawSegments, useValue, type Editor } from "tldraw";

type Point = [number,number];
import { CategoryMenu } from "./category-menu";

function polygon(count:number, star=false) {
  return Array.from({length:count},(_,i)=>{
    const angle=2*Math.PI*i/count-Math.PI/2;
    const radius=star && i%2 ? 0.22 : 0.5;
    return [0.5+radius*Math.cos(angle),0.5+radius*Math.sin(angle)];
  });
}
const outlines = {
  pentagon: polygon(5),
  hexagon: polygon(6),
  octagon: polygon(8),
  star: polygon(10,true),
  trapezoid: [[0.2,0],[0.8,0],[1,1],[0,1]],
  "arrow-right": [[0,0.3],[0.55,0.3],[0.55,0],[1,0.5],[0.55,1],[0.55,0.7],[0,0.7]],
  "arrow-left": [[1,0.3],[0.45,0.3],[0.45,0],[0,0.5],[0.45,1],[0.45,0.7],[1,0.7]],
  rectangle: [[0,0],[1,0],[1,1],[0,1]],
  triangle: [[0.5,0],[1,1],[0,1]],
  diamond: [[0.5,0],[1,0.5],[0.5,1],[0,0.5]],
  ellipse: Array.from({length:48},(_,i)=>[0.5+0.5*Math.cos(i*Math.PI/24),0.5+0.5*Math.sin(i*Math.PI/24)]),
};

function distance(points:Point[],target:Point[]) {
  let sum=0;
  for (const [x,y] of points) {
    let best=Infinity;
    for(const [a,b] of target) best=Math.min(best,(a-x)**2+(b-y)**2);
    sum+=best;
  }
  return Math.sqrt(sum/points.length);
}

function matchShape(editor:Editor) {
  const shape=editor.getOnlySelectedShape();
  if(!shape || shape.type!=="draw" || shape.isLocked || shape.parentId!==editor.getCurrentPageId()) return;
  const transform=editor.getShapePageTransform(shape);
  const points=getPointsFromDrawSegments(shape.props.segments,shape.props.scaleX,shape.props.scaleY);
  if(points.length<5) return;
  const sample=points.filter((_,i)=>i%Math.ceil(points.length/200)===0).map(p=>transform.applyToPoint(p));
  const x=Math.min(...sample.map(p=>p.x)), y=Math.min(...sample.map(p=>p.y));
  const w=Math.max(...sample.map(p=>p.x))-x, h=Math.max(...sample.map(p=>p.y))-y;
  if(Math.min(w,h)<4) return;
  const ink:Point[]=sample.map(p=>[(p.x-x)/w,(p.y-y)/h]);
  const candidates=(Object.keys(outlines) as (keyof typeof outlines)[]).map(geo=>{
    const vertices=outlines[geo];
    const outline:Point[]=Array.from({length:96},(_,i)=>{
      const position=i*vertices.length/96;
      const j=Math.floor(position);
      const a=vertices[j], b=vertices[(j+1)%vertices.length];
      return [a[0]+(b[0]-a[0])*(position-j),a[1]+(b[1]-a[1])*(position-j)];
    });
    return {geo,score:distance(ink,outline)+distance(outline,ink)};
  });
  return {shape,x,y,w,h,choices:candidates.sort((a,b)=>a.score-b.score).slice(0,9)};
}

export function ShapeCorrection({editor}:{editor:Editor}) {
  const match=useValue("closest outlines",()=>matchShape(editor),[editor]);
  if(!match) return null;
  const {shape,x,y,w,h,choices}=match;
  function convert(geo:keyof typeof outlines) {
    const id=createShapeId();
    const {color,size,fill}=shape.props;
    editor.markHistoryStoppingPoint("correct freehand shape");
    editor.run(()=>{
      editor.createShape({id,type:"geo",x,y,opacity:shape.opacity,props:{geo,w,h,color,size,fill,dash:"solid"}});
      if(editor.getShape(id)) editor.deleteShapes([shape.id]).select(id);
    });
  }
  return <CategoryMenu title="Shape matches">
    <div className="shape-matches">{choices.map(({geo})=>
      <button key={geo} title={geo} onClick={()=>convert(geo)}>
        <svg viewBox="-0.1 -0.1 1.2 1.2" width="30" height="30" aria-hidden="true">
          <polygon points={outlines[geo].map(p=>p.join(",")).join(" ")} fill="#d9f2e6" stroke="currentColor" strokeWidth=".05"/>
        </svg>
        {geo.replace("-"," ")}
      </button>)}</div>
  </CategoryMenu>;
}
