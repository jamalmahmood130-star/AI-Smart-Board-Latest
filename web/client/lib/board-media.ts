import { slideBounds } from "./slide-bounds";
import { createShapeId, AssetRecordType, type Editor } from "tldraw";

export function placeImage(editor: Editor, image: { name: string; src: string; type: string; width: number; height: number }) {
  const assetId = AssetRecordType.createId();
  const id = createShapeId();
  const scale = Math.min(1, 720 / Math.max(image.width, image.height));
  const w = image.width * scale;
  const h = image.height * scale;
  const center = editor.getViewportPageBounds().center;
  editor.run(() => {
    editor.markHistoryStoppingPoint("place notes");
    editor.createAssets([{
      id: assetId, type: "image", typeName: "asset",
      props: { name: image.name, src: image.src, mimeType: image.type, w: image.width, h: image.height, isAnimated: false },
      meta: {},
    }]);
    editor.createShape({ id, type: "image", x: center.x - w / 2, y: center.y - h / 2,
      props: { assetId, w, h, altText: image.name } });
    editor.sendToBack([id]);
    editor.select(id);
  });
}

export async function pdfPage(src: string, pageNumber: number, signal: AbortSignal) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const response = await fetch(src, { signal });
  if (!response.ok) throw new Error("PDF unavailable");
  const document = pdfjs.getDocument({ data: await response.arrayBuffer() });
  const cancel = () => { void document.destroy(); };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    signal.throwIfAborted();
    const pdf = await document.promise;
    if (pageNumber > pdf.numPages) return { total: pdf.numPages, blob: null, width: 0, height: 0 };
    const page = await pdf.getPage(pageNumber);
    const original = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(2, 1500 / Math.max(original.width, original.height)) });
    const canvas = window.document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport }).promise;
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", .87));
    return { total: pdf.numPages, blob, width: canvas.width, height: canvas.height };
  } finally {
    signal.removeEventListener("abort", cancel);
    await document.destroy();
  }
}

export async function exportBoardPdf(editor: Editor, signal: AbortSignal, progress: (value: string) => void) {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: [338.667, 190.5], compress: true });
  const pages = editor.getPages();
  for (const [index, page] of pages.entries()) {
    signal.throwIfAborted();
    if (index) pdf.addPage();
    progress(`${index + 1} / ${pages.length}`);
    const ids = [...editor.getPageShapeIds(page.id)];
    if (!ids.length) continue;
    const bounds = slideBounds(editor,page);
    const result = await editor.toImage(ids, { bounds, padding:0, format:"jpeg", background:true, scale:1920/bounds.w, pixelRatio:1 });
    signal.throwIfAborted();
    const bytes = new Uint8Array(await result.blob.arrayBuffer());
    pdf.addImage(bytes,"JPEG",0,0,pdf.internal.pageSize.getWidth(),pdf.internal.pageSize.getHeight());
  }
  signal.throwIfAborted();
  return pdf.output("blob");
}


