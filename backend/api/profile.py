"""Profil de l'apprenant connecté."""

from typing import Any

from fastapi import APIRouter
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from backend.api.deps import CurrentUser, DbSession
from backend.database import utcnow
from backend.models.profile import Profile
from backend.models.user import User
from backend.schemas.profile import ProfileData, ProfileRead, ProfileUpdate

router = APIRouter(prefix="/profile", tags=["profile"])

# Champs ajoutés après la première version du profil (lots NIVEAUX et PILOTE)
_LATER_FIELDS = frozenset({"theme_levels", "dismissed_level_ups", "callsign"})


async def _get_or_create(db: AsyncSession, user: User) -> Profile:
    profile = await db.get(Profile, user.id)
    if profile is None:
        profile = Profile(user_id=user.id)
        db.add(profile)
        await db.flush()
    return profile


def _read(profile: Profile) -> ProfileRead:
    return ProfileRead.model_validate(profile, from_attributes=True)


@router.get("")
async def get_profile(user: CurrentUser, db: DbSession) -> ProfileRead:
    profile = await _get_or_create(db, user)
    await db.commit()
    return _read(profile)


@router.put("")
async def put_profile(body: ProfileUpdate, user: CurrentUser, db: DbSession) -> ProfileRead:
    """Remplace le profil si la modification reçue est plus récente que celle stockée.

    Une modification plus ancienne (un appareil resté hors ligne) est ignorée, et la réponse
    renvoie le profil qui fait foi. Une horloge d'appareil en avance est ramenée à l'heure du
    serveur, pour qu'elle ne gagne pas toutes les écritures suivantes.
    """
    profile = await _get_or_create(db, user)
    updated_at = min(body.updated_at, utcnow())
    values: dict[str, Any] = {name: getattr(body, name) for name in ProfileData.model_fields}
    # Une version de l'app d'avant ces champs (PWA pas encore mise à jour) ne les envoie pas :
    # ils gardent alors leur valeur au lieu de revenir à vide
    for name in _LATER_FIELDS - body.model_fields_set:
        del values[name]
    values["rewards"] = [reward.model_dump() for reward in body.rewards]
    # Comparaison faite par SQLite dans l'écriture même : de deux PUT simultanés, le plus
    # ancien ne peut pas écraser le plus récent
    await db.execute(
        update(Profile)
        .where(Profile.user_id == user.id, Profile.updated_at < updated_at)
        .values(**values, updated_at=updated_at)
        .execution_options(synchronize_session=False)
    )
    await db.commit()
    await db.refresh(profile)
    return _read(profile)
