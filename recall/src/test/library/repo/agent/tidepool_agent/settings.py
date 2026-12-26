"""Reads /etc/tidepool/agent.yaml and complains early."""

from __future__ import annotations

import os
import socket
import stat
from dataclasses import dataclass, field, fields
from pathlib import Path

import yaml

DEFAULT_TOKEN_FILE = "/etc/tidepool/token"


class SettingsError(Exception):
    pass


@dataclass
class Settings:
    server: str
    token: str
    name: str = field(default_factory=socket.gethostname)
    interval_s: float = 60
    buffer_path: str = "/var/lib/tidepool-agent/buffer.db"
    buffer_max_mb: int = 64
    sensors: list[dict] = field(default_factory=list)


def load_settings(path: str, *, server: str | None = None, fake: bool = False) -> Settings:
    raw: dict = {}
    if Path(path).exists():
        raw = yaml.safe_load(Path(path).read_text()) or {}
    elif not fake:
        raise SettingsError(f"{path} is not there. docs/install.md has one to start from.")

    if server:
        raw["server"] = server
    if fake:
        raw["sensors"] = [{"kind": "fake_tide", "channel": "level"}]
        raw.setdefault("buffer_path", ":memory:")
    if "server" not in raw:
        raise SettingsError("server is missing. Write the address of the tidepool server.")

    token_file = os.environ.get("TIDEPOOL_TOKEN_FILE") or raw.pop("token_file", DEFAULT_TOKEN_FILE)
    raw.pop("token_file", None)
    raw["token"] = "fake" if fake else read_token(Path(token_file))

    known = {f.name for f in fields(Settings)}
    unknown = sorted(set(raw) - known)
    if unknown:
        raise SettingsError(f"{path}: unknown setting {', '.join(unknown)}")
    if raw.get("interval_s", 60) < 1:
        raise SettingsError("interval_s below one second is not supported. Use a microcontroller and serial_frame.")
    return Settings(**raw)


def read_token(path: Path) -> str:
    try:
        mode = path.stat().st_mode
    except FileNotFoundError:
        raise SettingsError(f"{path} is not there. Make a token on the dashboard, under Agents > New.") from None
    if mode & (stat.S_IRGRP | stat.S_IROTH):
        raise SettingsError(f"token file is readable by others: chmod 600 {path}")
    token = path.read_text().strip()
    if not token.startswith("tp_"):
        raise SettingsError(f"{path} does not hold a token. They begin with tp_")
    return token
