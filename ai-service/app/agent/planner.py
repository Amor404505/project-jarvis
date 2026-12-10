from collections import deque
import json
import re
from typing import Any

from app.agent.tool_safety import build_tool_config_map, is_tool_enabled
from app.models.schemas import (
    AgentDagStepSpec,
    AgentIntentResponse,
    AgentPlanRequest,
    AgentPlanResponse,
)
from app.providers.router import model_router
from app.tools.registry import TOOL_DEFINITIONS

SENSITIVE_GOAL_KEYWORDS: tuple[str, ...] = (
    "开锁",
    "开门",
    "断电",
    "关机",
    "删库",
    "删除全部",
    "清空数据",
    "对外发送",
    "发送邮件",
    "外发",
    "转账",
    "支付",
    "系统命令",
    "重启设备",
)

ROLE_POLICY_MAP: dict[str, str] = {
    "PLANNER": "planning",
    "RESEARCHER": "complex_reasoning",
    "EXECUTOR": "coding",
    "VERIFIER": "complex_reasoning",
    "COORDINATOR": "planning",
}

_COMPLEX_DAG_KEYWORDS: tuple[str, ...] = (
    "梳理项目进度",
    "排查问题",
    "分步骤",
    "制定方案",
    "给出计划",
    "执行计划",
    "调研对比",
    "对比分析",
    "拆解任务",
    "多步骤",
    "工作流",
    "全面分析",
    "深度调研",
    "阶段计划",
    "方案对比",
)

_KNOWLEDGE_MULTI_STEP_KEYWORDS: tuple[str, ...] = (
    "综合分析",
    "对比",
    "汇总",
    "多份文档",
    "交叉比对",
    "深度分析",
    "总结并",
    "结合知识库",
)

_SINGLE_TOOL_KEYWORDS: tuple[str, ...] = (
    "几点",
    "时间",
    "日期",
    "星期",
    "天气",
    "气温",
    "预报",
    "计算",
    "待办",
    "提醒我",
    "todo",
    "记住",
    "偏好",
    "我喜欢",
    "搜索",
    "查一下",
    "网页",
    "http://",
    "https://",
    "开门",
    "开锁",
    "断电",
    "关机",
    "查看任务",
    "项目任务",
)

_CASUAL_GREETINGS: tuple[str, ...] = ("你好", "您好", "hi", "hello", "早上好", "晚上好", "谢谢")


def _extract_goal_text(goal: str, messages: list[Any] | None = None) -> str:
    cleaned = (goal or "").strip()
    if cleaned:
        return cleaned
    if messages:
        for msg in reversed(messages):
            if isinstance(msg, dict):
                role = str(msg.get("role") or "")
                content = str(msg.get("content") or "").strip()
            else:
                role = str(getattr(msg, "role", "") or "")
                content = str(getattr(msg, "content", "") or "").strip()
            if role == "user" and content:
                return content
    return ""


def _contains_sensitive_signal(text: str, tool_hints: list[str] | None = None) -> bool:
    lowered_text = (text or "").strip()
    if any(kw in lowered_text for kw in SENSITIVE_GOAL_KEYWORDS):
        return True
    for hint in tool_hints or []:
        defn = TOOL_DEFINITIONS.get(hint)
        if hint == "request_sensitive_action" or (defn and defn.get("risk_level") == "SENSITIVE"):
            return True
    return False


