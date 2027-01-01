# LabMind AI — Agentic CS & Data Science Lab Manual Assistant

An autonomous, full-stack AI Lab Assistant tailored for Computer Science, Machine Learning, and Data Science laboratory curricula. Built with a **FastAPI + LangChain + Google Gemini + FAISS** backend and a modern **React 19 + Vite + Tailwind CSS v4** frontend, it combines Retrieval-Augmented Generation (RAG) with a tool-calling agent to generate formatted lab records, verify symbolic math & complexity proofs, and prepare students for Viva Voce examinations.

*Developed as part of an internship at Capabl.*

---

## Features

- **Autonomous Tool-Calling Agent**: Dynamically decides when to search the uploaded lab manual (`lab_manual_search`), run exact symbolic/numeric math (`scientific_calculator`), or combine both in sequence.
- **Standardized Lab Record Formatting**: Generates structured responses with **Aim, Theory, Algorithm, Code, Expected Output, and Viva Voce Q&A**.
- **Zero-Hallucination Math & Complexity Proofs**: Integrates **SymPy** and **NumExpr** for calculus, matrix operations, and asymptotic complexity checks.
- **Multi-Model Gemini Fallback Engine**: Uses `gemini-3.5-flash-lite` as the fast primary model with automatic failover to `gemini-3.1-flash-lite`, `gemini-3.6-flash`, and `gemini-3.8-flash`.
- **Local FAISS Vector Storage**: Parses PDF lab manuals with `PyPDF2` and `RecursiveCharacterTextSplitter`, indexing them locally with one-click index clearing. Stores the index outside OneDrive on Windows (`%LOCALAPPDATA%\lab_manual_assistant\faiss_lab_index`) to avoid file-sync lock errors.
- **Modern Web UI (`frontend/`)**:
  - Dark glassmorphic workspace with responsive sidebar & mobile drawer
  - Drag-and-drop multi-PDF uploader with file management
  - Live API health & vector index status indicators
  - Rich Markdown, GFM tables, **LaTeX math (KaTeX)**, and code blocks with one-click **Copy** buttons
  - Quick-start prompt cards for common lab workflows

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite 6, Tailwind CSS v4, Lucide React, `react-markdown`, `remark-gfm`, `remark-math`, `rehype-katex` |
| **Backend** | FastAPI, Uvicorn, Pydantic, Python |
| **AI & RAG** | LangChain (`langchain-classic`, `langchain-core`, `langchain-community`), Google Gemini (`langchain-google-genai`, `models/gemini-embedding-001`) |
| **Vector Store** | FAISS (`faiss-cpu`) |
| **PDF & Math** | PyPDF2, SymPy, NumExpr, NumPy, SciPy |
| **Deployment** | Vercel (Frontend), Render (Backend) |

---

## Project Structure

```text
lab_manual_assistant-main/
├── backend/
│   ├── main.py              # FastAPI server, RAG pipeline & tool-calling agent
│   ├── requirements.txt     # Backend Python dependencies
│   ├── Dockerfile           # Optional container configuration
│   ├── README.md            # Backend metadata
│   └── .env                 # Environment variables (excluded from Git)
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   └── MarkdownMessage.jsx  # Markdown, KaTeX & code block renderer
│   │   ├── App.jsx          # Main LabMind AI workspace UI
│   │   ├── index.css        # Tailwind v4 & prose/KaTeX styling
│   │   └── main.jsx         # React entrypoint
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   ├── vercel.json          # SPA routing configuration for Vercel
│   └── .env.example         # Frontend environment variable template
├── app.py                   # Legacy Streamlit version
├── requirements.txt         # Legacy Streamlit dependencies
└── README.md
```

---

## API Reference

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/` | Health check returning `{ "status": "ok", "index_loaded": bool }` |
| `POST` | `/upload` | Accepts one or more PDF files (`files`), builds and saves the FAISS index |
| `POST` | `/chat` | Accepts `{ "message": str, "chat_history": [{ "role": str, "content": str }] }` and returns `{ "reply": str }` |
| `DELETE` | `/index` | Clears the in-memory and on-disk FAISS vector index |

---

## Local Setup

### Prerequisites
- Python 3.10+
- Node.js 18+ and npm
- A Google Gemini API key ([Google AI Studio](https://aistudio.google.com/))

### 1. Backend Setup

```powershell
# From the project root
python -m venv venv
.\venv\Scripts\Activate.ps1

pip install -r backend/requirements.txt
```

Create `backend/.env` and add your API key:

```env
GOOGLE_API_KEY="your_google_api_key_here"
```

Start the FastAPI server:

```powershell
uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
```

Verify at `http://127.0.0.1:8000/` — you should see `{"status":"ok","index_loaded":false}`.

### 2. Frontend Setup

In a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open **`http://127.0.0.1:5173/`** in your browser.

---

## Deployment

### Backend on Render (Free Web Service)

1. Push the repository to GitHub (ensure `.env` and `frontend/node_modules` are ignored by `.gitignore`).
2. Create a new **Web Service** in [Render](https://dashboard.render.com/) connected to your repo:
   - **Root Directory:** `backend`
   - **Runtime:** `Python 3`
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `uvicorn main:app --host 0.0.0.0 --port $PORT`
   - **Instance Type:** `Free`
3. Add the environment variable:
   - `GOOGLE_API_KEY` = your Gemini API key
4. Deploy and copy your backend URL (e.g. `https://your-app.onrender.com`).

### Frontend on Vercel

1. Import the same GitHub repository in [Vercel](https://vercel.com/new).
2. Configure the project:
   - **Root Directory:** `frontend`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Add the environment variable:
   - `VITE_API_URL` = your Render backend URL (no trailing slash)
4. Click **Deploy**.

> **Note:** Render's free tier sleeps after inactivity and resets local disk on restart, so the first request after idle may take ~30–60s and uploaded PDFs will need to be re-indexed after a restart.

---

## Example Prompts

- **Experiment Record:** `"Give me the complete lab record format (Aim, Theory, Algorithm, Code, Output, Viva) for Experiment 1."`
- **Viva Preparation:** `"Generate 5 external viva questions with concise answers based on the uploaded lab manual."`
- **Math & Complexity:** `"Compute the derivative of x**3 + 4*x**2 - 7*x and explain the time complexity of Merge Sort."`
- **Multi-Step RAG:** `"Search the manual for the Linear Regression experiment and calculate the MSE for predictions [2.5, 4.1] against targets [3.0, 4.0]."`

---

## License

This project is open source and available for educational and portfolio use.
