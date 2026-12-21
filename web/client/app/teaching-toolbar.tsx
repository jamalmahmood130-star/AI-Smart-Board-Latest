"use client";

import { useEffect } from "react";
import { DefaultColorStyle, DefaultSizeStyle, GeoShapeGeoStyle, useValue, type Editor } from "tldraw";
import { DiagramPaint } from "./diagram-paint";
import { ShapeCorrection } from "./shape-correction";
import { CategoryMenu, ToolGroup } from "./category-menu";

const groups = {
  Drawing: ["select", "draw", "write", "highlight", "eraser", "hand", "laser"],
  Annotation: ["text", "note", "arrow", "line", "frame"],
  Shapes: ["rectangle", "ellipse", "triangle", "diamond", "hexagon", "cloud", "heart", "star"],
};

const paths: Record<string,string> = {
  draw: "M3 22l2-7L18 2l4 4L9 19z M5 15l4 4",
  rectangle: "M7 7h15v14H7z", ellipse: "M22 14a8 6 0 1 1-16 0 8 6 0 1 1 16 0z",
  triangle: "M14 5l9 16H5z", diamond: "M14 4l9 9-9 9-9-9z",
  hexagon: "M9 6h10l5 8-5 8H9l-5-8z", cloud: "M8 21a5 5 0 0 1-1-10 6 6 0 0 1 12-1 5.5 5.5 0 0 1 0 11z",
  heart: "M14 22L6 14C0 5 11 2 14 10 18 2 28 6 22 14z",
  star: "M14 3l3 7 7 1-5 5 1 7-6-4-7 4 1-7-5-5 8-1z",
  arrow: "M5 21L22 5 M13 5h9v9", line: "M5 21L22 5", frame: "M7 4v19M20 4v19M4 7h19M4 20h19",
};

function cursorFor(tool: string) {
  if (tool === "text") return "text";
  const path = paths[tool];
  if (!path) return "";
  const pen = tool === "draw";
  const mark = pen ? "" : '<path d="M1 4h6M4 1v6" />';
  const drawing = '<path d="'+path+'"/>'+mark;
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" fill="none" stroke-linejoin="round" stroke-linecap="round"><g stroke="white" stroke-width="4">'+drawing+'</g><g stroke="#173c35" stroke-width="1.8">'+drawing+'</g></svg>';
  return 'url("data:image/svg+xml,'+encodeURIComponent(svg)+'") '+(pen ? "3 22" : "4 4")+', crosshair';
}

export function TeachingToolbar({ editor }: { editor: Editor }) {
  const active = useValue("active drawing tool", () => {
    const id = editor.getCurrentToolId();
    return id === "geo" ? editor.getStyleForNextShape(GeoShapeGeoStyle) : id;
  }, [editor]);
  useEffect(() => {
    const container = editor.getContainer();
    const cursor = cursorFor(active);
    if (cursor) {
      container.dataset.heldTool = active;
      container.style.setProperty("--held-tool-cursor", cursor);
    }
    return () => { delete container.dataset.heldTool; container.style.removeProperty("--held-tool-cursor"); };
  }, [editor, active]);

  function choose(value: string) {
    const geo = GeoShapeGeoStyle.values.find(shape => shape === value);
    if (geo) editor.setStyleForNextShapes(GeoShapeGeoStyle, geo).setCurrentTool("geo");
    else editor.setCurrentTool(value === "write" ? "text" : value);
    editor.focus();
  }
  return <nav className="board-ribbon" aria-label="Board tools">
    <div className="ribbon-group" role="group" aria-label="Drawing shortcuts">
      {["select", "draw", "write", "highlight", "eraser"].map(tool =>
        <button key={tool} aria-pressed={active === (tool === "write" ? "text" : tool)}
          onClick={() => choose(tool)}>{tool[0].toUpperCase() + tool.slice(1)}</button>)}
    </div>
    <DiagramPaint editor={editor} />
    <div className="ribbon-group ribbon-commands" role="group" aria-label="Editing and additional tools">
      <ShapeCorrection editor={editor} />
      <button aria-label="Undo" title="Undo" onClick={() => editor.undo()}>↶</button>
      <button aria-label="Redo" title="Redo" onClick={() => editor.redo()}>↷</button>
    <CategoryMenu title="Drawing tools">{Object.entries(groups).map(([group, items]) =>
      <ToolGroup title={group} key={group}>{items.map(item =>
        <button key={item} aria-pressed={(item === "write" ? "text" : item) === active} onClick={() => choose(item)}>{item[0].toUpperCase()+item.slice(1)}</button>)}</ToolGroup>)}</CategoryMenu>
    <CategoryMenu title="Board actions">
      <ToolGroup title="Edit"><button onClick={() => editor.undo()}>Undo</button><button onClick={() => editor.redo()}>Redo</button></ToolGroup>
      <ToolGroup title="View"><button onClick={() => editor.zoomToFit()}>Fit drawing</button><button onClick={() => editor.zoomIn()}>Zoom in</button><button onClick={() => editor.zoomOut()}>Zoom out</button></ToolGroup>
      <ToolGroup title="Ink colour">{DefaultColorStyle.values.map(c => <button key={c} onClick={() => editor.setStyleForSelectedShapes(DefaultColorStyle,c).setStyleForNextShapes(DefaultColorStyle,c)}>{c}</button>)}</ToolGroup>
      <ToolGroup title="Stroke width">{DefaultSizeStyle.values.map(s => <button key={s} onClick={() => editor.setStyleForSelectedShapes(DefaultSizeStyle,s).setStyleForNextShapes(DefaultSizeStyle,s)}>{s.toUpperCase()}</button>)}</ToolGroup>
    </CategoryMenu>
    </div>
  </nav>;
}



