"""Point d'entrée FastAPI : l'API sous `/api`, le front construit en dehors."""

from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from starlette.middleware.base import RequestResponseEndpoint

from backend.api import admin, asr, auth, events, profile
from backend.config import get_settings
from backend.database import init_db
from backend.services.accounts import ensure_first_admin
from backend.services.auth import check_startup_settings

# Front construit par Vite (module-level pour que les tests puissent le remplacer)
FRONTEND_DIST = Path(__file__).parent.parent / "frontend" / "dist"

_NO_CACHE = "no-store, no-cache, must-revalidate"
# Fichiers qui doivent toujours être relus : sinon un téléphone garde un vieux front
_NO_CACHE_FILES = frozenset({"index.html", "sw.js", "registerSW.js", "manifest.webmanifest"})


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None]:
    await init_db()
    await ensure_first_admin()
    yield


def _add_spa(app: FastAPI, frontend_dist: Path) -> None:
    """Sert le front : fichiers réels, sinon `index.html` (routes vue-router)."""
    dist = frontend_dist.resolve()

    @app.api_route("/{full_path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    async def serve_spa(full_path: str) -> Response:
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404)
        # `full_path` arrive déjà décodé : on résout avant de tester l'appartenance au dossier
        file_path = (dist / full_path).resolve()
        if file_path.is_relative_to(dist) and file_path.is_file():
            response = FileResponse(str(file_path))
            if file_path.name in _NO_CACHE_FILES:
                response.headers["Cache-Control"] = _NO_CACHE
            elif file_path.is_relative_to(dist / "assets") or file_path.is_relative_to(
                dist / "audio"
            ):
                # Fichiers à empreinte dans leur nom (bundle, audio des thèmes) : cache long
                response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
            return response
        response = FileResponse(str(dist / "index.html"))
        response.headers["Cache-Control"] = _NO_CACHE
        return response


def create_app(frontend_dist: Path | None = None) -> FastAPI:
    """Construit l'application FastAPI."""
    cfg = get_settings()
    check_startup_settings()
    swagger_enabled = cfg.swagger_enabled or cfg.debug

    app = FastAPI(
        title=cfg.app_name,
        version=cfg.app_version,
        docs_url="/api/docs" if swagger_enabled else None,
        redoc_url="/api/redoc" if swagger_enabled else None,
        openapi_url="/api/openapi.json" if swagger_enabled else None,
        lifespan=lifespan,
    )

    cors_origins = cfg.cors_allowed_origins or (["*"] if cfg.debug else [])
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def add_headers(request: Request, call_next: RequestResponseEndpoint) -> Response:
        response: Response = await call_next(request)
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = _NO_CACHE
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        return response

    @app.get("/api/health", tags=["health"])
    async def health() -> dict[str, str]:
        return {"status": "ok", "version": cfg.app_version, "commit": cfg.git_sha}

    for module in (auth, admin, profile, events, asr):
        app.include_router(module.router, prefix="/api")

    dist = frontend_dist or FRONTEND_DIST
    if dist.exists():
        _add_spa(app, dist)

    return app


app = create_app()