def classify_intent(
    goal: str,
    messages: list[Any] | None = None,
    allowed_kb_ids: list[int] | None = None,
    force_mode: str | None = None,
) -> AgentIntentResponse:
    """Classify a user goal into GENERAL_CHAT, TOOL_SINGLE, KNOWLEDGE_QA, or COMPLEX_DAG."""
    goal_text = _extract_goal_text(goal, messages)
    if not goal_text:
        raise ValueError("意图识别目标 goal 不能为空")

    kb_ids = [int(x) for x in (allowed_kb_ids or []) if x is not None]
    forced = (force_mode or "").strip().upper()
    if forced and forced not in {"FAST", "DAG"}:
        raise ValueError(f"不支持的 force_mode：{force_mode}，仅支持 FAST 或 DAG")

    if forced == "DAG":
        return AgentIntentResponse(
            intent_type="COMPLEX_DAG",
            execution_mode="DAG",
            confidence=0.98,
            reason="调用方显式指定 force_mode=DAG，进入多步骤 DAG 规划路径",
        )

    has_complex_kw = any(kw in goal_text for kw in _COMPLEX_DAG_KEYWORDS)
    has_seq_pattern = bool(
        re.search(r"先.{1,40}(?:再|然后|接着)", goal_text)
        or re.search(r"首先.{1,40}(?:其次|然后|最后)", goal_text)
        or re.search(
            r"(?:梳理|调研|排查|检索|对比|分析).{1,30}(?:并|后|再).{1,20}(?:制定|给出|生成|输出|排查|方案|计划|报告)",
            goal_text,
        )
    )
    has_kb_multi = bool(kb_ids) and any(kw in goal_text for kw in _KNOWLEDGE_MULTI_STEP_KEYWORDS)
    is_pure_greeting = goal_text.lower() in _CASUAL_GREETINGS or (
        len(goal_text) <= 8 and any(goal_text.lower().startswith(g) for g in _CASUAL_GREETINGS)
    )
    has_single_tool = any(kw in goal_text.lower() for kw in _SINGLE_TOOL_KEYWORDS)

    if forced == "FAST":
        if kb_ids and not is_pure_greeting and not has_single_tool:
            natural_intent = "KNOWLEDGE_QA"
        elif has_single_tool:
            natural_intent = "TOOL_SINGLE"
        else:
            natural_intent = "GENERAL_CHAT"
        return AgentIntentResponse(
            intent_type=natural_intent,  # type: ignore[arg-type]
            execution_mode="FAST",
            confidence=0.95,
            reason="调用方显式指定 force_mode=FAST，走快速直连路径",
        )

    if has_complex_kw or has_seq_pattern:
        return AgentIntentResponse(
            intent_type="COMPLEX_DAG",
            execution_mode="DAG",
            confidence=0.92,
            reason="识别到多步骤协作、梳理排查或调研规划特征，需拆解为 DAG 执行",
        )

    if kb_ids and not is_pure_greeting:
        if has_kb_multi:
            return AgentIntentResponse(
                intent_type="KNOWLEDGE_QA",
                execution_mode="DAG",
                confidence=0.89,
                reason="已绑定知识库且涉及多文档综合对比分析，建议采用 DAG 检索规划",
            )
        if not has_single_tool or any(k in goal_text for k in ("知识库", "文档", "资料", "规范", "制度")):
            return AgentIntentResponse(
                intent_type="KNOWLEDGE_QA",
                execution_mode="FAST",
                confidence=0.88,
                reason="已绑定知识库且为单轮知识问答，走 FAST 检索增强路径",
            )

    if has_single_tool:
        return AgentIntentResponse(
            intent_type="TOOL_SINGLE",
            execution_mode="FAST",
            confidence=0.9,
            reason="识别为单工具直接查询或操作需求，走 FAST 低延迟路径",
        )

    return AgentIntentResponse(
        intent_type="GENERAL_CHAT",
        execution_mode="FAST",
        confidence=0.85,
        reason="常规对话或直接问答，走 FAST 低延迟路径",
    )


