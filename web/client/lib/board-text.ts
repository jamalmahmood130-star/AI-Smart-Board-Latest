import { createShapeId, toRichText, type Editor } from "tldraw";

export function insertBoardText(editor: Editor, text: string) {
  const point = editor.getViewportPageBounds().center;
  const id = createShapeId();
  editor.markHistoryStoppingPoint("insert text");
  editor.createShape({
    id, type: "text", x: point.x - 150, y: point.y,
    props: { richText: toRichText(text), size: "l", w: 300, autoSize: false },
  });
  editor.select(id);
}
