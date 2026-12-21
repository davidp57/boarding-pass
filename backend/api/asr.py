"""Reconnaissance vocale : un court enregistrement en entrée, le texte reconnu en sortie.

Le corps de la requête est l'audio brut (`Content-Type: audio/webm`, `audio/mp4`…), lu en
mémoire et jamais écrit sur disque. Ni l'audio ni le texte ne sont journalisés.
"""

from fastapi import APIRouter, HTTPException, Request, status

from backend.api.deps import CurrentUser
from backend.config import get_settings
from backend.schemas.asr import AsrResult
from backend.services.asr import (
    AsrBusyError,
    AudioFormatError,
    AudioTooLongError,
    asr_service,
)

router = APIRouter(prefix="/asr", tags=["asr"])

# Formats des enregistreurs des navigateurs (Chrome : WebM/Opus, Firefox : Ogg/Opus,
# Safari : MP4/AAC), plus MP3 et WAV pour les essais
AUDIO_TYPES = frozenset(
    {
        "audio/webm",
        "audio/ogg",
        "audio/mp4",
        "audio/x-m4a",
        "audio/aac",
        "audio/mpeg",
        "audio/wav",
        "audio/x-wav",
        "audio/wave",
    }
)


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
async def recognize(request: Request, user: CurrentUser) -> AsrResult:
    """Transcrit l'enregistrement en anglais. Sans parole reconnue, `alternatives` est vide."""
    settings = get_settings()
    if not settings.asr_enabled:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "reconnaissance désactivée")
    content_type = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if content_type not in AUDIO_TYPES:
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
        alternatives = await asr_service.transcribe(data)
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
    return AsrResult(alternatives=alternatives)