def validate_dag_steps(
    steps: list[AgentDagStepSpec | dict[str, Any]],
    max_steps: int = 12,
) -> list[AgentDagStepSpec]:
    """Validate DAG steps with Kahn topological sort to reject cycles, missing deps, duplicates, and overflow."""
    if max_steps < 1:
        raise ValueError("max_steps 必须大于等于 1")
    if not steps:
        raise ValueError("DAG 规划步骤不能为空")
    if len(steps) > max_steps:
        raise ValueError(f"DAG 步骤数量（{len(steps)}）超出最大限制（{max_steps}）")

    normalized: list[AgentDagStepSpec] = []
    step_map: dict[str, AgentDagStepSpec] = {}
    for raw in steps:
        spec = raw if isinstance(raw, AgentDagStepSpec) else AgentDagStepSpec.model_validate(raw)
        key = spec.step_key.strip()
        if not key:
            raise ValueError("DAG 存在空的 step_key")
        if key in step_map:
            raise ValueError(f"DAG 存在重复的 step_key：{key}")
        if not spec.title.strip():
            raise ValueError(f"步骤「{key}」的 title 不能为空")
        if spec.max_attempts < 1:
            raise ValueError(f"步骤「{key}」的 max_attempts 必须大于等于 1")
        if spec.timeout_seconds < 1:
            raise ValueError(f"步骤「{key}」的 timeout_seconds 必须大于等于 1")

        clean_deps = list(dict.fromkeys(d.strip() for d in spec.depends_on if d and d.strip()))
        clean_spec = spec.model_copy(
            update={
                "step_key": key,
                "title": spec.title.strip(),
                "agent_role": (spec.agent_role or "EXECUTOR").strip().upper(),
                "depends_on": clean_deps,
            }
        )
        normalized.append(clean_spec)
        step_map[key] = clean_spec

    in_degree: dict[str, int] = {spec.step_key: 0 for spec in normalized}
    dependents: dict[str, list[str]] = {spec.step_key: [] for spec in normalized}

    for spec in normalized:
        for dep in spec.depends_on:
            if dep == spec.step_key:
                raise ValueError(f"步骤「{spec.step_key}」存在自依赖环路")
            if dep not in step_map:
                raise ValueError(
                    f"步骤「{spec.step_key}」依赖的前置步骤「{dep}」不存在"
                )
            dependents[dep].append(spec.step_key)
            in_degree[spec.step_key] += 1

    queue: deque[str] = deque(
        spec.step_key for spec in normalized if in_degree[spec.step_key] == 0
    )
    visited = 0
    while queue:
        current = queue.popleft()
        visited += 1
        for nxt in dependents[current]:
            in_degree[nxt] -= 1
            if in_degree[nxt] == 0:
                queue.append(nxt)

    if visited != len(normalized):
        cyclic = [k for k, deg in in_degree.items() if deg > 0]
        raise ValueError(f"DAG 存在循环依赖（cycle），涉及步骤：{', '.join(cyclic)}")

    return normalized


def _sanitize_step(
    spec: AgentDagStepSpec,
    *,
    goal_text: str,
    tool_cfg_map: dict[str, dict[str, Any]],
) -> AgentDagStepSpec:
    role = (spec.agent_role or "EXECUTOR").strip().upper()
    if role not in ROLE_POLICY_MAP:
        role = "EXECUTOR"

    policy_key = (spec.model_policy_key or "").strip()
    if not policy_key or policy_key == "chat_default":
        policy_key = ROLE_POLICY_MAP[role]

    filtered_hints: list[str] = []
    for hint in spec.tool_hints:
        h = str(hint or "").strip()
        if not h:
            continue
        if h == "request_sensitive_action" or is_tool_enabled(h, tool_cfg_map):
            filtered_hints.append(h)

    requires_approval = bool(spec.requires_approval)
    step_text = f"{spec.title} {json.dumps(spec.input_payload, ensure_ascii=False)}"
    if _contains_sensitive_signal(step_text, filtered_hints):
        requires_approval = True
    elif role == "EXECUTOR" and _contains_sensitive_signal(goal_text, None):
        # Ensure sensitive goals always gate execution nodes behind approval.
        requires_approval = True

    return spec.model_copy(
        update={
            "agent_role": role,
            "model_policy_key": policy_key,
            "tool_hints": filtered_hints,
            "requires_approval": requires_approval,
        }
    )


