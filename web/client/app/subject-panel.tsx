"use client";

import { useState, type FormEvent } from "react";
import type { Editor, TLGeoShape } from "tldraw";
import { subjectCopy as words } from "../lib/copy";
import type { Lecture } from "../lib/lectures";
import { linearSolution, reduceFraction } from "../lib/classroom-math";
import { insertBoardText } from "../lib/board-text";
import { placeBiology, placeCircuit, placeForceDiagram, placeGeometry, placeGraph } from "../lib/subject-drawing";
import { Anatomy } from "./anatomy";
import { SeniorTools } from "./senior-tools";
import dynamic from "next/dynamic";

const ChemistryPanel = dynamic(() => import("./chemistry-panel").then((module) => module.ChemistryPanel));

type Inputs = {
  labels: readonly string[];
  values: readonly number[];
  submit: string;
  run: (numbers: number[]) => void;
};

function NumericTool({ labels, values, submit, run }: Inputs) {
  function calculate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    run(Array.from(new FormData(event.currentTarget).values(), (value) => Number(value)));
  }
  return <form onSubmit={calculate}>
    <div className="number-fields">
      {labels.map((label, index) => <label key={label}>{label}
        <input name={label} type="number" step="any" min={-1_000_000} max={1_000_000} defaultValue={values[index]} required />
      </label>)}
    </div>
    <button className="secondary">{submit}</button>
  </form>;
}

export function SubjectPanel({ editor, lecture }: { editor: Editor; lecture: Lecture }) {
  const [formula, setFormula] = useState("");
  const [result, setResult] = useState("");
  const [status, setStatus] = useState("");
  function placed() {
    setStatus(words.inserted);
  }

  if (lecture.subject === "Chemistry") return <><SeniorTools subject={lecture.subject} editor={editor} /><ChemistryPanel editor={editor} lectureId={lecture.id} /></>;

  return <div className="panel-content">
    <h2>{lecture.subject}</h2>{lecture.subject === "Biology" && <Anatomy editor={editor} />}<SeniorTools subject={lecture.subject} editor={editor} />
    {lecture.subject === "Maths" && <>
      <h3>{words.math.graph}</h3>
      <button className="secondary" onClick={() => { placeGraph(editor); placed(); }}>{words.math.grid}</button>
      <p>{words.math.polynomial}</p>
      <NumericTool labels={["a", "b", "c"]} values={[1, 0, 0]} submit={words.math.plot} run={([a, b, c]) => {
        setStatus(placeGraph(editor, [a, b, c]) ? words.inserted : words.math.outside);
      }} />
      <h3>{words.math.geometry}</h3>
      <div className="subject-buttons">{words.math.shapes.map(([value, label]) =>
        <button className="secondary" key={value} onClick={() => {
          placeGeometry(editor, value as TLGeoShape["props"]["geo"]); placed();
        }}>{label}</button>)}</div>
      <h3>{words.math.fraction}</h3>
      <NumericTool labels={words.math.fractionFields} values={[6, 8]} submit={words.math.reduce} run={([n, d]) => {
        const fraction = reduceFraction(n, d);
        setResult(fraction ? `${n}/${d} = ${fraction.n}/${fraction.d}` : "");
        setStatus(fraction ? words.math.calculated : words.math.invalidFraction);
      }} />
      <h3>{words.math.linear}</h3>
      <NumericTool labels={["a", "b", "c"]} values={[2, 3, 11]} submit={words.math.solve} run={([a, b, c]) => {
        const solution = linearSolution(a, b, c);
        setResult(solution === "all" ? words.math.all : solution === "none" ? words.math.none :
          solution === null ? "" : `x = ${Number(solution.toPrecision(9))}`);
        setStatus(words.math.calculated);
      }} />
      {result && <><output>{result}</output>
        <button className="primary" onClick={() => { insertBoardText(editor, result); placed(); }}>{words.insertResult}</button></>}
    </>}
    {lecture.subject === "Physics" && <>
      <h3>{words.physics.circuit}</h3>
      <div className="subject-buttons">{Object.entries(words.physics.symbols).map(([key, label]) =>
        <button className="secondary" key={key} onClick={() => {
          placeCircuit(editor, key as keyof typeof words.physics.symbols); placed();
        }}>{label}</button>)}</div>
      <h3>{words.physics.diagrams}</h3>
      <button className="secondary" onClick={() => { placeForceDiagram(editor, "forces", words.physics.labels); placed(); }}>{words.physics.forces}</button>
      <button className="secondary" onClick={() => { placeForceDiagram(editor, "motion", words.physics.labels); placed(); }}>{words.physics.motion}</button>
      <label>{words.physics.formulas}
        <select value={formula} onChange={(event) => setFormula(event.target.value)}>
          <option value="">{words.choose}</option>
          {words.physics.sheet.map((item) => <option key={item}>{item}</option>)}
        </select>
      </label>
      <button className="primary" disabled={!formula} onClick={() => { insertBoardText(editor, formula); placed(); }}>{words.insertResult}</button>
    </>}
    {lecture.subject === "Biology" && <>
      <h3>{words.biology.diagrams}</h3>
      {Object.entries(words.biology.templates).map(([key, label]) => <button key={key} className="secondary" onClick={() => {
        placeBiology(editor, key as keyof typeof words.biology.templates, words.biology.labels);
        placed();
      }}>{label}</button>)}
      <p>{words.biology.edit}</p>
    </>}
    {status && <p role="status">{status}</p>}
  </div>;
}


