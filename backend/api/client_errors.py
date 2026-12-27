"""Erreurs du front : une ligne dans le journal du serveur, rien en base."""

import logging
from typing import Annotated

from fastapi import APIRouter, HTTPException, Request, status
from pydantic import Field, StringConstraints, ValidationError

from backend.api.deps import CurrentUser, read_body
from backend.config import get_settings
from backend.schemas.base import ApiModel
from backend.services.rate_limit import client_errors_limiter
from backend.services.security import one_line, redact_tokens

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/client-errors", tags=["client-errors"])

MAX_BYTES = 4096

# Nom de route, version, commit : jamais une adresse, qui peut porter un jeton
Label = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_.+-]{0,64}$")]


class ClientError(ApiModel):
    message: str = Field(min_length=1)
    stack: str = ""
    route: Label = ""
    version: Label = ""
    commit: Label = ""


@router.post("", status_code=status.HTTP_204_NO_CONTENT)
async def report_client_error(request: Request, user: CurrentUser) -> None:
    """Écrit l'erreur au journal, avec le numéro du compte et sans son identifiant."""
    wait = client_errors_limiter.acquire(user.id, get_settings().client_errors_per_minute)
    if wait:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "trop de requêtes, réessaie dans un instant",
            headers={"Retry-After": str(wait)},
        )
    body = await read_body(request, MAX_BYTES, "erreur trop longue")
    try:
        error = ClientError.model_validate_json(body)
    except ValidationError:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "erreur mal formée") from None
    logger.warning(
        "Erreur du front (compte %d, route %s, version %s, commit %s) : %s | %s",
        user.id,
        error.route or "inconnue",
        error.version or "inconnue",
        error.commit or "inconnu",
        one_line(redact_tokens(error.message)),
        one_line(redact_tokens(error.stack)) or "sans pile",
    )
