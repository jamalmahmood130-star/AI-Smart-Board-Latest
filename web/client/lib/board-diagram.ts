import { createShapeId, toRichText, type Editor, type TLShape, type TLShapePartial } from "tldraw";

export function insertFlowDiagram(editor: Editor, labels: string[]) {
  const center = editor.getViewportPageBounds().center;
  const x = center.x - 100;
  const top = center.y - labels.length * 47;
  const shapes: TLShapePartial<TLShape>[] = [];
  labels.forEach((label, index) => {
    const y = top + index * 94;
    shapes.push({
      id: createShapeId(), type: "geo", x, y,
      props: { geo: "rectangle", w: 200, h: 62, size: "m", color: "blue", richText: toRichText(label) },
    });
    if (index > 0) shapes.push({
      id: createShapeId(), type: "arrow", x: x + 100, y: y - 32,
      props: { start: { x: 0, y: 0 }, end: { x: 0, y: 32 }, size: "m" },
    });
  });
  editor.markHistoryStoppingPoint("insert diagram");
  editor.createShapes(shapes);
  editor.select(...shapes.map((shape) => shape.id));
}
