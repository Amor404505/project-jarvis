import asyncio
import json
from typing import Any, AsyncIterator

from app.providers.base import ModelProvider, ProviderResult


class MockProvider(ModelProvider):
    """Offline fallback provider so Stage 1 MVP can be tested without an API key."""

    name = "mock"
    default_model = "jarvis-mock-v1"

    def is_configured(self) -> bool:
        return True

    async def complete(
        self,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None = None,
        model: str | None = None,
    ) -> ProviderResult:
        # If tool result is already present at the tail, summarize it naturally.
        if messages and messages[-1].get("role") == "tool":
            tool_content = messages[-1].get("content", "")
            return ProviderResult(
                content=f"（本地演示模式）{tool_content}\n\n提示：在根目录 `.env` 中填入 `DEEPSEEK_API_KEY` 后重启 AI 服务，即可自动切换为 DeepSeek 真实大模型对话。"
            )

        last_user = ""
        for msg in reversed(messages):
            if msg.get("role") == "user":
                last_user = msg.get("content", "")
                break

        if tools:
            if any(k in last_user for k in ("几点", "时间", "日期", "星期")):
                return ProviderResult(
                    content="",
                    tool_calls=[
                        {
                            "id": "mock_call_time",
                            "type": "function",
                            "function": {
                                "name": "get_current_time",
                                "arguments": "{}",
                            },
                        }
                    ],
                )
            if any(k in last_user for k in ("待办", "提醒我", "todo", "TODO")):
                title = last_user.replace("帮我记一个待办", "").replace("添加待办", "").replace("待办", "").strip("：: ，,")
                if not title:
                    title = last_user[:30]
                return ProviderResult(
                    content="",
                    tool_calls=[
                        {
                            "id": "mock_call_todo",
                            "type": "function",
                            "function": {
                                "name": "create_todo",
                                "arguments": json.dumps({"title": title, "priority": "MEDIUM"}, ensure_ascii=False),
                            },
                        }
                    ],
                )
            if any(k in last_user for k in ("记住", "偏好", "我喜欢")):
                return ProviderResult(
                    content="",
                    tool_calls=[
                        {
                            "id": "mock_call_memory",
                            "type": "function",
                            "function": {
                                "name": "save_memory",
                                "arguments": json.dumps({"content": last_user, "category": "preference"}, ensure_ascii=False),
                            },
                        }
                    ],
                )
            if any(k in last_user for k in ("开锁", "开门", "关机", "断电", "清空数据")):
                return ProviderResult(
                    content="",
                    tool_calls=[
                        {
                            "id": "mock_call_sensitive",
                            "type": "function",
                            "function": {
                                "name": "request_sensitive_action",
                                "arguments": json.dumps(
                                    {
                                        "action_type": "SENSITIVE_COMMAND",
                                        "description": f"执行高权限请求：{last_user}",
                                    },
                                    ensure_ascii=False,
                                ),
                            },
                        }
                    ],
                )

        return ProviderResult(
            content=(
                f"你好，我是 Project JARVIS（当前运行在**本地演示模式**）。\n\n"
                f"我已收到你的消息：「{last_user}」。\n"
                f"你可以试着让我：\n"
                f"- 「现在几点了？」（测试时间工具调用）\n"
                f"- 「帮我记一个待办：整理智能家居清单」（测试待办入库）\n"
                f"- 「记住我喜欢安静的夜间灯光」（测试记忆保存）\n"
                f"- 「帮我开门」（测试敏感操作权限拦截与确认）\n\n"
                f"在 `.env` 填入 `DEEPSEEK_API_KEY` 后，系统会自动路由到 DeepSeek 模型。"
            )
        )

    async def stream_text(
        self,
        messages: list[dict[str, Any]],
        model: str | None = None,
    ) -> AsyncIterator[str]:
        res = await self.complete(messages=messages, tools=None, model=model)
        chunk_size = 12
        for i in range(0, len(res.content), chunk_size):
            yield res.content[i : i + chunk_size]
            await asyncio.sleep(0.015)