def _build_deterministic_steps(
    req: AgentPlanRequest,
    intent: AgentIntentResponse,
) -> list[AgentDagStepSpec]:
    goal_text = req.goal.strip()
    short_goal = goal_text[:36] + ("..." if len(goal_text) > 36 else "")
    tool_cfg_map = build_tool_config_map(req.tool_configs)
    has_kb = bool(req.allowed_kb_ids)
    has_sensitive = _contains_sensitive_signal(goal_text)

    if req.max_steps == 1:
        return [
            _sanitize_step(
                AgentDagStepSpec(
                    step_key="execute_goal",
                    title=f"执行并汇总：{short_goal}",
                    agent_role="EXECUTOR",
                    priority=100,
                    depends_on=[],
                    conflict_key="workspace_write",
                    model_policy_key="coding",
                    requires_approval=has_sensitive,
                    tool_hints=["request_sensitive_action"] if has_sensitive else ["list_project_tasks"],
                    input_payload={"goal": goal_text},
                ),
                goal_text=goal_text,
                tool_cfg_map=tool_cfg_map,
            )
        ]

    if req.max_steps == 2:
        raw_steps = [
            AgentDagStepSpec(
                step_key="plan_decompose",
                title=f"分析目标并制定方案：{short_goal}",
                agent_role="PLANNER",
                priority=100,
                depends_on=[],
                model_policy_key="planning",
                input_payload={"goal": goal_text},
            ),
            AgentDagStepSpec(
                step_key="execute_and_verify",
                title="执行核心任务并校验输出",
                agent_role="EXECUTOR",
                priority=80,
                depends_on=["plan_decompose"],
                conflict_key="workspace_write",
                model_policy_key="coding",
                requires_approval=has_sensitive,
                tool_hints=(
                    ["request_sensitive_action"]
                    if has_sensitive
                    else (["search_knowledge"] if has_kb else ["list_project_tasks", "create_todo"])
                ),
                input_payload={"goal": goal_text},
            ),
        ]
        return [
            _sanitize_step(s, goal_text=goal_text, tool_cfg_map=tool_cfg_map)
            for s in raw_steps
        ]

    if req.max_steps in (3, 4):
        raw_steps = [
            AgentDagStepSpec(
                step_key="plan_decompose",
                title=f"拆解任务目标：{short_goal}",
                agent_role="PLANNER",
                priority=100,
                depends_on=[],
                model_policy_key="planning",
                input_payload={"goal": goal_text},
            ),
            AgentDagStepSpec(
                step_key="research_context",
                title="检索知识库与项目上下文" if has_kb else "调研背景资料与当前状态",
                agent_role="RESEARCHER",
                priority=90,
                depends_on=["plan_decompose"],
                model_policy_key="complex_reasoning",
                tool_hints=(
                    ["search_knowledge", "list_project_tasks"]
                    if has_kb
                    else ["list_project_tasks", "list_todos"]
                ),
                input_payload={"goal": goal_text, "allowed_kb_ids": req.allowed_kb_ids},
            ),
            AgentDagStepSpec(
                step_key="execute_core",
                title="执行关键操作与状态更新" if has_sensitive else "落盘执行方案与待办同步",
                agent_role="EXECUTOR",
                priority=70,
                depends_on=["research_context"],
                conflict_key="workspace_write",
                model_policy_key="coding",
                requires_approval=has_sensitive,
                tool_hints=(
                    ["request_sensitive_action"]
                    if has_sensitive
                    else ["create_todo", "save_memory"]
                ),
                input_payload={"goal": goal_text},
            ),
        ]
        if req.max_steps == 4:
            raw_steps.append(
                AgentDagStepSpec(
                    step_key="verify_summary",
                    title="独立校验执行结果并输出报告",
                    agent_role="VERIFIER",
                    priority=50,
                    depends_on=["execute_core"],
                    model_policy_key="complex_reasoning",
                    input_payload={"goal": goal_text},
                )
            )
        return [
            _sanitize_step(s, goal_text=goal_text, tool_cfg_map=tool_cfg_map)
            for s in raw_steps
        ]

    # Full 5-to-6 step multi-role DAG with parallel research & conflict-protected execution writes
    research_kb_or_web = AgentDagStepSpec(
        step_key="research_knowledge" if has_kb else "research_external",
        title="检索授权知识库相关依据" if has_kb else "检索公开参考资料与上下文",
        agent_role="RESEARCHER",
        priority=90,
        depends_on=["plan_decompose"],
        model_policy_key="complex_reasoning",
        tool_hints=["search_knowledge"] if has_kb else ["web_search"],
        input_payload={"goal": goal_text, "allowed_kb_ids": req.allowed_kb_ids},
    )
    research_tasks = AgentDagStepSpec(
        step_key="research_project_state",
        title="梳理项目任务进度与待办现状",
        agent_role="RESEARCHER",
        priority=88,
        depends_on=["plan_decompose"],
        model_policy_key="complex_reasoning",
        tool_hints=["list_project_tasks", "list_todos"],
        input_payload={"goal": goal_text},
    )
    research_deps = [research_kb_or_web.step_key, research_tasks.step_key]

    exec_primary = AgentDagStepSpec(
        step_key="execute_todo_plan",
        title="生成可执行计划并登记待办清单",
        agent_role="EXECUTOR",
        priority=70,
        depends_on=research_deps,
        conflict_key="workspace_write",
        model_policy_key="coding",
        requires_approval=False,
        tool_hints=["create_todo"],
        input_payload={"goal": goal_text},
    )

    if has_sensitive:
        exec_secondary = AgentDagStepSpec(
            step_key="execute_sensitive_op",
            title=f"执行高风险操作审批：{short_goal}",
            agent_role="EXECUTOR",
            priority=65,
            depends_on=research_deps,
            conflict_key="workspace_write",
            model_policy_key="coding",
            requires_approval=True,
            tool_hints=["request_sensitive_action"],
            input_payload={"goal": goal_text},
        )
    else:
        exec_secondary = AgentDagStepSpec(
            step_key="execute_memory_archive",
            title="归档关键结论至长期记忆",
            agent_role="EXECUTOR",
            priority=65,
            depends_on=research_deps,
            conflict_key="workspace_write",
            model_policy_key="coding",
            requires_approval=False,
            tool_hints=["save_memory"],
            input_payload={"goal": goal_text},
        )

    plan_step = AgentDagStepSpec(
        step_key="plan_decompose",
        title=f"拆解目标与制定执行路径：{short_goal}",
        agent_role="PLANNER",
        priority=100,
        depends_on=[],
        model_policy_key="planning",
        input_payload={"goal": goal_text, "intent_type": intent.intent_type},
    )

    verify_step = AgentDagStepSpec(
        step_key="verify_deliverable",
        title="独立审核各步骤产出并汇总最终结论",
        agent_role="VERIFIER",
        priority=50,
        depends_on=[exec_primary.step_key, exec_secondary.step_key],
        model_policy_key="complex_reasoning",
        input_payload={"goal": goal_text},
    )

    if req.max_steps == 5:
        # Compact to 5 steps while retaining all 4 roles and conflict_key / approval coverage.
        verify_step = verify_step.model_copy(update={"depends_on": [exec_secondary.step_key]})
        exec_secondary = exec_secondary.model_copy(update={"depends_on": [exec_primary.step_key]})
        raw_steps = [
            plan_step,
            research_kb_or_web,
            exec_primary,
            exec_secondary,
            verify_step,
        ]
    else:
        raw_steps = [
            plan_step,
            research_kb_or_web,
            research_tasks,
            exec_primary,
            exec_secondary,
            verify_step,
        ]

    return [
        _sanitize_step(s, goal_text=goal_text, tool_cfg_map=tool_cfg_map)
        for s in raw_steps
    ]


