import { useEffect, useRef, useState } from 'react'
import {
  Bot,
  Calculator,
  CheckCircle2,
  Database,
  FileText,
  FlaskConical,
  Loader2,
  Menu,
  MessageSquarePlus,
  Send,
  Sparkles,
  Trash2,
  UploadCloud,
  User,
  X,
  AlertCircle,
  BookOpen,
} from 'lucide-react'
import MarkdownMessage from './components/MarkdownMessage'

const API_BASE = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '')

const QUICK_PROMPTS = [
  {
    icon: BookOpen,
    title: 'Full Lab Record',
    prompt: 'Give me the complete lab record format (Aim, Theory, Algorithm, Code, Output, Viva) for Experiment 1.',
    accent: 'from-cyan-500/20 to-sky-500/10 text-cyan-300 border-cyan-500/20',
  },
  {
    icon: Sparkles,
    title: 'Viva Voce Prep',
    prompt: 'Generate 5 external viva questions with concise answers based on the uploaded lab manual.',
    accent: 'from-violet-500/20 to-purple-500/10 text-violet-300 border-violet-500/20',
  },
  {
    icon: Calculator,
    title: 'Math & Proofs',
    prompt: 'Compute the derivative of x**3 + 4*x**2 - 7*x and explain the time complexity of Merge Sort.',
    accent: 'from-emerald-500/20 to-teal-500/10 text-emerald-300 border-emerald-500/20',
  },
  {
    icon: FlaskConical,
    title: 'Debug & Explain Code',
    prompt: 'Summarize the main Python algorithms covered in the lab manual and compare their complexities.',
    accent: 'from-amber-500/20 to-orange-500/10 text-amber-300 border-amber-500/20',
  },
]

