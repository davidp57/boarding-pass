"""Reconnaissance vocale : un court enregistrement en entrée, le texte reconnu en sortie.

Le corps de la requête est l'audio brut (`Content-Type: audio/webm`, `audio/mp4`…), lu en
mémoire et jamais écrit sur disque. Ni l'audio ni le texte ne sont journalisés.
"""

from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Request, status

from backend.api.deps import CurrentUser
from backend.config import get_settings
from backend.schemas.asr import AsrResult, WordResult
from backend.services.asr import (
    CONTAINERS,
    AsrBusyError,
    AudioFormatError,
    AudioTooLongError,
    asr_service,
)

router = APIRouter(prefix="/asr", tags=["asr"])

# Un mot : des lettres, une apostrophe ou un tiret. Tout le reste est refusé (422)
ExpectedWord = Annotated[str | None, Query(max_length=40, pattern=r"^[A-Za-z][A-Za-z'’-]*$")]


async def _read_body(request: Request, max_bytes: int) -> bytes:
    """Lit le corps sans dépasser `max_bytes` : un envoi trop gros est coupé en route."""
    declared = request.headers.get("content-length")
    if declared is not None and declared.isdigit() and int(declared) > max_bytes:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, "enregistrement trop gros")
    body = bytearray()
    async for chunk in request.stream():
        body += chunk
        if len(body) > max_bytes:
            raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, "enregistrement trop gros")
    return bytes(body)


@router.post("")
async def recognize(request: Request, user: CurrentUser, word: ExpectedWord = None) -> AsrResult:
    """Transcrit l'enregistrement en anglais. Sans parole reconnue, `alternatives` est vide.

    `word` annonce un mot isolé du dictionnaire : il est alors comparé à ses voisins par le son.
    Un mot que le dictionnaire ne connaît pas est ignoré.
    """
    settings = get_settings()
    if not settings.asr_enabled:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "reconnaissance désactivée")
    content_type = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if content_type not in CONTAINERS:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "format audio inconnu")
    wait = asr_service.limiter.acquire(user.id, settings.asr_per_minute)
    if wait:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "trop de requêtes, réessaie dans un instant",
            headers={"Retry-After": str(wait)},
        )
    data = await _read_body(request, settings.asr_max_bytes)
    if not data:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "enregistrement vide")
    try:
        result = await asr_service.recognize(data, CONTAINERS[content_type], word)
    except AudioTooLongError as error:
        raise HTTPException(
            status.HTTP_413_CONTENT_TOO_LARGE, "enregistrement trop long"
        ) from error
    except AudioFormatError as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "audio illisible") from error
    except AsrBusyError as error:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "serveur occupé",
            headers={"Retry-After": "2"},
        ) from error
    verdict = result.word
    return AsrResult(
        alternatives=result.alternatives,
        word=WordResult(margin=verdict.margin, heard=verdict.heard) if verdict else None,
    )