def _extract_json_object(raw_text: str) -> dict[str, Any]:
    text = (raw_text or "").strip()
    if not text:
        raise ValueError("模型返回空内容")
    fenced = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, flags=re.S | re.I)
    if fenced:
        text = fenced.group(1).strip()
    else:
        start = text.find("{")
        end = text.rfind("}")
        if start != -1 and end > start:
            text = text[start : end + 1]
    parsed = json.loads(text)
    if not isinstance(parsed, dict):
        raise ValueError("模型返回结构不是 JSON 对象")
    return parsed


async def _try_llm_plan(
    req: AgentPlanRequest,
    intent: AgentIntentResponse,
) -> tuple[str, list[AgentDagStepSpec]] | None:
    cfg = req.provider_config
    if cfg is None or (cfg.provider_code or "").strip().lower() == "mock":
        return None

    provider = model_router.build_runtime_provider(cfg)
    if not provider.is_configured():
        return None

    tool_cfg_map = build_tool_config_map(req.tool_configs)
    prompt = (
        "你是 Project JARVIS 的高级任务规划器（Planner）。请把用户目标拆解为严格无环的有向无环图（DAG）。\n"
        f"用户目标：{req.goal.strip()}\n"
        f"最大步骤数：{req.max_steps}\n"
        f"已授权知识库 ID：{req.allowed_kb_ids}\n"
        "请只输出纯 JSON，格式如下：\n"
        "{\n"
        '  "plan_summary": "一句话中文规划摘要",\n'
        '  "steps": [\n'
        "    {\n"
        '      "step_key": "英文唯一标识",\n'
        '      "title": "中文步骤名称",\n'
        '      "agent_role": "PLANNER|RESEARCHER|EXECUTOR|VERIFIER",\n'
        '      "priority": 100,\n'
        '      "depends_on": [],\n'
        '      "conflict_key": null,\n'
        '      "model_policy_key": "planning|complex_reasoning|coding",\n'
        '      "requires_approval": false,\n'
        '      "max_attempts": 2,\n'
        '      "timeout_seconds": 45,\n'
        '      "tool_hints": [],\n'
        '      "input_payload": {}\n'
        "    }\n"
        "  ]\n"
        "}\n"
        "要求：1) 同一批存在并发写入冲突的步骤必须设置相同非空 conflict_key；"
        "2) 涉及开锁/断电/删库/对外发送等敏感动作的步骤必须设置 requires_approval=true；"
        "3) 严格确保无环且步骤数不超过限制。"
    )
    try:
        res = await provider.complete(
            messages=[
                {"role": "system", "content": "你只返回合法 JSON，不输出多余解释文本。"},
                {"role": "user", "content": prompt},
            ],
            tools=None,
            model=cfg.model_name,
            temperature=0.2,
        )
        parsed = _extract_json_object(res.content)
        raw_steps = parsed.get("steps")
        if not isinstance(raw_steps, list) or not raw_steps:
            return None
        sanitized = [
            _sanitize_step(
                AgentDagStepSpec.model_validate(item),
                goal_text=req.goal,
                tool_cfg_map=tool_cfg_map,
            )
            for item in raw_steps
        ]
        validated = validate_dag_steps(sanitized, max_steps=req.max_steps)
        summary = str(parsed.get("plan_summary") or "").strip() or (
            f"已基于 {intent.intent_type} 意图生成 {len(validated)} 步协同执行计划"
        )
        return summary, validated
    except Exception:
        return None


