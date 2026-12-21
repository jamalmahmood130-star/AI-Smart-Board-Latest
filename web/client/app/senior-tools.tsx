"use client";

import { useState } from "react";
import type { Editor } from "tldraw";
import type { Subject } from "../lib/lectures";
import { SubjectModel } from "./subject-model";
import { insertBoardText } from "../lib/board-text";

type Calculation = { name: string; formula: string; fields: string[]; defaults: number[]; unit: string; solve: (...v: number[]) => number };
const tools: Record<Subject, Calculation[]> = {
  Maths: [
    {name:"Angle between vectors", formula:"θ = arccos[(u · v) / (‖u‖ ‖v‖)]", fields:["ux","uy","uz","vx","vy","vz"], defaults:[1,1,0,0,1,1], unit:"°", solve:(a,b,c,d,e,f)=>Math.acos(Math.max(-1,Math.min(1,(a*d+b*e+c*f)/(Math.hypot(a,b,c)*Math.hypot(d,e,f)))))*180/Math.PI},
    {name:"Derivative at a point", formula:"y = ax² + bx + c, dy/dx = 2ax + b", fields:["a","b","x"], defaults:[2,3,1], unit:"", solve:(a,b,x)=>2*a*x+b},
    {name:"Definite integral", formula:"∫ ax² dx = a(U³ − L³)/3", fields:["a","Lower bound L","Upper bound U"], defaults:[1,0,3], unit:"", solve:(a,l,u)=>a*(u**3-l**3)/3},
    {name:"Dot product", formula:"u · v = ux vx + uy vy + uz vz", fields:["ux","uy","uz","vx","vy","vz"], defaults:[1,2,3,4,5,6], unit:"", solve:(a,b,c,d,e,f)=>a*d+b*e+c*f}
  ],
  Physics: [
    {name:"Series RLC impedance",formula:"Xᴸ = 2πfL, Xᶜ = 1/(2πfC), |Z| = √[R² + (Xᴸ − Xᶜ)²]",fields:["Resistance (Ω)","Inductance (H)","Capacitance (µF)","Frequency (Hz)"],defaults:[100,0.2,20,50],unit:"Ω",solve:(r,l,c,f)=>r>=0&&l>=0&&c>0&&f>0?Math.hypot(r,2*Math.PI*f*l-1/(2*Math.PI*f*c*1e-6)):NaN},
    {name:"Photon energy", formula:"E = hc/λ", fields:["Wavelength (nm)"], defaults:[500], unit:"J", solve:w=>w>0?6.62607015e-34*299792458/(w*1e-9):NaN},
    {name:"Capacitor energy", formula:"E = ½CV²", fields:["Capacitance (µF)","Voltage (V)"], defaults:[100,12], unit:"J", solve:(c,v)=>c>=0?0.5*c*1e-6*v*v:NaN}
  ],
  Chemistry: [
    {name:"Gibbs free energy",formula:"Q = [B]/[A] for ideal A ⇌ B, ΔG = ΔG° + RT ln Q",fields:["Standard ΔG° (kJ/mol)","Temperature (K)","[A] (mol/L)","[B] (mol/L)"],defaults:[-5,298,0.2,0.8],unit:"kJ/mol",solve:(g,t,a,b)=>t>0&&a>0&&b>0?g+0.008314462618*t*Math.log(b/a):NaN},
    {name:"Acidity", formula:"pH = −log₁₀[H⁺] (ideal dilute solution)", fields:["Hydrogen ion concentration (mol/L)"], defaults:[0.001], unit:"pH", solve:c=>c>0?-Math.log10(c):NaN},
    {name:"First-order half-life", formula:"t½ = ln(2)/k", fields:["Rate constant (s⁻¹)"], defaults:[0.02], unit:"s", solve:k=>k>0?Math.LN2/k:NaN}
  ],
  Biology: [
    {name:"Logistic population model",formula:"N(t) = K / [1 + (K/N₀ − 1)e^(−rt)]",fields:["Carrying capacity K","Initial population N₀","Growth rate per year","Years"],defaults:[1000,100,0.3,8],unit:"individuals",solve:(k,n,r,t)=>k>0&&n>0&&r>=0&&t>=0?Math.round(k/(1+(k/n-1)*Math.exp(-r*t))):NaN},
    {name:"Hardy–Weinberg equilibrium", formula:"Expected heterozygote frequency = 2p(1 − p)", fields:["Allele frequency p (0–1)"], defaults:[0.6], unit:"%", solve:p=>p>=0&&p<=1?200*p*(1-p):NaN},
    {name:"Population growth", formula:"N(t) = N₀ exp(rt)", fields:["Initial population","Growth rate per year","Years"], defaults:[100,0.05,10], unit:"individuals", solve:(n,r,t)=>n>=0&&t>=0?Math.round(n*Math.exp(r*t)):NaN}
  ]
};

export function SeniorTools({subject, editor}:{subject:Subject; editor:Editor}) {
  const [index,setIndex]=useState(0);
  const tool=tools[subject][index];
  const [inputs,setInputs]=useState(tool.defaults.map(String));
  const answer=inputs.every(v=>v.trim()!=="")?tool.solve(...inputs.map(Number)):NaN;
  const result=Number.isFinite(answer)?Number(answer.toPrecision(7))+" "+tool.unit:"";
  return <><SubjectModel subject={subject} editor={editor}/><section className="panel-content calculation-card">
    <h3>Grade 12 calculations</h3>
    <label>Calculation<select value={index} onChange={e=>{const i=Number(e.target.value);setIndex(i);setInputs(tools[subject][i].defaults.map(String));}}>
      {tools[subject].map((t,i)=><option key={t.name} value={i}>{t.name}</option>)}
    </select></label>
    <p>{tool.formula}</p>
    {tool.fields.map((f,i)=><label key={f}>{f}<input type="number" step="any" value={inputs[i]} onChange={e=>setInputs(inputs.map((v,j)=>i===j?e.target.value:v))}/></label>)}
    <output aria-live="polite">{result||"Check the values and units for this calculation."}</output>
    <button className="secondary" disabled={!result} onClick={()=>insertBoardText(editor,[tool.name,tool.formula,...tool.fields.map((f,i)=>f+" = "+inputs[i]),"Result: "+result].join("\n"))}>Insert calculation</button>
  </section></>;
}