function formatTime(date = new Date()) {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

async function parseResponseBody(res) {
  const raw = await res.text()
  if (!raw) return {}
  try {
    return JSON.parse(raw)
  } catch {
    return { detail: raw }
  }
}

export default function App() {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [selectedFiles, setSelectedFiles] = useState([])
  const [isDragging, setIsDragging] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [sending, setSending] = useState(false)
  const [status, setStatus] = useState({ type: 'info', text: 'Upload a PDF lab manual to build your vector index.' })
  const [backendOnline, setBackendOnline] = useState(null)
  const [indexLoaded, setIndexLoaded] = useState(false)
  const [messages, setMessages] = useState([])
  const [prompt, setPrompt] = useState('')

  const fileInputRef = useRef(null)
  const chatEndRef = useRef(null)
  const textareaRef = useRef(null)

  const checkHealth = async () => {
    try {
      const res = await fetch(`${API_BASE}/`)
      if (res.ok) {
        const data = await res.json()
        setBackendOnline(true)
        setIndexLoaded(Boolean(data.index_loaded))
      } else {
        setBackendOnline(false)
      }
    } catch {
      setBackendOnline(false)
    }
  }

  useEffect(() => {
    checkHealth()
    const timer = setInterval(checkHealth, 15000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, sending])

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`
  }, [prompt])

  const addFiles = (fileList) => {
    const pdfs = Array.from(fileList).filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
    )
    if (!pdfs.length) {
      setStatus({ type: 'error', text: 'Please select valid PDF files only.' })
      return
    }
    setSelectedFiles((prev) => {
      const existing = new Set(prev.map((f) => `${f.name}-${f.size}`))
      return [...prev, ...pdfs.filter((f) => !existing.has(`${f.name}-${f.size}`))]
    })
    setStatus({ type: 'info', text: `${pdfs.length} PDF(s) ready. Click "Process & Build Index".` })
  }

  const removeFile = (index) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index))
  }

  const handleUpload = async () => {
    if (!selectedFiles.length) {
      setStatus({ type: 'error', text: 'Select at least one PDF file first.' })
      return
    }
    const formData = new FormData()
    selectedFiles.forEach((file) => formData.append('files', file))

    setUploading(true)
    setStatus({ type: 'info', text: 'Extracting text and building FAISS vector index...' })
    try {
      const res = await fetch(`${API_BASE}/upload`, { method: 'POST', body: formData })
      const data = await parseResponseBody(res)
      if (res.ok) {
        setIndexLoaded(true)
        setBackendOnline(true)
        setStatus({ type: 'success', text: data.message || 'Index built successfully!' })
      } else {
        setStatus({ type: 'error', text: data.detail || `Upload failed (HTTP ${res.status})` })
      }
    } catch (err) {
      setBackendOnline(false)
      setStatus({ type: 'error', text: `Connection error: ${err.message}` })
    } finally {
      setUploading(false)
    }
  }

  const handleClearIndex = async () => {
    setClearing(true)
    setStatus({ type: 'info', text: 'Clearing vector index...' })
    try {
      const res = await fetch(`${API_BASE}/index`, { method: 'DELETE' })
      const data = await parseResponseBody(res)
      if (res.ok) {
        setIndexLoaded(false)
        setSelectedFiles([])
        setStatus({ type: 'success', text: data.message || 'Vector index cleared.' })
      } else {
        setStatus({ type: 'error', text: data.detail || `Failed to clear index (HTTP ${res.status})` })
      }
    } catch (err) {
      setStatus({ type: 'error', text: `Error: ${err.message}` })
    } finally {
      setClearing(false)
    }
  }

  const sendQuery = async (textOverride) => {
    const text = (textOverride ?? prompt).trim()
    if (!text || sending) return

    const userMsg = { role: 'user', content: text, time: formatTime() }
    const historyPayload = messages
      .filter((m) => !m.isError)
      .map((m) => ({ role: m.role, content: m.content }))

    setMessages((prev) => [...prev, userMsg])
    setPrompt('')
    setSending(true)
    setSidebarOpen(false)

    try {
      const res = await fetch(`${API_BASE}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, chat_history: historyPayload }),
      })
      const data = await parseResponseBody(res)
      if (res.ok) {
        setBackendOnline(true)
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', content: data.reply || 'No response received.', time: formatTime() },
        ])
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            isError: true,
            content: `**Error:** ${data.detail || `HTTP ${res.status}`}`,
            time: formatTime(),
          },
        ])
      }
    } catch (err) {
      setBackendOnline(false)
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          isError: true,
          content: `**Connection Error:** Could not reach the FastAPI backend at \`${API_BASE}\`. Make sure the server is running.`,
          time: formatTime(),
        },
      ])
    } finally {
      setSending(false)
    }
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendQuery()
    }
  }

  const startNewChat = () => {
    setMessages([])
    setSidebarOpen(false)
  }

  return (
    <div className="relative flex h-screen overflow-hidden bg-[#090d16] text-slate-100">
      {/* Ambient gradient glow */}
      <div className="pointer-events-none fixed inset-0 bg-grid" />
      <div className="pointer-events-none fixed -top-40 left-1/3 h-96 w-96 rounded-full bg-cyan-500/10 blur-3xl" />
      <div className="pointer-events-none fixed right-0 bottom-0 h-96 w-96 rounded-full bg-indigo-500/10 blur-3xl" />

      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-80 flex-col border-r border-slate-800/80 bg-[#0d1322]/95 backdrop-blur-xl transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand */}
        <div className="flex items-center justify-between border-b border-slate-800/80 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-indigo-500 shadow-lg shadow-cyan-500/20">
              <FlaskConical className="h-5 w-5 text-slate-950" />
            </div>
            <div>
              <h1 className="text-base font-semibold tracking-tight text-white">LabMind AI</h1>
              <p className="text-xs text-slate-400">CS &amp; Data Science Assistant</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Controls */}
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">
          {/* Status Pills */}
          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs">
              <span
                className={`h-2 w-2 rounded-full ${
                  backendOnline === true
                    ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                    : backendOnline === false
                      ? 'bg-rose-400'
                      : 'bg-amber-400'
                }`}
              />
              <span className="truncate text-slate-300">
                {backendOnline === true ? 'API Online' : backendOnline === false ? 'API Offline' : 'Checking'}
              </span>
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs">
              <Database className={`h-3.5 w-3.5 ${indexLoaded ? 'text-cyan-400' : 'text-slate-500'}`} />
              <span className="truncate text-slate-300">{indexLoaded ? 'Indexed' : 'No Index'}</span>
            </div>
          </div>

          {/* New Chat */}
          <button
            type="button"
            onClick={startNewChat}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700/80 bg-slate-800/60 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:border-cyan-500/40 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <MessageSquarePlus className="h-4 w-4 text-cyan-400" />
            New Chat
          </button>

          {/* Upload Zone */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Lab Manual PDFs
              </h2>
              {selectedFiles.length > 0 && (
                <span className="text-xs text-cyan-400">{selectedFiles.length} selected</span>
              )}
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault()
                setIsDragging(true)
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault()
                setIsDragging(false)
                addFiles(e.dataTransfer.files)
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`group flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-6 text-center transition ${
                isDragging
                  ? 'border-cyan-400 bg-cyan-500/10'
                  : 'border-slate-700 bg-slate-900/50 hover:border-cyan-500/50 hover:bg-slate-900/80'
              }`}
            >
              <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-slate-800 text-cyan-400 transition group-hover:scale-105">
                <UploadCloud className="h-5 w-5" />
              </div>
              <p className="text-xs font-medium text-slate-200">Drop PDFs here or click to browse</p>
              <p className="mt-1 text-[11px] text-slate-500">Supports multiple lab manual PDFs</p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf"
                multiple
                className="hidden"
                onChange={(e) => {
                  addFiles(e.target.files)
                  e.target.value = ''
                }}
              />
            </div>

            {/* Selected file list */}
            {selectedFiles.length > 0 && (
              <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
                {selectedFiles.map((file, idx) => (
                  <div
                    key={`${file.name}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-2 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <FileText className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                      <span className="truncate text-slate-300" title={file.name}>
                        {file.name}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeFile(idx)}
                      className="rounded p-0.5 text-slate-500 hover:bg-slate-800 hover:text-rose-400 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Action buttons */}
            <button
              type="button"
              onClick={handleUpload}
              disabled={uploading || !selectedFiles.length}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:from-cyan-400 hover:to-sky-400 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              {uploading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Indexing...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Process &amp; Build Index
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleClearIndex}
              disabled={clearing}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-2 text-xs font-medium text-rose-300 transition hover:border-rose-500/40 hover:bg-rose-500/20 disabled:opacity-50 cursor-pointer"
            >
              {clearing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              Clear Vector Index
            </button>
          </div>

          {/* Status card */}
          <div
            className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs leading-relaxed ${
              status.type === 'success'
                ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200'
                : status.type === 'error'
                  ? 'border-rose-500/25 bg-rose-500/10 text-rose-200'
                  : 'border-slate-800 bg-slate-900/60 text-slate-400'
            }`}
          >
            {status.type === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            ) : status.type === 'error' ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            ) : (
              <Bot className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
            )}
            <span>{status.text}</span>
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-slate-800/80 px-5 py-3 text-[11px] text-slate-500">
          Powered by Gemini, LangChain &amp; FAISS
        </div>
      </aside>

      {/* Main Content */}
      <main className="relative z-10 flex flex-1 flex-col overflow-hidden">
        {/* Top bar */}
        <header className="flex items-center justify-between border-b border-slate-800/70 bg-[#090d16]/75 px-4 py-3 backdrop-blur-md lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg border border-slate-800 bg-slate-900 p-2 text-slate-300 hover:bg-slate-800 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h2 className="text-sm font-semibold text-white">Agentic Lab Workspace</h2>
              <p className="text-xs text-slate-400">
                RAG Search · SymPy Calculator · Formatted Lab Records
              </p>
            </div>
          </div>
          <span className="hidden rounded-full border border-cyan-500/25 bg-cyan-500/10 px-3 py-1 text-xs font-medium text-cyan-300 sm:inline-flex items-center gap-1.5">
            <Sparkles className="h-3 w-3" />
            Gemini 3.5 Flash Lite
          </span>
        </header>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-6 lg:px-8">
          <div className="mx-auto flex max-w-4xl flex-col gap-5">
            {messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-center lg:py-16">
                <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-400/20 to-indigo-500/20 ring-1 ring-cyan-400/30">
                  <FlaskConical className="h-8 w-8 text-cyan-300" />
                </div>
                <h2 className="bg-gradient-to-r from-white via-cyan-100 to-sky-300 bg-clip-text text-2xl font-bold tracking-tight text-transparent sm:text-3xl">
                  Your AI Data Science Lab Partner
                </h2>
                <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-400">
                  Upload your CS or Data Science lab manual PDF to generate complete lab records,
                  practice viva questions, debug code, and verify symbolic math &amp; complexity proofs.
                </p>

                <div className="mt-8 grid w-full max-w-2xl grid-cols-1 gap-3 text-left sm:grid-cols-2">
                  {QUICK_PROMPTS.map((item) => {
                    const Icon = item.icon
                    return (
                      <button
                        key={item.title}
                        type="button"
                        onClick={() => sendQuery(item.prompt)}
                        className="group rounded-2xl border border-slate-800/90 bg-slate-900/60 p-4 backdrop-blur-sm transition hover:-translate-y-0.5 hover:border-slate-700 hover:bg-slate-900/95 cursor-pointer"
                      >
                        <div className={`mb-2.5 inline-flex rounded-lg border bg-gradient-to-br p-2 ${item.accent}`}>
                          <Icon className="h-4 w-4" />
                        </div>
                        <h3 className="text-sm font-semibold text-white group-hover:text-cyan-200 transition">
                          {item.title}
                        </h3>
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-400">
                          {item.prompt}
                        </p>
                      </button>
                    )
                  })}
                </div>
              </div>
            ) : (
              messages.map((msg, idx) => (
                <div
                  key={idx}
                  className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {msg.role === 'assistant' && (
                    <div
                      className={`mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                        msg.isError
                          ? 'border-rose-500/30 bg-rose-500/15 text-rose-300'
                          : 'border-cyan-500/30 bg-cyan-500/15 text-cyan-300'
                      }`}
                    >
                      {msg.isError ? <AlertCircle className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
                    </div>
                  )}

                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-3 sm:max-w-[80%] ${
                      msg.role === 'user'
                        ? 'bg-gradient-to-br from-cyan-500 to-sky-600 text-white shadow-lg shadow-cyan-500/15'
                        : msg.isError
                          ? 'border border-rose-500/30 bg-rose-950/35 text-rose-100'
                          : 'border border-slate-800/90 bg-slate-900/75 text-slate-100 backdrop-blur-sm'
                    }`}
                  >
                    {msg.role === 'user' ? (
                      <p className="whitespace-pre-wrap text-sm leading-relaxed">{msg.content}</p>
                    ) : (
                      <MarkdownMessage content={msg.content} />
                    )}
                    <div
                      className={`mt-1.5 text-[10px] ${
                        msg.role === 'user' ? 'text-cyan-100/80 text-right' : 'text-slate-500'
                      }`}
                    >
                      {msg.time}
                    </div>
                  </div>

                  {msg.role === 'user' && (
                    <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-200">
                      <User className="h-4 w-4" />
                    </div>
                  )}
                </div>
              ))
            )}

            {sending && (
              <div className="flex items-start gap-3">
                <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/15 text-cyan-300">
                  <Bot className="h-4 w-4" />
                </div>
                <div className="flex items-center gap-3 rounded-2xl border border-slate-800/90 bg-slate-900/75 px-4 py-3 text-sm text-slate-300">
                  <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
                  <span>Agent is searching the manual &amp; thinking...</span>
                </div>
              </div>
            )}

            <div ref={chatEndRef} />
          </div>
        </div>

        {/* Composer */}
        <div className="border-t border-slate-800/70 bg-[#090d16]/85 px-4 py-4 backdrop-blur-md lg:px-8">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              sendQuery()
            }}
            className="mx-auto flex max-w-4xl items-end gap-2 rounded-2xl border border-slate-700/80 bg-slate-900/90 p-2 shadow-xl shadow-black/30 focus-within:border-cyan-500/60 transition"
          >
            <textarea
              ref={textareaRef}
              rows={1}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                indexLoaded
                  ? 'Ask about an experiment, viva questions, code, or math proofs...'
                  : 'Upload a PDF lab manual first, or ask a question...'
              }
              className="max-h-40 flex-1 resize-none bg-transparent px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !prompt.trim()}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 to-sky-500 text-slate-950 transition hover:from-cyan-400 hover:to-sky-400 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
              title="Send message"
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </button>
          </form>
          <p className="mx-auto mt-2 max-w-4xl text-center text-[11px] text-slate-500">
            Press <kbd className="rounded border border-slate-700 bg-slate-800 px-1 py-0.5 font-mono text-[10px] text-slate-300">Enter</kbd> to send, <kbd className="rounded border border-slate-700 bg-slate-800 px-1 py-0.5 font-mono text-[10px] text-slate-300">Shift + Enter</kbd> for new line
          </p>
        </div>
      </main>
    </div>
  )
}
