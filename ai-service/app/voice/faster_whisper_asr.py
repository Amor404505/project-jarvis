import asyncio
import importlib
from pathlib import Path
import threading
from typing import Any
from weakref import WeakKeyDictionary

from app.config import settings
from app.voice.base import AsrProvider


class FasterWhisperAsrProvider(AsrProvider):
    """Local faster-whisper ASR provider with lazy loading and cooperative cancellation."""

    name = "faster-whisper"

    def __init__(
        self,
        model_size: str | None = None,
        local_dir: str | None = None,
        local_files_only: bool | None = None,
        device: str | None = None,
        compute_type: str | None = None,
        beam_size: int | None = None,
        vad_filter: bool | None = None,
    ) -> None:
        self._model_size = model_size
        self._local_dir = local_dir
        self._local_files_only = local_files_only
        self._device = device
        self._compute_type = compute_type
        self._beam_size = beam_size
        self._vad_filter = vad_filter

        self._model: Any | None = None
        self._loaded_model_key: tuple[Any, ...] | None = None
        self._load_lock = threading.Lock()
        self._infer_lock = threading.Lock()
        self._loop_locks_guard = threading.Lock()
        self._loop_locks: WeakKeyDictionary[asyncio.AbstractEventLoop, asyncio.Lock] = (
            WeakKeyDictionary()
        )

    @staticmethod
    def _import_dependencies() -> tuple[Any, Any]:
        try:
            faster_whisper_mod = importlib.import_module("faster_whisper")
            numpy_mod = importlib.import_module("numpy")
        except Exception as exc:
            raise RuntimeError(
                "本地 ASR 依赖（faster-whisper / numpy）未安装或不可用，"
                "请先安装 ai-service/requirements-voice.txt"
            ) from exc

        if (
            faster_whisper_mod is None
            or numpy_mod is None
            or not hasattr(faster_whisper_mod, "WhisperModel")
        ):
            raise RuntimeError(
                "本地 ASR 依赖（faster-whisper / numpy）不完整，无法初始化 WhisperModel"
            )
        return faster_whisper_mod, numpy_mod

    def is_configured(self) -> bool:
        if not settings.voice_enabled:
            return False
        try:
            self._import_dependencies()
            return True
        except RuntimeError:
            return False

    def reset_model(self) -> None:
        """Release cached WhisperModel instance (primarily for testing/reload)."""
        with self._load_lock:
            self._model = None
            self._loaded_model_key = None

    def _resolve_model_target(self) -> tuple[str, bool, str, str]:
        raw_local_dir = (
            self._local_dir if self._local_dir is not None else settings.voice_asr_local_dir
        )
        local_dir_str = (raw_local_dir or "").strip()
        device = (
            (self._device if self._device is not None else settings.voice_asr_device)
            or "cpu"
        ).strip() or "cpu"
        compute_type = (
            (
                self._compute_type
                if self._compute_type is not None
                else settings.voice_asr_compute_type
            )
            or "int8"
        ).strip() or "int8"

        if local_dir_str:
            dir_path = Path(local_dir_str)
            if not dir_path.is_dir() or not (dir_path / "model.bin").is_file():
                raise RuntimeError(
                    f"本地 ASR 模型目录不存在或缺少 model.bin：{dir_path}"
                )
            return str(dir_path), True, device, compute_type

        model_name = (
            (self._model_size if self._model_size is not None else settings.voice_asr_model)
            or "small"
        ).strip() or "small"
        local_files_only = bool(
            self._local_files_only
            if self._local_files_only is not None
            else settings.voice_asr_local_files_only
        )
        return model_name, local_files_only, device, compute_type

    def _get_or_load_model(self, faster_whisper_mod: Any) -> Any:
        target, local_files_only, device, compute_type = self._resolve_model_target()
        whisper_cls = getattr(faster_whisper_mod, "WhisperModel", None)
        if whisper_cls is None:
            raise RuntimeError("faster-whisper 缺少 WhisperModel 类")

        model_key = (target, local_files_only, device, compute_type, id(whisper_cls))
        if self._model is not None and self._loaded_model_key == model_key:
            return self._model

        with self._load_lock:
            target, local_files_only, device, compute_type = self._resolve_model_target()
            model_key = (target, local_files_only, device, compute_type, id(whisper_cls))
            if self._model is not None and self._loaded_model_key == model_key:
                return self._model

            try:
                model = whisper_cls(
                    target,
                    device=device,
                    compute_type=compute_type,
                    local_files_only=local_files_only,
                )
            except RuntimeError:
                raise
            except Exception as exc:
                raise RuntimeError(
                    f"本地 ASR 模型加载失败（目标：{target}，仅本地：{local_files_only}）：{exc}"
                ) from exc

            self._model = model
            self._loaded_model_key = model_key
            return model

    def _transcribe_sync(self, pcm_bytes: bytes, language: str) -> str:
        faster_whisper_mod, np = self._import_dependencies()
        model = self._get_or_load_model(faster_whisper_mod)

        audio_array = np.frombuffer(pcm_bytes, dtype=np.int16).astype(np.float32) / 32768.0
        beam_size = int(
            self._beam_size
            if self._beam_size is not None
            else settings.voice_asr_beam_size
        )
        vad_filter = bool(
            self._vad_filter
            if self._vad_filter is not None
            else settings.voice_asr_vad_filter
        )

        with self._infer_lock:
            try:
                result = model.transcribe(
                    audio_array,
                    language=language or None,
                    beam_size=beam_size,
                    vad_filter=vad_filter,
                )
                segments = result[0] if isinstance(result, tuple) else result
                return "".join(getattr(seg, "text", "") for seg in segments).strip()
            except RuntimeError:
                raise
            except Exception as exc:
                raise RuntimeError(f"本地 ASR 语音识别失败：{exc}") from exc

    def _get_loop_lock(self) -> asyncio.Lock:
        loop = asyncio.get_running_loop()
        with self._loop_locks_guard:
            lock = self._loop_locks.get(loop)
            if lock is None:
                lock = asyncio.Lock()
                self._loop_locks[loop] = lock
            return lock

    @staticmethod
    async def _acquire_lock_with_cancel(
        lock: asyncio.Lock,
        cancel_event: asyncio.Event | None,
    ) -> bool:
        if cancel_event is None:
            await lock.acquire()
            return True
        if cancel_event.is_set():
            return False

        acquire_task = asyncio.create_task(lock.acquire())
        cancel_task = asyncio.create_task(cancel_event.wait())
        released = False

        def _release_if_acquired() -> None:
            nonlocal released
            if (
                not released
                and acquire_task.done()
                and not acquire_task.cancelled()
                and acquire_task.exception() is None
            ):
                lock.release()
                released = True

        try:
            done, _ = await asyncio.wait(
                {acquire_task, cancel_task},
                return_when=asyncio.FIRST_COMPLETED,
            )
            if cancel_task in done and cancel_event.is_set():
                _release_if_acquired()
                if not acquire_task.done():
                    acquire_task.cancel()
                await asyncio.gather(acquire_task, return_exceptions=True)
                _release_if_acquired()
                return False
            return True
        except BaseException:
            _release_if_acquired()
            if not acquire_task.done():
                acquire_task.cancel()
            if not cancel_task.done():
                cancel_task.cancel()
            await asyncio.gather(acquire_task, cancel_task, return_exceptions=True)
            _release_if_acquired()
            raise
        finally:
            if not cancel_task.done():
                cancel_task.cancel()
            await asyncio.gather(cancel_task, return_exceptions=True)

    async def transcribe(
        self,
        pcm_bytes: bytes,
        sample_rate: int = 16000,
        language: str = "zh",
        cancel_event: asyncio.Event | None = None,
    ) -> str:
        if cancel_event is not None and cancel_event.is_set():
            return ""
        if not pcm_bytes:
            return ""
        if sample_rate <= 0:
            raise ValueError("采样率必须大于 0")
        if sample_rate != 16000:
            raise ValueError(
                f"不支持的音频采样率：{sample_rate}Hz，ASR 仅支持 16000Hz"
            )
        if len(pcm_bytes) % 2 != 0:
            raise ValueError("PCM 音频数据未按 2 字节（16-bit）对齐")

        lock = self._get_loop_lock()
        acquired = await self._acquire_lock_with_cancel(lock, cancel_event)
        if not acquired:
            return ""

        try:
            if cancel_event is not None and cancel_event.is_set():
                return ""
            transcript = await asyncio.to_thread(
                self._transcribe_sync,
                pcm_bytes,
                language,
            )
            if cancel_event is not None and cancel_event.is_set():
                return ""
            return transcript
        finally:
            lock.release()
