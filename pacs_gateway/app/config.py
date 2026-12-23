import os
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Settings:
    orthanc_url: str
    orthanc_user: str
    orthanc_password: str
    service_key: str
    link_secret: str
    data_dir: Path
    allowed_origins: tuple[str, ...]
    link_ttl_seconds: int = 3600
    idle_seconds: int = 24 * 3600

    def __post_init__(self):
        for name in ("orthanc_password", "service_key", "link_secret"):
            if not getattr(self, name):
                raise ValueError(f"{name} boş olamaz")

    @classmethod
    def from_env(cls) -> "Settings":
        return cls(
            orthanc_url=os.environ["ORTHANC_URL"],
            orthanc_user=os.environ.get("ORTHANC_USER", "gateway"),
            orthanc_password=os.environ.get("ORTHANC_PASSWORD", ""),
            service_key=os.environ.get("PACS_SERVICE_KEY", ""),
            link_secret=os.environ.get("PACS_LINK_SECRET", ""),
            data_dir=Path(os.environ.get("DATA_DIR", "/data")),
            allowed_origins=tuple(os.environ.get("ALLOWED_ORIGINS", "http://localhost:5173").split(",")),
        )
