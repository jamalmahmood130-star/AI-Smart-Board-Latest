import { createShapeId, getIndices, toRichText, type Editor, type TLDefaultColorStyle, type TLGeoShape } from "tldraw";

type Point = { x: number; y: number };
type Shape = Parameters<Editor["createShapes"]>[0][number];

function line(x: number, y: number, points: Point[], color: TLDefaultColorStyle = "black", size: "s" | "m" | "l" = "m"): Shape {
  const indices = getIndices(points.length);
  return { id: createShapeId(), type: "line", x, y, props: {
    size, color, dash: "solid",
    points: Object.fromEntries(points.map((point, i) => [indices[i], { ...point, id: indices[i], index: indices[i] }])),
  } };
}

function segment(x: number, y: number, x2: number, y2: number, color: TLDefaultColorStyle = "black", size: "s" | "m" | "l" = "m") {
  return line(x, y, [{ x: 0, y: 0 }, { x: x2 - x, y: y2 - y }], color, size);
}

function arrow(x: number, y: number, x2: number, y2: number, text = ""): Shape {
  return { id: createShapeId(), type: "arrow", x, y, props: {
    start: { x: 0, y: 0 }, end: { x: x2 - x, y: y2 - y }, richText: toRichText(text), size: "m",
  } };
}

function geo(variant: TLGeoShape["props"]["geo"], x: number, y: number, w: number, h: number, text = "", color: TLDefaultColorStyle = "blue"): Shape {
  return { id: createShapeId(), type: "geo", x, y, props: {
    geo: variant, w, h, richText: toRichText(text), color, size: "m", dash: "solid",
  } };
}

function label(text: string, x: number, y: number): Shape {
  return { id: createShapeId(), type: "text", x, y, props: { richText: toRichText(text), size: "m", font: "sans" } };
}

function put(editor: Editor, shapes: Shape[]) {
  const center = editor.getViewportPageBounds().center;
  editor.markHistoryStoppingPoint("insert classroom diagram");
  editor.createShapes(shapes.map((shape) => ({ ...shape, x: center.x + (shape.x ?? 0), y: center.y + (shape.y ?? 0) })));
  const ids = shapes.flatMap((shape) => shape.id ? [shape.id] : []);
  editor.select(...ids);
}

export function placeGeometry(editor: Editor, variant: TLGeoShape["props"]["geo"]) {
  put(editor, [geo(variant, -75, -65, 150, 130)]);
}

export function placeGraph(editor: Editor, polynomial?: [number, number, number]) {
  const shapes: Shape[] = [];
  const spacing = 23;
  const extent = 6 * spacing;
  for (let tick = -6; tick <= 6; tick++) {
    const point = tick * spacing;
    if (!tick) continue;
    shapes.push(segment(point, -extent, point, extent, "grey", "s"),
      segment(-extent, point, extent, point, "grey", "s"));
  }
  shapes.push(arrow(-extent, 0, extent + 14, 0), arrow(0, extent, 0, -extent - 14),
    label("x", extent + 15, -6), label("y", 8, -extent - 28), label("0", 8, 5));
  if (polynomial) {
    const [a, b, c] = polynomial;
    const visible: Point[][] = [[]];
    for (let i = -120; i <= 120; i++) {
      const x = i / 20;
      const y = a * x * x + b * x + c;
      const current = visible.at(-1)!;
      if (Math.abs(y) <= 6) current.push({ x: x * spacing, y: -y * spacing });
      else if (current.length) visible.push([]);
    }
    for (const group of visible) {
      if (group.length > 1) shapes.push(line(0, 0, group, "blue", "l"));
    }
    if (!visible.some((group) => group.length > 1)) return false;
    shapes.push(label(`y = (${a})x² + (${b})x + (${c})`, -extent, extent + 12));
  }
  put(editor, shapes);
  return true;
}

export function placeCircuit(editor: Editor, kind: "resistor" | "battery" | "lamp") {
  const left = segment(-130, 0, -44, 0);
  const right = segment(44, 0, 130, 0);
  if (kind === "battery") {
    put(editor, [segment(-130, 0, -14, 0), segment(14, 0, 130, 0),
      segment(-14, -35, -14, 35), segment(14, -22, 14, 22), label("+", -36, -51), label("−", 21, -51)]);
  } else if (kind === "lamp") {
    put(editor, [left, right, geo("ellipse", -44, -44, 88, 88),
      segment(-25, -25, 25, 25), segment(-25, 25, 25, -25)]);
  } else {
    put(editor, [left, right, geo("rectangle", -44, -18, 88, 36)]);
  }
}

export function placeForceDiagram(editor: Editor, kind: "forces" | "motion", labels: Record<string, string>) {
  if (kind === "motion") {
    put(editor, [geo("rectangle", -130, -35, 68, 65), segment(-150, 45, 143, 45),
      arrow(-52, -32, 135, -32, labels.velocity), arrow(-52, 18, 100, 18, labels.acceleration)]);
  } else {
    put(editor, [geo("rectangle", -39, -30, 78, 60),
      arrow(0, -33, 0, -127, labels.normal), arrow(0, 34, 0, 128, labels.weight),
      arrow(42, 0, 150, 0, labels.applied), arrow(-42, 0, -150, 0, labels.friction)]);
  }
}

export function placeBiology(editor: Editor, kind: "cell" | "heart" | "digestive", labels: Record<string, string>) {
  if (kind === "cell") {
    put(editor, [geo("ellipse", -115, -88, 230, 176, "", "green"), geo("ellipse", -33, -28, 66, 54),
      geo("ellipse", 40, 23, 44, 18, "", "light-green"),
      arrow(128, -67, 96, -48), arrow(128, 0, 31, -1), arrow(128, 61, 79, 37),
      label(labels.membrane, 134, -78), label(labels.nucleus, 133, -11), label(labels.mitochondrion, 133, 49)]);
  } else if (kind === "heart") {
    put(editor, [geo("rectangle", -136, -83, 132, 70, labels.rightAtrium),
      geo("rectangle", 4, -83, 132, 70, labels.leftAtrium, "red"),
      geo("rectangle", -136, 20, 132, 70, labels.rightVentricle),
      geo("rectangle", 4, 20, 132, 70, labels.leftVentricle, "red"),
      arrow(-70, -13, -70, 20), arrow(70, -13, 70, 20)]);
  } else {
    const sections = [labels.mouth, labels.oesophagus, labels.stomach, labels.smallIntestine, labels.largeIntestine];
    put(editor, sections.flatMap((part, index) => {
      const y = -190 + index * 79;
      return [geo("rectangle", -93, y, 186, 53, part, "green"), ...(index ? [arrow(0, y - 26, 0, y)] : [])];
    }));
  }
}
