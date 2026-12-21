import base64
from io import BytesIO
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, StringConstraints
from rdkit import Chem, rdBase
from rdkit.Chem import AllChem, Draw, rdDepictor, rdMolDescriptors

from .auth import DB, Instructor, rate_limit
from .lectures import owned_lecture

router = APIRouter(prefix="/lectures/{lecture_id}/chemistry", tags=["chemistry"])


class MoleculeInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    smiles: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=180)]


class Molecule(BaseModel):
    formula: str
    smiles: str
    image_base64: str
    molblock: str | None


class Element(BaseModel):
    number: int
    symbol: str
    name: str
    mass: float


@router.get("/elements", response_model=list[Element])
def elements(lecture_id: UUID, db: DB, user: Instructor):
    owned_lecture(db, user, lecture_id)
    table = Chem.GetPeriodicTable()
    return [Element(number=n, symbol=table.GetElementSymbol(n), name=table.GetElementName(n),
                    mass=table.GetAtomicWeight(n)) for n in range(1, 119)]


@router.post("/molecule", response_model=Molecule)
def molecule(lecture_id: UUID, form: MoleculeInput, db: DB, user: Instructor):
    owned_lecture(db, user, lecture_id)
    rate_limit(db, [(f"molecules:{user.id}", 30)])
    options = Chem.SmilesParserParams()
    options.parseName = False
    options.allowCXSMILES = False
    with rdBase.BlockLogs():
        model = Chem.MolFromSmiles(form.smiles, options)
    if model is None or model.GetNumAtoms() == 0:
        raise HTTPException(422, "Enter a valid SMILES structure, such as O for water or CCO for ethanol.")
    if model.GetNumAtoms() > 40:
        raise HTTPException(422, "Choose a smaller classroom molecule with at most 40 atoms in its SMILES.")

    spatial = Chem.AddHs(model)
    embed = AllChem.ETKDGv3()
    embed.randomSeed = 42
    embed.maxIterations = 10
    embed.timeout = 3
    with rdBase.BlockLogs():
        molblock = Chem.MolToMolBlock(spatial) if AllChem.EmbedMolecule(spatial, embed) == 0 else None

    rdDepictor.Compute2DCoords(model)
    buffer = BytesIO()
    Draw.MolToImage(model, size=(550, 380)).save(buffer, format="PNG")
    return Molecule(formula=rdMolDescriptors.CalcMolFormula(model), smiles=Chem.MolToSmiles(model),
                    image_base64=base64.b64encode(buffer.getvalue()).decode("ascii"), molblock=molblock)
