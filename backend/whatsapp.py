import hashlib
import hmac
import json
import logging
import re
import sqlite3
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from threading import Lock
from typing import Any
from uuid import NAMESPACE_URL, uuid5

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request
from fastapi.responses import PlainTextResponse

logger = logging.getLogger(__name__)
_message_lock = Lock()


@dataclass(frozen=True)
class WhatsAppConfig:
    verify_token: str
    app_secret: str
    access_token: str
    phone_number_id: str
    allowed_phone_numbers: frozenset[str]
    graph_api_version: str

    @classmethod
    def from_env(cls) -> "WhatsAppConfig":
        import os

        allowed_numbers = frozenset(
            re.sub(r"\D", "", number)
            for number in os.getenv("WHATSAPP_ALLOWED_PHONE_NUMBERS", "").split(",")
            if re.sub(r"\D", "", number)
        )
        return cls(
            verify_token=os.getenv("WHATSAPP_VERIFY_TOKEN", "").strip(),
            app_secret=os.getenv("WHATSAPP_APP_SECRET", "").strip(),
            access_token=os.getenv("WHATSAPP_ACCESS_TOKEN", "").strip(),
            phone_number_id=os.getenv("WHATSAPP_PHONE_NUMBER_ID", "").strip(),
            allowed_phone_numbers=allowed_numbers,
            graph_api_version=os.getenv(
                "WHATSAPP_GRAPH_API_VERSION", "v26.0"
            ).strip(),
        )

    @property
    def is_configured(self) -> bool:
        return all(
            (
                self.verify_token,
                self.app_secret,
                self.access_token,
                self.phone_number_id,
                self.allowed_phone_numbers,
                re.fullmatch(r"v\d+\.\d+", self.graph_api_version),
            )
        )


def verify_webhook_signature(
    payload: bytes, signature: str | None, app_secret: str
) -> bool:
    if not signature or not signature.startswith("sha256=") or not app_secret:
        return False
    expected = hmac.new(
        app_secret.encode("utf-8"), payload, hashlib.sha256
    ).hexdigest()
    return hmac.compare_digest(signature.removeprefix("sha256="), expected)


def extract_text_messages(payload: dict[str, Any], phone_number_id: str):
    for entry in payload.get("entry", []):
        for change in entry.get("changes", []):
            value = change.get("value", {})
            metadata = value.get("metadata", {})
            if metadata.get("phone_number_id") != phone_number_id:
                continue
            for message in value.get("messages", []):
                if message.get("type") != "text":
                    continue
                sender = re.sub(r"\D", "", message.get("from", ""))
                message_id = message.get("id")
                text = message.get("text", {}).get("body", "").strip()
                if sender and message_id and text:
                    yield sender, message_id, text


