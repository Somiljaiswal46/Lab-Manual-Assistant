import os
import shutil
from pathlib import Path
from typing import List, Optional
import numexpr as ne
import sympy as sp
from dotenv import load_dotenv
from fastapi import FastAPI, File, UploadFile, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from PyPDF2 import PdfReader
from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_community.vectorstores import FAISS
from langchain_google_genai import GoogleGenerativeAIEmbeddings, ChatGoogleGenerativeAI
from langchain_classic.agents import AgentExecutor, create_tool_calling_agent
from langchain_core.tools import Tool, tool
from langchain_core.prompts import ChatPromptTemplate, MessagesPlaceholder

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

app = FastAPI(title="Agentic CS Lab Assistant API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
    allow_private_network=True,
)

# Store the FAISS index outside OneDrive on Windows to avoid sync locks (WinError 5).
_local_app_data = os.getenv("LOCALAPPDATA")
INDEX_PATH = str(
    Path(_local_app_data) / "lab_manual_assistant" / "faiss_lab_index"
    if _local_app_data
    else BASE_DIR / "faiss_lab_index"
)
vector_store = None


def _clear_index_dir(path: str) -> None:
    if os.path.exists(path):
        shutil.rmtree(path, ignore_errors=True)


def load_existing_index():
    global vector_store
    if os.path.exists(INDEX_PATH):
        try:
            embeddings = GoogleGenerativeAIEmbeddings(model="models/gemini-embedding-001")
            vector_store = FAISS.load_local(
                INDEX_PATH,
                embeddings,
                allow_dangerous_deserialization=True,
            )
        except Exception as e:
            print(f"Warning: Failed to load existing FAISS index: {e}")


load_existing_index()


@tool
def scientific_calculator(expression: str) -> str:
    """Evaluates scientific mathematical expressions or symbolic math equations."""
    try:
        symbolic_keywords = ["x", "y", "z", "diff", "integrate", "Matrix", "symbols", "solve"]
        if any(keyword in expression for keyword in symbolic_keywords):
            x, y, z = sp.symbols("x y z")
            result = sp.sympify(expression)
            return str(result)
        return str(ne.evaluate(expression))
    except Exception as e:
        return f"Calculation Error: {str(e)}"


def get_lab_manual_retriever_tool(vs):
    retriever = vs.as_retriever(search_kwargs={"k": 4})

    def search_manual(query: str) -> str:
        docs = retriever.invoke(query)
        if not docs:
            return "No relevant information found in the lab manual."
        return "\n\n".join(doc.page_content for doc in docs)

    return Tool(
        name="lab_manual_search",
        func=search_manual,
        description=(
            "Useful for searching the uploaded Computer Science lab manual for "
            "experiment steps, code samples, theoretical backgrounds, or lab instructions."
        ),
    )


def build_agent_executor(vs):
    primary_llm = ChatGoogleGenerativeAI(model="gemini-3.5-flash-lite", temperature=0.2)
    fallback_models = [
        ChatGoogleGenerativeAI(model="gemini-3.1-flash-lite", temperature=0.2),
        ChatGoogleGenerativeAI(model="gemini-3.6-flash", temperature=0.2),
        ChatGoogleGenerativeAI(model="gemini-3.8-flash", temperature=0.2),
    ]
    llm = primary_llm.with_fallbacks(fallback_models)

    tools = [get_lab_manual_retriever_tool(vs), scientific_calculator]

    prompt = ChatPromptTemplate.from_messages([
        (
            "system",
            "You are an autonomous AI CS & Data Science Lab Assistant specializing in "
            "Indian University Lab Curricula (Autonomous, VTU, JNTU, Anna University, IITs/NITs).\n"
            "You have access to tools: 'lab_manual_search' and 'scientific_calculator'.\n\n"
            "When answering queries:\n"
            "- Format lab experiments into standard record layouts (Aim, Theory, Algorithm, Code, Expected Output, Viva Questions).\n"
            "- If information from the lab manual is needed, call 'lab_manual_search'.\n"
            "- If exact calculations, asymptotic complexity proofs, or matrix math are needed, call 'scientific_calculator'.\n"
            "- Execute tools in sequence when multi-step reasoning is required.",
        ),
        MessagesPlaceholder(variable_name="chat_history", optional=True),
        ("human", "{input}"),
        MessagesPlaceholder(variable_name="agent_scratchpad"),
    ])

    agent = create_tool_calling_agent(llm, tools, prompt)
    return AgentExecutor(agent=agent, tools=tools, verbose=True, handle_parsing_errors=True)


class ChatMessage(BaseModel):
    role: str
    content: str


class ChatRequest(BaseModel):
    message: str
    chat_history: Optional[List[ChatMessage]] = []


@app.get("/")
def health_check():
    return {"status": "ok", "index_loaded": vector_store is not None}


@app.post("/upload")
async def upload_pdfs(files: List[UploadFile] = File(...)):
    global vector_store
    if not files:
        raise HTTPException(status_code=400, detail="No PDF files uploaded.")

    try:
        raw_text = ""
        for file in files:
            pdf_reader = PdfReader(file.file)
            for page in pdf_reader.pages:
                extracted = page.extract_text()
                if extracted:
                    raw_text += extracted

        if not raw_text.strip():
            raise HTTPException(status_code=400, detail="Could not extract text from the PDF(s).")

        text_splitter = RecursiveCharacterTextSplitter(chunk_size=1000, chunk_overlap=200)
        chunks = text_splitter.split_text(raw_text)

        embeddings = GoogleGenerativeAIEmbeddings(model="models/gemini-embedding-001")
        new_vector_store = FAISS.from_texts(chunks, embedding=embeddings)

        _clear_index_dir(INDEX_PATH)
        os.makedirs(INDEX_PATH, exist_ok=True)
        new_vector_store.save_local(INDEX_PATH)
        vector_store = new_vector_store

        return {"message": f"Indexed {len(chunks)} chunks from {len(files)} PDF(s)."}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.delete("/index")
def clear_index():
    global vector_store
    _clear_index_dir(INDEX_PATH)
    vector_store = None
    return {"message": "Vector index cleared."}


@app.post("/chat")
def chat(req: ChatRequest):
    if vector_store is None:
        raise HTTPException(status_code=400, detail="Please upload and process a lab manual PDF first.")

    try:
        agent_executor = build_agent_executor(vector_store)
        formatted_history = [(m.role, m.content) for m in req.chat_history]

        response = agent_executor.invoke({
            "input": req.message,
            "chat_history": formatted_history,
        })

        answer_raw = response.get("output", "")
        if isinstance(answer_raw, list) and len(answer_raw) > 0 and isinstance(answer_raw[0], dict):
            answer = answer_raw[0].get("text", str(answer_raw))
        elif isinstance(answer_raw, dict):
            answer = answer_raw.get("text", str(answer_raw))
        else:
            answer = str(answer_raw)

        return {"reply": answer}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8000)