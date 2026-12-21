from typing import Annotated

from fastapi import APIRouter, Depends, FastAPI, Header, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import OperationalError

from .assistant import router as assistant_router
from .chemistry import router as chemistry_router
from .auth import router as auth_router
from .recognition import router as recognition_router
from .recordings import router as recordings_router
from .files import router as files_router
from .lectures import router as lecture_router


def require_request_header(
    request: Request,
    action_header: Annotated[str | None, Header(alias="X-Smart-Board", description="Send 1 for requests that change data.")] = None,
) -> None:
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        if action_header != "1":
            raise HTTPException(403, "Refresh the page and try the action again.")


app = FastAPI(title="AI Smart Board", version="1.0", docs_url="/api/docs", openapi_url="/api/openapi.json")
api = APIRouter(prefix="/api", dependencies=[Depends(require_request_header)])
api.include_router(auth_router)
api.include_router(lecture_router)
api.include_router(files_router)
api.include_router(recordings_router)
api.include_router(recognition_router)
api.include_router(assistant_router)
api.include_router(chemistry_router)
app.include_router(api)


@app.middleware("http")
async def private_response(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@app.exception_handler(RequestValidationError)
async def invalid_input(_request: Request, error: RequestValidationError):
    return JSONResponse({"detail": "Check the information you entered and try again.",
                         "fields": [issue["loc"][-1] for issue in error.errors() if issue["loc"]]}, 422)


@app.exception_handler(OperationalError)
async def database_unavailable(_request: Request, _error: OperationalError):
    return JSONResponse({"detail": "The classroom is temporarily unavailable. Try again in a moment."}, 503)