def claim_message(database_path: Path, message_id: str) -> bool:
    database_path.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(database_path, timeout=10) as connection:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS whatsapp_messages (
                message_id TEXT PRIMARY KEY,
                status TEXT NOT NULL,
                updated_at INTEGER NOT NULL DEFAULT (unixepoch())
            )
            """
        )
        with connection:
            row = connection.execute(
                "SELECT status, updated_at FROM whatsapp_messages WHERE message_id = ?",
                (message_id,),
            ).fetchone()
            if row and row[0] == "completed":
                return False
            if row and row[0] == "processing" and row[1] > int(time.time()) - 600:
                return False
            connection.execute(
                """
                INSERT INTO whatsapp_messages (message_id, status)
                VALUES (?, 'processing')
                ON CONFLICT(message_id) DO UPDATE SET
                    status = 'processing',
                    updated_at = unixepoch()
                """,
                (message_id,),
            )
    return True


def finish_message(database_path: Path, message_id: str, completed: bool) -> None:
    with sqlite3.connect(database_path, timeout=10) as connection:
        with connection:
            connection.execute(
                """
                UPDATE whatsapp_messages
                SET status = ?, updated_at = unixepoch()
                WHERE message_id = ?
                """,
                ("completed" if completed else "failed", message_id),
            )


def send_whatsapp_text(
    config: WhatsAppConfig, recipient: str, text: str
) -> None:
    url = (
        f"https://graph.facebook.com/{config.graph_api_version}/"
        f"{config.phone_number_id}/messages"
    )
    payload = json.dumps(
        {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": recipient,
            "type": "text",
            "text": {"preview_url": False, "body": text[:4096]},
        }
    ).encode("utf-8")
    request = urllib.request.Request(
        url,
        data=payload,
        headers={
            "Authorization": f"Bearer {config.access_token}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            if response.status >= 300:
                raise RuntimeError(
                    f"WhatsApp Graph API respondió HTTP {response.status}."
                )
    except urllib.error.HTTPError as error:
        details = error.read().decode("utf-8", errors="replace")
        raise RuntimeError(
            f"WhatsApp Graph API respondió HTTP {error.code}: {details[:500]}"
        ) from error


def process_whatsapp_message(
    assistant: Any,
    config: WhatsAppConfig,
    database_path: Path,
    sender: str,
    message_id: str,
    text: str,
) -> None:
    if sender not in config.allowed_phone_numbers:
        logger.warning("Ignoring WhatsApp message from a non-allowlisted number")
        return

    with _message_lock:
        if not claim_message(database_path, message_id):
            return

    delivery_succeeded = False
    try:
        session_id = str(uuid5(NAMESPACE_URL, f"la-cripta:whatsapp:{sender}"))
        result = assistant.run(
            text,
            user_id=f"whatsapp:{sender}",
            session_id=session_id,
            stream=False,
        )
        status = getattr(result, "status", None)
        status_value = getattr(status, "value", status)
        if status_value == "ERROR":
            raise RuntimeError("AgentOS no pudo completar la respuesta.")
        answer = str(getattr(result, "content", "") or "").strip()
        if not answer:
            raise RuntimeError("El agente devolvió una respuesta vacía.")
    except Exception:
        logger.exception("AgentOS failed to process a WhatsApp message")
        answer = "No pude completar esa indicación ahora. Inténtalo de nuevo en unos minutos."

    try:
        send_whatsapp_text(config, sender, answer)
        delivery_succeeded = True
    except Exception:
        logger.exception("Could not deliver the WhatsApp reply")
    finally:
        finish_message(database_path, message_id, delivery_succeeded)


def create_whatsapp_router(
    assistant: Any, database_path: Path, config: WhatsAppConfig
) -> APIRouter:
    router = APIRouter(prefix="/whatsapp", tags=["WhatsApp"])

    @router.get("/webhook", response_class=PlainTextResponse)
    async def verify_webhook(request: Request) -> PlainTextResponse:
        if not config.verify_token:
            raise HTTPException(
                status_code=503, detail="WhatsApp webhook is not configured."
            )
        mode = request.query_params.get("hub.mode")
        token = request.query_params.get("hub.verify_token")
        challenge = request.query_params.get("hub.challenge")
        if (
            mode != "subscribe"
            or not challenge
            or not token
            or not hmac.compare_digest(token, config.verify_token)
        ):
            raise HTTPException(status_code=403, detail="Webhook verification failed.")
        return PlainTextResponse(challenge)

    @router.post("/webhook")
    async def receive_webhook(
        request: Request, background_tasks: BackgroundTasks
    ) -> dict[str, str]:
        if not config.is_configured:
            raise HTTPException(
                status_code=503, detail="WhatsApp webhook is not fully configured."
            )

        body = await request.body()
        signature = request.headers.get("X-Hub-Signature-256")
        if not verify_webhook_signature(body, signature, config.app_secret):
            raise HTTPException(status_code=401, detail="Invalid webhook signature.")

        try:
            payload = json.loads(body)
        except json.JSONDecodeError as error:
            raise HTTPException(status_code=400, detail="Invalid JSON payload.") from error

        if not isinstance(payload, dict):
            raise HTTPException(status_code=400, detail="Invalid JSON payload.")

        if payload.get("object") != "whatsapp_business_account":
            return {"status": "ignored"}

        for sender, message_id, text in extract_text_messages(
            payload, config.phone_number_id
        ):
            background_tasks.add_task(
                process_whatsapp_message,
                assistant,
                config,
                database_path,
                sender,
                message_id,
                text,
            )
        return {"status": "accepted"}

    return router
