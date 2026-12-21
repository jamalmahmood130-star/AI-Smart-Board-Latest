import { Box, type Editor, type TLPage } from "tldraw";

export function slideBounds(editor: Editor, page: TLPage) {
  const saved = page.meta.slideBounds;
  if (Array.isArray(saved) && saved.length === 3 && saved.every(n => typeof n === "number" && Number.isFinite(n))) {
    const [x,y,w] = saved as number[];
    if (w > 0) return new Box(x,y,w,w*9/16);
  }
  const sheet = new Box(0,0,1280,720);
  const shapes = [...editor.getPageShapeIds(page.id)].map(id => editor.getShapePageBounds(id)).filter((b): b is Box => !!b);
  if (!shapes.length) return sheet;
  const union = Box.Common([sheet,...shapes]);
  const width = Math.max(union.w,union.h*16/9);
  return new Box(union.center.x-width/2,union.center.y-width*9/32,width,width*9/16);
}
