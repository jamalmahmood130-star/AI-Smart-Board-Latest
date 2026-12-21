"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Editor } from "tldraw";
import { ApiError, api } from "../lib/api";
import { subjectCopy as words } from "../lib/copy";
import { placeImage } from "../lib/board-media";
import { insertBoardText } from "../lib/board-text";

const chem = words.chem;
type Molecule = { formula: string; smiles: string; image_base64: string; molblock: string | null };
type Element = { number: number; symbol: string; name: string; mass: number };

const elementRows = [
  [1, ...Array<number>(16).fill(0), 2],
  [3, 4, ...Array<number>(10).fill(0), 5, 6, 7, 8, 9, 10],
  [11, 12, ...Array<number>(10).fill(0), 13, 14, 15, 16, 17, 18],
  ...[19, 37].map((start) => Array.from({ length: 18 }, (_, i) => start + i)),
  [55, 56, 0, ...Array.from({ length: 15 }, (_, i) => 72 + i)],
  [87, 88, 0, ...Array.from({ length: 15 }, (_, i) => 104 + i)],
  [0, 0, 0, ...Array.from({ length: 15 }, (_, i) => 57 + i)],
  [0, 0, 0, ...Array.from({ length: 15 }, (_, i) => 89 + i)],
];

function MoleculeViewer({ block, formula }: { block: string; formula: string }) {
  const container = useRef<HTMLDivElement>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let disposed = false;
    let release = () => {};
    import("3dmol").then(({ createViewer }) => {
      if (!container.current || disposed) return;
      const node = container.current;
      const viewer = createViewer(node, { backgroundColor: "#f4f7f4" });
      release = () => {
        viewer.clear();
        node.replaceChildren();
      };
      viewer.addModel(block, "mol");
      viewer.setStyle({}, { stick: {}, sphere: { scale: 0.25 } });
      viewer.zoomTo();
      viewer.render();
    }).catch(() => { if (!disposed) setError(true); });
    return () => { disposed = true; release(); };
  }, [block]);
  return error ? <p role="status">{chem.viewerError}</p> :
    <div ref={container} className="molecule-viewer" role="img" aria-label={chem.viewer + " " + formula} />;
}

function formatEquation(equation: string) {
  const subscripts = "₀₁₂₃₄₅₆₇₈₉";
  return equation.replace(/<=>/g, "⇌").replace(/->/g, "→").replace(/([A-Za-z)\]])(\d+)/g,
    (_, element: string, digits: string) => element + [...digits].map((digit) => subscripts[Number(digit)]).join(""));
}

export function ChemistryPanel({ editor, lectureId }: { editor: Editor; lectureId: string }) {
  const base = "/lectures/" + lectureId + "/chemistry";
  const [equation, setEquation] = useState("");
  const [smiles, setSmiles] = useState("O");
  const [molecule, setMolecule] = useState<Molecule>();
  const [viewer, setViewer] = useState(false);
  const [periodic, setPeriodic] = useState<Element[]>();
  const [element, setElement] = useState<Element>();
  const [busy, setBusy] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const operation = useRef<AbortController | null>(null);
  useEffect(() => () => operation.current?.abort(), []);

  async function work(message: string, action: (signal: AbortSignal) => Promise<void>) {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setBusy(message);
    setError("");
    try {
      await action(controller.signal);
    } catch (failure) {
      if (controller.signal.aborted) setStatus(chem.cancelled);
      else setError(failure instanceof ApiError ? failure.message : chem.error);
    } finally {
      operation.current = null;
      setBusy("");
    }
  }

  function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setViewer(false);
    void work(chem.drawing, async (signal) => {
      setMolecule(await api<Molecule>(base + "/molecule", { method: "POST", body: JSON.stringify({ smiles }), signal }));
      setStatus(chem.generated);
    });
  }

  return <div className="panel-content">
    <h2>{chem.title}</h2>
    <form onSubmit={(event) => {
      event.preventDefault();
      if (equation.trim()) { insertBoardText(editor, formatEquation(equation.trim())); setStatus(words.inserted); }
    }}>
      <label>{chem.equation}<input value={equation} maxLength={160} required placeholder={chem.example}
        onChange={(event) => setEquation(event.target.value)} /></label>
      <button className="secondary">{chem.insertEquation}</button>
    </form>
    <form onSubmit={generate}>
      <label>{chem.smiles}<input value={smiles} maxLength={180} required onChange={(event) => setSmiles(event.target.value)} /></label>
      <div className="subject-buttons">{chem.presets.map(([structure, name]) => <button key={structure} type="button"
        className="secondary" onClick={() => setSmiles(structure)}>{name}</button>)}</div>
      <button className="primary" disabled={!!busy}>{chem.draw}</button>
    </form>
    {molecule && <>
      <strong>{molecule.formula}</strong>
      {/* RDKit supplies a PNG and does not expose external URLs. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="molecule-image" alt={chem.drawingAlt + " " + molecule.formula} src={"data:image/png;base64," + molecule.image_base64} />
      <button className="secondary" onClick={() => {
        placeImage(editor, { name: molecule.formula, src: "data:image/png;base64," + molecule.image_base64,
          type: "image/png", width: 550, height: 380 });
        setStatus(words.inserted);
      }}>{chem.insertDrawing}</button>
      {molecule.molblock ? <button className="secondary" aria-expanded={viewer} onClick={() => setViewer(!viewer)}>{chem.viewer}</button>
        : <p>{chem.no3d}</p>}
      {molecule.molblock && viewer && <MoleculeViewer key={molecule.smiles} block={molecule.molblock} formula={molecule.formula} />}
    </>}
    <button className="secondary" disabled={!!busy} onClick={() => {
      if (periodic) { setPeriodic(undefined); setElement(undefined); }
      else void work(chem.loading, async (signal) => { setPeriodic(await api<Element[]>(base + "/elements", { signal })); });
    }} aria-expanded={!!periodic}>{chem.periodic}</button>
    {periodic && <>
      <div className="periodic-scroll" tabIndex={0} aria-label={chem.periodic}>
        <div className="periodic-grid">
          {elementRows.flatMap((row, i) => row.map((number, j) => {
            const entry = periodic[number - 1];
            return entry ? <button key={number} className="secondary" title={entry.name} aria-label={entry.name}
              aria-pressed={element?.number === number} onClick={() => setElement(entry)}>
              <small>{entry.number}</small>{entry.symbol}
            </button> : <span key={`gap-${i}-${j}`} aria-hidden="true" />;
          }))}
        </div>
      </div>
      {element && <><p role="status">{element.number} · {element.symbol} · {element.name} · {element.mass} u</p>
        <button className="secondary" onClick={() => {
          insertBoardText(editor, `${element.name} (${element.symbol})\nZ = ${element.number}\n${element.mass} u`);
          setStatus(words.inserted);
        }}>{words.insertResult}</button></>}
    </>}
    {busy && <><p role="status"><progress aria-label={busy} /> {busy}</p>
      <button className="secondary" onClick={() => operation.current?.abort()}>{chem.cancel}</button></>}
    {status && <p role="status">{status}</p>}
    {error && <p role="alert" className="error">{error}</p>}
  </div>;
}
