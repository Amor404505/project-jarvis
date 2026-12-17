import base64
import binascii
import io
from pathlib import Path
import re
from typing import Any
import xml.etree.ElementTree as ET
import zipfile

from app.config import settings
from app.models.schemas import RagParseChunkResponse, RagParsedChunk

ALLOWED_EXTENSIONS = frozenset({".txt", ".md", ".pdf", ".docx", ".xlsx", ".pptx"})
_TEXT_ENCODINGS = ("utf-8-sig", "utf-8", "gb18030")
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[。！？；.!?;])\s*")


def _decode_base64_bytes(content_base64: str) -> bytes:
    if not content_base64 or not content_base64.strip():
        raise ValueError("文档内容为空，无法解析")
    raw_b64 = content_base64.strip()
    if raw_b64.startswith("data:") and ";base64," in raw_b64:
        raw_b64 = raw_b64.split(";base64,", 1)[1]
    try:
        data = base64.b64decode(raw_b64, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError(f"文件内容 Base64 解码失败：{exc}") from exc
    if not data:
        raise ValueError("文档内容为空，无法解析")
    return data


def _extract_text_file(data: bytes) -> list[tuple[int | None, str]]:
    for encoding in _TEXT_ENCODINGS:
        try:
            text = data.decode(encoding)
            if not text.strip():
                raise ValueError("文档内容为空，无法解析")
            return [(None, text)]
        except UnicodeDecodeError:
            continue
    raise ValueError("文本文件编码无法识别，请使用 UTF-8 或 GBK/GB18030 编码")


def _extract_pdf_file(data: bytes) -> list[tuple[int | None, str]]:
    from pypdf import PdfReader
    from pypdf.errors import FileNotDecryptedError, PdfReadError

    try:
        reader = PdfReader(io.BytesIO(data))
    except PdfReadError as exc:
        raise ValueError(f"PDF 文件已损坏或格式无效：{exc}") from exc
    except Exception as exc:
        raise ValueError(f"PDF 文件解析失败：{exc}") from exc

    if reader.is_encrypted:
        raise ValueError("PDF 文件受密码保护，暂不支持解析加密文档")

    pages: list[tuple[int | None, str]] = []
    try:
        for page_num, page in enumerate(reader.pages, start=1):
            page_text = page.extract_text() or ""
            pages.append((page_num, page_text))
    except FileNotDecryptedError as exc:
        raise ValueError("PDF 文件受密码保护，暂不支持解析加密文档") from exc
    except PdfReadError as exc:
        raise ValueError(f"PDF 页面内容损坏或格式无效：{exc}") from exc
    except Exception as exc:
        raise ValueError(f"PDF 页面提取失败：{exc}") from exc

    if not any(text.strip() for _, text in pages):
        try:
            import pdfplumber  # type: ignore[import-not-found]

            fallback_pages: list[tuple[int | None, str]] = []
            with pdfplumber.open(io.BytesIO(data)) as pdf:
                for page_num, page in enumerate(pdf.pages, start=1):
                    fallback_pages.append((page_num, page.extract_text() or ""))
            if any(text.strip() for _, text in fallback_pages):
                pages = fallback_pages
        except ImportError:
            pass
        except Exception:
            pass

    non_empty_pages = [(page_num, text) for page_num, text in pages if text.strip()]
    if not non_empty_pages:
        raise ValueError("PDF 文档未能提取到有效文本内容（可能是空白或扫描版图片）")
    return non_empty_pages


def _extract_docx_file(data: bytes) -> list[tuple[int | None, str]]:
    from docx import Document
    from docx.oxml.table import CT_Tbl
    from docx.oxml.text.paragraph import CT_P
    from docx.table import Table
    from docx.text.paragraph import Paragraph

    try:
        doc = Document(io.BytesIO(data))
    except Exception as exc:
        raise ValueError(f"DOCX 文件已损坏或格式无效：{exc}") from exc

    blocks: list[str] = []
    for child in doc.element.body.iterchildren():
        if isinstance(child, CT_P):
            text = Paragraph(child, doc).text.strip()
            if text:
                blocks.append(text)
        elif isinstance(child, CT_Tbl):
            table = Table(child, doc)
            for row in table.rows:
                seen_cells: set[int] = set()
                row_cells: list[str] = []
                for cell in row.cells:
                    tc_id = id(cell._tc)
                    if tc_id in seen_cells:
                        continue
                    seen_cells.add(tc_id)
                    cell_text = " ".join(
                        line.strip() for line in cell.text.splitlines() if line.strip()
                    )
                    if cell_text:
                        row_cells.append(cell_text)
                if row_cells:
                    blocks.append(" | ".join(row_cells))

    full_text = "\n\n".join(blocks).strip()
    if not full_text:
        raise ValueError("DOCX 文档内容为空，无法解析")
    return [(None, full_text)]


def _extract_xlsx_file(data: bytes) -> list[tuple[int | None, str]]:
    try:
        zf = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile as exc:
        raise ValueError(f"XLSX 文件已损坏或格式无效：{exc}") from exc

    with zf:
        shared_strings: list[str] = []
        if "xl/sharedStrings.xml" in zf.namelist():
            ss_root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in ss_root.iter():
                if si.tag.endswith("}si") or si.tag == "si":
                    parts = [t.text or "" for t in si.iter() if t.tag.endswith("}t") or t.tag == "t"]
                    shared_strings.append("".join(parts))

        sheet_names = sorted(
            n for n in zf.namelist() if n.startswith("xl/worksheets/sheet") and n.endswith(".xml")
        )
        if not sheet_names:
            raise ValueError("XLSX 文件未包含任何工作表")

        pages: list[tuple[int | None, str]] = []
        for idx, sheet_name in enumerate(sheet_names, start=1):
            root = ET.fromstring(zf.read(sheet_name))
            rows_text: list[str] = []
            for row in root.iter():
                if not (row.tag.endswith("}row") or row.tag == "row"):
                    continue
                cells: list[str] = []
                for c in row:
                    if not (c.tag.endswith("}c") or c.tag == "c"):
                        continue
                    cell_type = c.attrib.get("t", "")
                    val = ""
                    if cell_type == "inlineStr":
                        val = "".join(t.text or "" for t in c.iter() if t.tag.endswith("}t") or t.tag == "t")
                    else:
                        v_el = next((ch for ch in c if ch.tag.endswith("}v") or ch.tag == "v"), None)
                        if v_el is not None and v_el.text is not None:
                            raw_v = v_el.text.strip()
                            if cell_type == "s":
                                try:
                                    val = shared_strings[int(raw_v)]
                                except (ValueError, IndexError):
                                    val = raw_v
                            else:
                                val = raw_v
                    if val.strip():
                        cells.append(val.strip())
                if cells:
                    rows_text.append(" | ".join(cells))
            if rows_text:
                pages.append((idx, "\n".join(rows_text)))

        if not pages:
            raise ValueError("XLSX 文档内容为空，无法解析")
        return pages


def _extract_pptx_file(data: bytes) -> list[tuple[int | None, str]]:
    try:
        zf = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile as exc:
        raise ValueError(f"PPTX 文件已损坏或格式无效：{exc}") from exc

    with zf:
        slide_names = sorted(
            n for n in zf.namelist() if n.startswith("ppt/slides/slide") and n.endswith(".xml")
        )
        if not slide_names:
            raise ValueError("PPTX 文件未包含任何幻灯片")

        pages: list[tuple[int | None, str]] = []
        for idx, slide_name in enumerate(slide_names, start=1):
            root = ET.fromstring(zf.read(slide_name))
            texts = [
                el.text.strip()
                for el in root.iter()
                if (el.tag.endswith("}t") or el.tag == "t") and el.text and el.text.strip()
            ]
            if texts:
                pages.append((idx, "\n".join(texts)))

        if not pages:
            raise ValueError("PPTX 文档内容为空，无法解析")
        return pages


def _split_long_unit(text: str, max_len: int) -> list[str]:
    pieces: list[str] = []
    remaining = text.strip()
    while len(remaining) > max_len:
        split_at = remaining.rfind(" ", 0, max_len + 1)
        if split_at <= max_len // 2:
            split_at = max_len
        part = remaining[:split_at].strip()
        if part:
            pieces.append(part)
        remaining = remaining[split_at:].strip()
    if remaining:
        pieces.append(remaining)
    return pieces


def _split_into_units(text: str, chunk_size: int) -> list[str]:
    normalized = text.replace("\r\n", "\n").replace("\r", "\n")
    normalized = re.sub(r"\n{3,}", "\n\n", normalized).strip()
    if not normalized:
        return []

    units: list[str] = []
    paragraphs = [p.strip() for p in re.split(r"\n{2,}", normalized) if p.strip()]
    for para in paragraphs:
        if len(para) <= chunk_size:
            units.append(para)
            continue

        lines = [ln.strip() for ln in para.split("\n") if ln.strip()]
        for line in lines:
            if len(line) <= chunk_size:
                units.append(line)
                continue

            sentences = [s.strip() for s in _SENTENCE_SPLIT_RE.split(line) if s.strip()]
            for sentence in sentences:
                if len(sentence) <= chunk_size:
                    units.append(sentence)
                else:
                    units.extend(_split_long_unit(sentence, chunk_size))
    return units


def _chunk_single_text(
    text: str,
    chunk_size: int,
    chunk_overlap: int,
) -> list[str]:
    units = _split_into_units(text, chunk_size)
    if not units:
        return []

    chunks: list[str] = []
    current = ""
    for unit in units:
        if not current:
            current = unit
            continue

        candidate = f"{current}\n{unit}"
        if len(candidate) <= chunk_size:
            current = candidate
            continue

        chunks.append(current)
        if chunk_overlap > 0:
            max_prefix = min(chunk_overlap, max(0, chunk_size - len(unit) - 1))
            if max_prefix > 0:
                overlap_prefix = current[-max_prefix:].lstrip()
                if overlap_prefix:
                    current = f"{overlap_prefix}\n{unit}"
                else:
                    current = unit
            else:
                current = unit
        else:
            current = unit

    if current:
        chunks.append(current)
    return chunks


def parse_and_chunk_document(
    kb_id: int,
    doc_id: int,
    filename: str,
    content_base64: str,
    chunk_size: int | None = None,
    chunk_overlap: int | None = None,
) -> RagParseChunkResponse:
    """Decode, validate, extract text, and split a document into overlapping chunks."""
    clean_name = (filename or "").strip()
    if not clean_name:
        raise ValueError("文件名不能为空")

    file_ext = Path(clean_name).suffix.lower()
    if file_ext not in ALLOWED_EXTENSIONS:
        raise ValueError(
            f"不支持的文件类型：{file_ext or '无扩展名'}，仅支持 .txt、.md、.pdf、.docx、.xlsx、.pptx"
        )

    effective_chunk_size = (
        settings.rag_chunk_size if chunk_size is None else int(chunk_size)
    )
    effective_overlap = (
        settings.rag_chunk_overlap if chunk_overlap is None else int(chunk_overlap)
    )

    if effective_chunk_size <= 0:
        raise ValueError("chunk_size 必须大于 0")
    if effective_overlap < 0 or effective_overlap >= effective_chunk_size:
        raise ValueError("chunk_overlap 必须大于等于 0 且小于 chunk_size")

    data = _decode_base64_bytes(content_base64)

    if file_ext in {".txt", ".md"}:
        page_segments = _extract_text_file(data)
    elif file_ext == ".pdf":
        page_segments = _extract_pdf_file(data)
    elif file_ext == ".xlsx":
        page_segments = _extract_xlsx_file(data)
    elif file_ext == ".pptx":
        page_segments = _extract_pptx_file(data)
    else:
        page_segments = _extract_docx_file(data)

    parsed_chunks: list[RagParsedChunk] = []
    chunk_index = 0
    for page_num, page_text in page_segments:
        text_chunks = _chunk_single_text(
            page_text,
            chunk_size=effective_chunk_size,
            chunk_overlap=effective_overlap,
        )
        for content in text_chunks:
            metadata: dict[str, Any] = {
                "kb_id": kb_id,
                "doc_id": doc_id,
                "filename": clean_name,
                "chunk_index": chunk_index,
                "page": page_num,
            }
            parsed_chunks.append(
                RagParsedChunk(
                    chunk_index=chunk_index,
                    content=content,
                    char_len=len(content),
                    metadata=metadata,
                )
            )
            chunk_index += 1

    if not parsed_chunks:
        raise ValueError("文档内容为空，未能生成有效分块")

    return RagParseChunkResponse(
        kb_id=kb_id,
        doc_id=doc_id,
        filename=clean_name,
        file_ext=file_ext,
        chunk_count=len(parsed_chunks),
        chunks=parsed_chunks,
    )
