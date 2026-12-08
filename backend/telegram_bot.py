import asyncio
import logging
import os
from contextlib import asynccontextmanager
from typing import Any
from uuid import NAMESPACE_URL, uuid5

from fastapi import FastAPI
from telegram import Update
from telegram.ext import (
    Application,
    CommandHandler,
    ContextTypes,
    MessageHandler,
    filters,
)

logger = logging.getLogger(__name__)
MAX_TELEGRAM_MESSAGE_LENGTH = 4000


def _allowed_chat_ids() -> frozenset[int]:
    values = os.getenv("TELEGRAM_ALLOWED_CHAT_IDS", "").split(",")
    try:
        return frozenset(int(value.strip()) for value in values if value.strip())
    except ValueError as error:
        raise ValueError(
            "TELEGRAM_ALLOWED_CHAT_IDS debe contener IDs numéricos separados por comas."
        ) from error


def _split_message(text: str) -> list[str]:
    chunks: list[str] = []
    remaining = text.strip()
    while len(remaining) > MAX_TELEGRAM_MESSAGE_LENGTH:
        split_at = remaining.rfind("\n", 0, MAX_TELEGRAM_MESSAGE_LENGTH)
        if split_at < 1:
            split_at = MAX_TELEGRAM_MESSAGE_LENGTH
        chunks.append(remaining[:split_at].strip())
        remaining = remaining[split_at:].strip()
    if remaining:
        chunks.append(remaining)
    return chunks


def configure_telegram(app: FastAPI, assistant: Any) -> None:
    token = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
    if not token:
        logger.info("Telegram bot is disabled; TELEGRAM_BOT_TOKEN is not configured.")
        return

    allowed_chat_ids = _allowed_chat_ids()
    bot_app = Application.builder().token(token).build()

    async def start(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
        del context
        chat = update.effective_chat
        message = update.effective_message
        if chat is None or message is None:
            return
        if chat.id in allowed_chat_ids:
            await message.reply_text(
                "¡Hola! Ya puedes enviar una indicación escrita al asistente."
            )
        else:
            await message.reply_text(
                "Tu chat aún no está autorizado. Tu ID de Telegram es "
                f"{chat.id}. Añádelo a TELEGRAM_ALLOWED_CHAT_IDS en backend/.env "
                "y reinicia la aplicación."
            )

    async def show_id(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
        del context
        chat = update.effective_chat
        message = update.effective_message
        if chat is not None and message is not None:
            await message.reply_text(f"Tu ID de Telegram es: {chat.id}")

    async def handle_message(
        update: Update, context: ContextTypes.DEFAULT_TYPE
    ) -> None:
        chat = update.effective_chat
        message = update.effective_message
        if chat is None or message is None or not message.text:
            return
        if chat.id not in allowed_chat_ids:
            await message.reply_text(
                "Este chat no está autorizado. Usa /id y pide al administrador "
                "que agregue ese ID a TELEGRAM_ALLOWED_CHAT_IDS."
            )
            return

        await context.bot.send_chat_action(chat_id=chat.id, action="typing")
        try:
            response = await asyncio.to_thread(
                assistant.run,
                message.text.strip(),
                user_id=f"telegram:{chat.id}",
                session_id=str(
                    uuid5(NAMESPACE_URL, f"la-cripta:telegram:{chat.id}")
                ),
                stream=False,
            )
            status = getattr(response, "status", None)
            if getattr(status, "value", status) == "ERROR":
                raise RuntimeError("AgentOS no pudo completar la respuesta.")
            answer = str(getattr(response, "content", "") or "").strip()
            if not answer:
                raise RuntimeError("El agente devolvió una respuesta vacía.")
        except Exception:
            logger.exception("AgentOS failed to process a Telegram message")
            answer = (
                "No pude completar esa indicación ahora. Inténtalo de nuevo "
                "en unos minutos."
            )

        for chunk in _split_message(answer):
            await message.reply_text(chunk)

    bot_app.add_handler(CommandHandler("start", start, filters=filters.ChatType.PRIVATE))
    bot_app.add_handler(CommandHandler("id", show_id, filters=filters.ChatType.PRIVATE))
    bot_app.add_handler(
        MessageHandler(
            filters.ChatType.PRIVATE & filters.TEXT & ~filters.COMMAND,
            handle_message,
        )
    )

    async def start_polling() -> None:
        await bot_app.initialize()
        await bot_app.start()
        if bot_app.updater is None:
            raise RuntimeError("El bot de Telegram no tiene un actualizador.")
        await bot_app.updater.start_polling()
        logger.info("Telegram bot polling started.")

    async def stop_polling() -> None:
        if bot_app.updater is not None and bot_app.updater.running:
            await bot_app.updater.stop()
        if bot_app.running:
            await bot_app.stop()
        await bot_app.shutdown()
        logger.info("Telegram bot polling stopped.")

    original_lifespan = app.router.lifespan_context

    @asynccontextmanager
    async def telegram_lifespan(application: FastAPI):
        async with original_lifespan(application):
            await start_polling()
            try:
                yield
            finally:
                await stop_polling()

    app.router.lifespan_context = telegram_lifespan