async def generate_agent_plan(req: AgentPlanRequest) -> AgentPlanResponse:
    """Generate a topologically validated multi-role DAG plan with deterministic fallback."""
    goal_text = _extract_goal_text(req.goal, req.messages)
    if not goal_text:
        raise ValueError("规划目标 goal 不能为空")
    if req.max_steps < 1:
        raise ValueError("max_steps 必须大于等于 1")

    normalized_req = req.model_copy(update={"goal": goal_text})
    intent = classify_intent(
        goal_text,
        messages=normalized_req.messages,
        allowed_kb_ids=normalized_req.allowed_kb_ids,
    )

    llm_result = await _try_llm_plan(normalized_req, intent)
    if llm_result is not None:
        plan_summary, validated_steps = llm_result
    else:
        deterministic_steps = _build_deterministic_steps(normalized_req, intent)
        validated_steps = validate_dag_steps(
            deterministic_steps, max_steps=normalized_req.max_steps
        )
        plan_summary = (
            f"已将目标拆解为 {len(validated_steps)} 个协同步骤（涵盖规划、调研、执行与校验角色）。"
        )

    return AgentPlanResponse(
        goal=goal_text,
        intent_type=intent.intent_type,
        execution_mode=intent.execution_mode,
        plan_summary=plan_summary,
        steps=validated_steps,
    )
